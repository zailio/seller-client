'use client';
import styles from './css/options.module.css';

// Tabs where orders wait on the seller (accept, print label / dispatch, hand over).
// They show a count badge so the seller sees there is work to do.
// `slug` is how the tab appears in the URL: /orders/seller-cancelled
export const TABS = [
    { key: 'pending', slug: 'pending', label: 'Pending', actionNeeded: true },
    { key: 'confirmed', slug: 'confirmed', label: 'Confirmed', actionNeeded: true },
    { key: 'pickup', slug: 'pickup', label: 'Pickup', actionNeeded: true },
    { key: 'processing', slug: 'processing', label: 'Processing' },
    { key: 'completed', slug: 'completed', label: 'Completed' },
    { key: 'uc', slug: 'user-cancelled', label: 'User Cancelled' },
    { key: 'sc', slug: 'seller-cancelled', label: 'Seller Cancelled' },
    { key: 'rto', slug: 'rto', label: 'RTO' },
];
export const tabFromSlug = (slug) => TABS.find((t) => t.slug === slug || t.key === slug)?.key || 'pending';
export const slugFromTab = (key) => TABS.find((t) => t.key === key)?.slug || 'pending';

const Options = ({ activeTab, setActiveTab, overall }) => {
    return (
        <div className={styles.orderTabs} role="tablist">
            {TABS.map(({ key, label, actionNeeded }) => {
                const count = actionNeeded ? Number(overall?.[key]) || 0 : 0;
                return (
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === key}
                        key={key}
                        className={`${styles.tab} ${activeTab === key ? styles.active : ''}`}
                        onClick={() => setActiveTab(key)}
                    >
                        {label}
                        {count > 0 && (
                            <span className={styles.badge} aria-label={`${count} need action`}>
                                {count > 99 ? '99+' : count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
};

export default Options;
