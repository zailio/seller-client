'use client';

// Notification categories for the business dashboards (seller / brand / distributor).
//
// The categories match the server's SELLER_CATEGORIES
// (server notification/constants/notificationCategories.js). The bell, the full
// Notifications screen and the counts on sidebar items all read from here.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    FiShoppingBag, FiMessageSquare, FiTag, FiStar, FiUserPlus, FiHeart, FiBell,
} from 'react-icons/fi';
import { bizPost } from '../../utils/bizApi';

export const POLL_MS = 60 * 1000;

// Order of the filter chips. 'all' is not a server category.
export const CATEGORIES = Object.freeze([
    { key: 'all', label: 'All', icon: FiBell },
    { key: 'order', label: 'Orders', icon: FiShoppingBag },
    { key: 'chats', label: 'Chats', icon: FiMessageSquare },
    { key: 'review', label: 'Reviews', icon: FiStar },
    { key: 'interaction', label: 'Interactions', icon: FiHeart },
    { key: 'follower', label: 'Followers', icon: FiUserPlus },
    { key: 'promo', label: 'Promotions', icon: FiTag },
]);

export const CATEGORY_BY_KEY = Object.freeze(Object.fromEntries(CATEGORIES.map((c) => [c.key, c])));

// Mirrors the server's NOTIFICATION_EVENTS (recipient: SELLER). Used only when the server
// does not send `category` on a row yet.
const CATEGORY_FOR_EVENT = Object.freeze({
    seller_new_order: 'order',
    seller_order_cancelled_by_user: 'order',
    seller_order_status: 'order',
    seller_low_stock: 'order',
    seller_account_activated: 'order',
    seller_customer_message: 'chats',
    seller_new_review: 'review',
    seller_new_follower: 'follower',
    seller_new_comment: 'interaction',
    seller_new_question: 'interaction',
    seller_product_review: 'interaction',
    seller_distributor_request: 'interaction',
    seller_distributor_decision: 'interaction',
});

export const categoryOf = (n) => n?.category || CATEGORY_FOR_EVENT[n?.event] || 'interaction';

// Which sidebar item shows the count of each category, when the server does not send
// counts per screen (`by_tab`). Followers have no screen of their own.
const TAB_FOR_CATEGORY = Object.freeze({
    order: 'orders',
    chats: 'chats',
    review: 'products',
    interaction: 'products',
    promo: 'coupons',
});

// 'feedback:questions' → 'products' (Products & Feedback holds the feedback tabs).
const screenOf = (tab) => {
    const key = String(tab || '').split(':')[0];
    return key === 'feedback' ? 'products' : key;
};

/**
 * Unread counts for the bell, the filter chips and the sidebar.
 * Uses notifications/unread-summary; falls back to notifications/unread-count (total only)
 * on servers that do not have it yet.
 * Returns { total, byCategory, byTab, refresh, clearTab, clearLocal }.
 */
export function useNotificationSummary({ auth, session }) {
    const creds = useMemo(() => ({ auth, session }), [auth, session]);
    const [summary, setSummary] = useState({ total: 0, byCategory: {}, byTab: {} });

    const refresh = useCallback(async () => {
        try {
            const d = await bizPost('notifications/unread-summary', creds);
            const byTab = {};
            if (d.by_tab) {
                Object.entries(d.by_tab).forEach(([tab, n]) => {
                    const key = screenOf(tab);
                    byTab[key] = (byTab[key] || 0) + Number(n || 0);
                });
            } else {
                Object.entries(d.by_category || {}).forEach(([cat, n]) => {
                    const key = TAB_FOR_CATEGORY[cat];
                    if (key) byTab[key] = (byTab[key] || 0) + Number(n || 0);
                });
            }
            setSummary({ total: Number(d.total || 0), byCategory: d.by_category || {}, byTab });
        } catch (_) {
            try {
                const d = await bizPost('notifications/unread-count', creds);
                setSummary((s) => ({ ...s, total: Number(d.unread || 0) }));
            } catch (__) { /* the counts are non-critical */ }
        }
    }, [creds]);

    useEffect(() => {
        if (!session) return undefined;
        refresh();
        const t = setInterval(() => {
            if (document.visibilityState === 'visible') refresh();
        }, POLL_MS);
        const onFocus = () => refresh();
        window.addEventListener('focus', onFocus);
        return () => {
            clearInterval(t);
            window.removeEventListener('focus', onFocus);
        };
    }, [refresh, session]);

    // Opening a screen marks that screen's notifications as read.
    const clearTab = useCallback(async (tab) => {
        if (!summary.byTab[tab]) return;
        setSummary((s) => ({ ...s, total: Math.max(0, s.total - (s.byTab[tab] || 0)), byTab: { ...s.byTab, [tab]: 0 } }));
        try {
            await bizPost('notifications/mark-read', creds, { tab });
        } catch (_) { /* older servers: the count comes back on the next refresh */ }
        refresh();
    }, [creds, refresh, summary.byTab]);

    return { ...summary, refresh, clearTab };
}

/**
 * One page-able notification list, filtered by category and unread state.
 * `category` is sent to the server (notifications/list); rows are also filtered here so
 * older servers that ignore the parameter still show the right rows.
 * `onChanged` runs after anything is marked read (to refresh the counts).
 */
export function useNotificationList({ auth, session, category = 'all', unreadOnly = false, limit = 20, enabled = true, onChanged }) {
    const creds = useMemo(() => ({ auth, session }), [auth, session]);
    const [items, setItems] = useState([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const load = useCallback(async (p) => {
        setLoading(true);
        setError('');
        try {
            const d = await bizPost('notifications/list', creds, {
                page: p,
                limit,
                unread_only: unreadOnly,
                ...(category !== 'all' ? { category } : {}),
            });
            const rows = (d.list || []).filter((n) => category === 'all' || categoryOf(n) === category);
            setItems((prev) => (p === 1 ? rows : [...prev, ...rows]));
            setPage(p);
            setHasMore(Boolean(d.has_more));
            setTotal(Number(d.total || 0));
        } catch (e) {
            setError(e.message || 'Could not load notifications');
        } finally {
            setLoading(false);
        }
    }, [creds, category, unreadOnly, limit]);

    useEffect(() => {
        if (enabled) load(1);
    }, [enabled, load]);

    const markRead = useCallback(async (ids) => {
        if (!ids.length) return;
        setItems((prev) => prev.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)));
        try {
            await bizPost('notifications/mark-read', creds, { ids });
        } catch (_) { /* ignore */ }
        onChanged?.();
    }, [creds, onChanged]);

    // `serverFilters` = the server understands `category` (it sent by_category in the
    // summary). Without it, only the rows on screen are marked, so another category is
    // never marked read by mistake.
    const markAll = useCallback(async ({ serverFilters }) => {
        if (category === 'all' || serverFilters) {
            setItems((prev) => prev.map((n) => ({ ...n, read: true })));
            try {
                await bizPost('notifications/mark-all-read', creds, category !== 'all' ? { category } : {});
            } catch (_) { /* ignore */ }
            onChanged?.();
            return;
        }
        await markRead(items.filter((n) => !n.read).map((n) => n.id));
    }, [category, creds, items, markRead, onChanged]);

    return { items, hasMore, total, loading, error, reload: () => load(1), loadMore: () => load(page + 1), markRead, markAll };
}
