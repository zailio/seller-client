'use client';

// One notification row, used by the bell dropdown and the Notifications screen.
import { FiCheck } from 'react-icons/fi';
import styles from './notify.module.css';
import { CATEGORY_BY_KEY, categoryOf } from './notifications';
import { timeAgo } from '../_shared/ui/format';

export default function NotificationItem({ n, onOpen, onMarkRead, showCategory = false }) {
    const category = categoryOf(n);
    const meta = CATEGORY_BY_KEY[category] || CATEGORY_BY_KEY.all;
    const Icon = meta.icon;
    return (
        <div className={styles.item} data-unread={!n.read}>
            <button type="button" className={styles.itemMain} onClick={() => onOpen(n)}>
                <span className={styles.icon} data-cat={category}><Icon size={15} /></span>
                <span className={styles.text}>
                    <span className={styles.title}>{n.title}</span>
                    {n.body && <span className={styles.body}>{n.body}</span>}
                    <span className={styles.meta}>
                        {showCategory && <span>{meta.label}</span>}
                        <span>{timeAgo(n.createdAt)}</span>
                    </span>
                </span>
            </button>
            {!n.read && onMarkRead ? (
                <button type="button" className={styles.markBtn} onClick={() => onMarkRead([n.id])} title="Mark as read" aria-label="Mark as read">
                    <span className={styles.dot} aria-hidden="true" />
                    <FiCheck size={14} className={styles.check} aria-hidden="true" />
                </button>
            ) : <span className={styles.markSpacer} />}
        </div>
    );
}
