'use client';

// Top-bar bell: unread badge and a quick dropdown with category filters.
// "View all" opens the full Notifications screen (app/_shared/notifications/main.js).
// Counts come from the Shell (`summary`, useNotificationSummary) so the sidebar and the
// bell always agree.
import { useEffect, useRef, useState } from 'react';
import { FiBell, FiCheck, FiArrowRight } from 'react-icons/fi';
import styles from './notify.module.css';
import { CATEGORIES, useNotificationList } from './notifications';
import NotificationItem from './NotificationItem';

export default function NotificationBell({ auth, session, summary, onNavigate, onViewAll }) {
    const [open, setOpen] = useState(false);
    const [category, setCategory] = useState('all');
    const root = useRef(null);
    const chipsRef = useRef(null);
    const [chipsAtEnd, setChipsAtEnd] = useState(false);

    const checkChipsEnd = () => {
        const el = chipsRef.current;
        if (el) setChipsAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
    };

    useEffect(() => {
        if (open) checkChipsEnd();
    }, [open]);
    const serverFilters = Boolean(summary.byCategory && Object.keys(summary.byCategory).length);

    const list = useNotificationList({
        auth, session, category, limit: 12, enabled: open, onChanged: summary.refresh,
    });

    useEffect(() => {
        if (!open) return undefined;
        summary.refresh();
        const close = (e) => { if (root.current && !root.current.contains(e.target)) setOpen(false); };
        const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', close);
        document.addEventListener('keydown', esc);
        return () => {
            document.removeEventListener('mousedown', close);
            document.removeEventListener('keydown', esc);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const countFor = (key) => (key === 'all' ? summary.total : Number(summary.byCategory?.[key] || 0));
    const unreadHere = countFor(category);

    const openItem = (n) => {
        if (!n.read) list.markRead([n.id]);
        if (n.ref?.tab && onNavigate) {
            onNavigate(n.ref.tab, n.ref);
            setOpen(false);
        }
    };

    const viewAll = () => {
        setOpen(false);
        onViewAll?.(category);
    };

    return (
        <div className={styles.root} ref={root}>
            <button
                type="button"
                className={styles.bell}
                onClick={() => setOpen((v) => !v)}
                aria-label={summary.total ? `Notifications, ${summary.total} unread` : 'Notifications'}
                aria-expanded={open}
            >
                <FiBell size={18} />
                {summary.total > 0 && <span className={styles.count}>{summary.total > 99 ? '99+' : summary.total}</span>}
            </button>

            {open && (
                <div className={styles.panel} role="dialog" aria-label="Notifications">
                    <div className={styles.head}>
                        <strong>Notifications</strong>
                        <button type="button" className={styles.link} onClick={() => list.markAll({ serverFilters })} disabled={!unreadHere}>
                            <FiCheck size={13} /> Mark all read
                        </button>
                    </div>

                    <div
                        className={styles.chips}
                        role="tablist"
                        aria-label="Filter notifications"
                        ref={chipsRef}
                        data-end={chipsAtEnd}
                        onScroll={checkChipsEnd}
                    >
                        {CATEGORIES.map((c) => {
                            const n = countFor(c.key);
                            return (
                                <button
                                    key={c.key}
                                    type="button"
                                    role="tab"
                                    aria-selected={category === c.key}
                                    className={styles.chip}
                                    data-active={category === c.key}
                                    onClick={(e) => {
                                        setCategory(c.key);
                                        e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
                                    }}
                                >
                                    {c.label}
                                    {n > 0 && <span className={styles.chipCount}>{n > 99 ? '99+' : n}</span>}
                                </button>
                            );
                        })}
                    </div>

                    <div className={styles.list}>
                        {list.items.map((n) => (
                            <NotificationItem key={n.id} n={n} onOpen={openItem} onMarkRead={list.markRead} showCategory={category === 'all'} />
                        ))}
                        {!list.loading && !list.items.length && (
                            <div className={styles.empty}>
                                <FiBell size={20} />
                                <span>{list.error || 'Nothing here yet'}</span>
                                {!list.error && <small>New orders, chats, reviews and followers show up here.</small>}
                            </div>
                        )}
                        {list.loading && <div className={styles.loading}>Loading…</div>}
                    </div>

                    <button type="button" className={styles.footer} onClick={viewAll}>
                        View all notifications <FiArrowRight size={14} />
                    </button>
                </div>
            )}
        </div>
    );
}
