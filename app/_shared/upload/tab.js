// components/TabNavigation.jsx
'use client';

import { memo } from 'react';
import styles from './css/tab.module.css';

const LABELS = { webview: 'Web View' };

const TabNavigation = memo(({ activeTab, setActiveTab }) => (
    <div className={styles.tab_navigation}>
        {['basic', 'details', 'media', 'pricing', 'extras', 'attachments', 'webview', 'upload'].map(tab => (
            <button
                key={tab}
                className={`${styles.tab} ${activeTab === tab ? styles.active : ''}`}
                onClick={() => setActiveTab(tab)}
            >
                {LABELS[tab] || tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
        ))}
    </div>
));

export default TabNavigation;