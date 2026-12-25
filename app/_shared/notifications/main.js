'use client';

// Full notification history (opened from the bell's "View all"). Not in the sidebar.
// Category tabs (All, Orders, Chats, Reviews, ...), an unread-only switch, mark read,
// and "Load more" paging. Counts come from the Shell (`summary`).
import { useEffect, useState } from 'react';
import { FiBell, FiCheck, FiRefreshCw } from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './notifications.module.css';
import { cx, Spinner } from '../ui/parts';
import { CATEGORIES, CATEGORY_BY_KEY, useNotificationList } from '../../_dashboard/notifications';
import NotificationItem from '../../_dashboard/NotificationItem';

const dayLabel = (d) => {
    const date = new Date(d);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

const groupByDay = (items) => {
    const groups = [];
    items.forEach((n) => {
        const label = dayLabel(n.createdAt);
        const last = groups[groups.length - 1];
        if (last && last.label === label) last.items.push(n);
        else groups.push({ label, items: [n] });
    });
    return groups;
};

// initialCategory comes from the URL (/notifications/orders); onCategoryChange writes it back.
export default function NotificationsScreen({ auth, session, summary, initialCategory = 'all', onCategoryChange, onNavigate }) {
    const validCategory = CATEGORY_BY_KEY[initialCategory] ? initialCategory : 'all';
    const [category, setCategoryState] = useState(validCategory);
    useEffect(() => { setCategoryState(validCategory); }, [validCategory]);
    const setCategory = (key) => { setCategoryState(key); onCategoryChange?.(key); };
    const [unreadOnly, setUnreadOnly] = useState(false);
    const serverFilters = Boolean(summary.byCategory && Object.keys(summary.byCategory).length);

    const list = useNotificationList({
        auth, session, category, unreadOnly, limit: 25, onChanged: summary.refresh,
    });

    const countFor = (key) => (key === 'all' ? summary.total : Number(summary.byCategory?.[key] || 0));
    const unreadHere = countFor(category);

    const openItem = (n) => {
        if (!n.read) list.markRead([n.id]);
        if (n.ref?.tab) onNavigate?.(n.ref.tab, n.ref);
    };

    const emptyText = unreadOnly
        ? 'You are all caught up.'
        : category === 'all' ? 'No notifications yet.' : `No ${CATEGORY_BY_KEY[category].label.toLowerCase()} notifications yet.`;

    return (
        <div className={cx(ui.page, styles.page)}>
            <div className={ui.header}>
                <div>
                    <h1 className={ui.title}>Notifications</h1>
                    <p className={ui.subtitle}>
                        {summary.total ? `${summary.total} unread` : 'Everything is read'}
                    </p>
                </div>
                <div className={ui.headerActions}>
                    <button type="button" className={ui.btn} onClick={() => { list.reload(); summary.refresh(); }} disabled={list.loading}>
                        <FiRefreshCw size={14} /> Refresh
                    </button>
                    <button type="button" className={ui.btn} onClick={() => list.markAll({ serverFilters })} disabled={!unreadHere}>
                        <FiCheck size={14} /> Mark all read
                    </button>
                </div>
            </div>

            <div className={ui.tabs} role="tablist" aria-label="Notification type">
                {CATEGORIES.map((c) => {
                    const n = countFor(c.key);
                    return (
                        <button
                            key={c.key}
                            type="button"
                            role="tab"
                            aria-selected={category === c.key}
                            className={cx(ui.tab, category === c.key && ui.tabActive)}
                            onClick={() => setCategory(c.key)}
                        >
                            {c.label}
                            {n > 0 && <span className={ui.tabCount}>{n > 99 ? '99+' : n}</span>}
                        </button>
                    );
                })}
            </div>

            <div className={styles.toolbar}>
                <label className={styles.switch}>
                    <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
                    <span className={styles.track} aria-hidden="true" />
                    Unread only
                </label>
                {list.total > 0 && <span className={styles.total}>{list.total.toLocaleString('en-IN')} total</span>}
            </div>

            {list.error && !list.items.length ? (
                <div className={cx(ui.panel, styles.state)}>
                    <p>{list.error}</p>
                    <button type="button" className={ui.btn} onClick={list.reload}>Try again</button>
                </div>
            ) : !list.loading && !list.items.length ? (
                <div className={cx(ui.panel, styles.state)}>
                    <FiBell size={24} />
                    <p>{emptyText}</p>
                </div>
            ) : (
                groupByDay(list.items).map((g) => (
                    <section key={g.label} className={styles.group}>
                        <h2 className={styles.groupTitle}>{g.label}</h2>
                        <div className={cx(ui.panel, styles.groupList)}>
                            {g.items.map((n) => (
                                <NotificationItem key={n.id} n={n} onOpen={openItem} onMarkRead={list.markRead} showCategory={category === 'all'} />
                            ))}
                        </div>
                    </section>
                ))
            )}

            {list.loading && !list.items.length && (
                <div className={styles.loading}><Spinner /> Loading…</div>
            )}

            {list.hasMore && list.items.length > 0 && (
                <div className={styles.more}>
                    <button type="button" className={ui.btn} onClick={list.loadMore} disabled={list.loading}>
                        {list.loading && <Spinner />} Load older
                    </button>
                </div>
            )}
        </div>
    );
}
