'use client';

import { useState, useEffect, useCallback } from 'react';
import styles from './order.module.css';
import config from '../../../utils/config';
import Wait from '../../../components/wait';

import PopUp from './sub/popUp';
import { customerInfo } from '../ui/format';
import Reason from './sub/cancel';
import Overall from './sub/overall';
import Options, { tabFromSlug, slugFromTab } from './sub/options';
import PendingOrders from './sub/pending';
import ConfirmedOrders from './sub/confirmed';
import PickupOrders from './sub/pickup';
import ProcessingOrders from './sub/processing';
import CompletedOrders from './sub/completed';
import CancelledOrders from './sub/cancelledTable';
import RtoOrders from './sub/rto';

import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';


const formatMoney = (value) => `₹${Number(value).toLocaleString('en-IN')}`;
const NOT_RECORDED = 'Not recorded'; // null = the value was not saved on an old order
const moneyOrNot = (v) => (v === null || v === undefined ? NOT_RECORDED : formatMoney(v));
const FEE_LABEL = { 'Gateway fee': 'Payment gateway fee', 'COD fee': 'COD fee' };

// Builds the popup rows from the server's price_details. Nothing is calculated here.
const priceSplit = (order) => {
    const pd = order.price_details;
    const paymentType = order.payment_type === 'prepaid' ? 'Prepaid' : order.payment_type === 'cod' ? 'COD' : order.payment_type;
    if (!pd) {
        return { price: { 'Total paid by customer': moneyOrNot(order.amount), 'Payment type': paymentType } };
    }
    const rows = {};
    rows[`Product amount (x ${order.items})`] = moneyOrNot(pd.product_amount);
    if (pd.courier == null && pd.packing == null && pd.collected_fee == null && pd.shipping_total != null) {
        rows['Shipping, packing and fees'] = formatMoney(pd.shipping_total);
    } else {
        rows['Shipping charge'] = moneyOrNot(pd.courier);
        rows['Packing charge'] = moneyOrNot(pd.packing);
        rows[FEE_LABEL[pd.collected_fee_label] || 'Payment gateway / COD fee'] = moneyOrNot(pd.collected_fee);
    }
    const discount = (label, v) => {
        if (v === 0) return;
        rows[label] = v === null || v === undefined ? NOT_RECORDED : `- ${formatMoney(v)}`;
    };
    discount(order.coupon ? `Coupon discount (${order.coupon})` : 'Coupon discount', pd.coupon_discount);
    discount('Event offer', pd.event_offer_discount);
    discount('Prepaid discount', pd.prepaid_discount);
    rows['Total paid by customer'] = moneyOrNot(pd.total);
    rows['Payment type'] = paymentType;

    const out = { price: rows };
    if (pd.marketplace_fee != null) {
        out.wallet = { 'Marketplace fee (from your wallet)': formatMoney(pd.marketplace_fee) };
    }
    return out;
};

const EMPTY_CACHE = {
    pending: false,
    confirmed: false,
    pickup: false,
    processing: false,
    completed: false,
    uc: false,
    sc: false,
    rto: false
};

// subTab / onSubTabChange keep the open tab in the URL: /orders/confirmed
// onNavigate: the dashboard's navigate ('vms' opens VMS, where RTO parcels are filmed)
const OrderManagement = ({ auth, session, addNotification, overall, setOverall, warehouse, subTab, onSubTabChange, onNavigate }) => {
    const [showResone, setShowResone] = useState(false);
    const [reshowReason, setReshowReason] = useState(false);
    const urlTab = tabFromSlug(subTab);
    const [activeTab, setActiveTabState] = useState(urlTab);
    useEffect(() => { setActiveTabState(urlTab); }, [urlTab]); // back / forward
    const setActiveTab = useCallback((tab) => {
        setActiveTabState(tab);
        onSubTabChange?.(slugFromTab(tab));
    }, [onSubTabChange]);

    // one slot per tab: false = needs (re)fetch, array = loaded data
    const [ordersCache, setOrdersCache] = useState(EMPTY_CACHE);

    const [sortOption, setSortOption] = useState('latest');
    const [filter, setFilter] = useState(false);
    const [openMenus, setOpenMenus] = useState({});
    const [showSomething, setShowSomeThing] = useState(false);
    const [showData, setShowData] = useState({});

    const getOrderMetrics = useCallback(async () => {
        try {
            const res = await fetch(config.SERVER_URL + '/seller/order-metrics', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
                body: JSON.stringify({ session_id: session }),
            });
            if (!res.ok) throw new Error(`Error: ${res.statusText}`);
            const result = await res.json();
            if (result.data.status) setOverall(result.data.data);
            else throw new Error('error');
        } catch (e) {
            console.log(e);
        }
    }, [auth, session, setOverall]);

    // fetches one tab's data regardless of which tab is currently active
    const fetchTab = useCallback(async (tab) => {
        try {
            let url = config.SERVER_URL;
            const body = { session_id: session };
            if (tab === 'pending') {
                url += '/seller/list-pending';
            } else if (tab === 'confirmed') {
                url += '/seller/list-confirmed-order';
            } else if (tab === 'pickup') {
                url += '/seller/list-pickup';
            } else if (tab === 'processing') {
                url += '/seller/list-processing';
            } else if (tab === 'completed') {
                url += '/seller/completed-list';
            } else if (tab === 'sc') {
                url += '/seller/seller-cancelled';
            } else {
                // uc / rto (rto: docs/ORDER_RTO_SERVER_PROMPT.txt)
                url += '/seller/list-order';
                body.method = tab;
            }
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
                body: JSON.stringify(body),
            });
            if (!res.ok) throw new Error(`Error: ${res.statusText}`);
            const result = await res.json();
            if (result.data.status) {
                console.log('fetched', tab, result.data.data);
                setOrdersCache(prev => ({ ...prev, [tab]: result.data.data }));
            } else throw new Error('error');
        } catch (e) {
            console.log(e);
            // leave the slot as false so the tab retries on next visit
        }
    }, [auth, session]);

    // Called by child components right after a mutating action succeeds
    // (confirm / cancel / dispatch). Drops the order from its old tab
    // immediately, and marks the destination tab as needing a fresh fetch —
    // this is what fixes tabs showing stale rows after switching away.
    const handleOrderMoved = useCallback((orderId, fromTab, toTab) => {
        setOrdersCache(prev => {
            const next = { ...prev };
            if (Array.isArray(next[fromTab])) {
                next[fromTab] = next[fromTab].filter(o => o.id !== orderId);
            }
            if (toTab) next[toTab] = false;
            return next;
        });
        getOrderMetrics();
    }, [getOrderMetrics]);

    useEffect(() => {
        if (!overall) getOrderMetrics();
        // the open tab (from the URL) is fetched by the effect below
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (ordersCache[activeTab] === false) fetchTab(activeTab);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeTab]);

    useEffect(() => {
        if (!showSomething) return;
        const current = { ...showData };
        if (!current[showSomething.type]) current[showSomething.type] = {};
        if (!current[showSomething.type][showSomething.id]) {
            const currentList = ordersCache[activeTab] || [];
            const currentTab = currentList.find(a => a.id === showSomething.id);
            if (!currentTab) return;
            if (showSomething.type === 'customer') {
                // name, district, state and state code only — never phone or address
                current[showSomething.type][showSomething.id] = {
                    'customer info': customerInfo(currentTab.address, currentTab.customer),
                };
            } else if (showSomething.type === 'full-timeline') {
                current[showSomething.type][showSomething.id] = {
                    updates: currentTab.updates
                };
            } else if (showSomething.type === 'price') {
                const split = priceSplit(currentTab);
                current[showSomething.type][showSomething.id] = { price: split.price };
                if (Array.isArray(currentTab.used_combo) && currentTab.used_combo.length) {
                    current[showSomething.type][showSomething.id].tableData = {
                        mainHead: 'used compo',
                        head: [
                            { label: 'quantity', span: 1 },
                            { label: 'per unit', span: 1 },
                            { label: 'total', span: 1 }
                        ],
                        value: currentTab.used_combo.map(d => [d.quantity, d.perUnit, d.total])
                    };
                }
                if (split.wallet) current[showSomething.type][showSomething.id]['from your wallet'] = split.wallet;
            } else if (showSomething.type === 'full-detiles') {
                const split = priceSplit(currentTab);
                current[showSomething.type][showSomething.id] = {
                    productData: currentTab.product,
                    'customer info': customerInfo(currentTab.address, currentTab.customer),
                    'basic details': {
                        orderID: `#${currentTab.id}`,
                        date: new Date(currentTab.date).toLocaleDateString('en-US', config.time_option)
                    },
                    'basic info': { color: currentTab.color, size: currentTab.size },
                    price: split.price,
                };
                if (Array.isArray(currentTab.used_combo) && currentTab.used_combo.length) {
                    current[showSomething.type][showSomething.id].tableData = {
                        mainHead: 'used compo',
                        head: [
                            { label: 'quantity', span: 1 },
                            { label: 'per unit', span: 1 },
                            { label: 'total', span: 1 }
                        ],
                        value: currentTab.used_combo.map(d => [d.quantity, d.perUnit, d.total])
                    };
                }
                if (split.wallet) current[showSomething.type][showSomething.id]['from your wallet'] = split.wallet;
            }
            setShowData(current);
        }
    }, [showSomething]);

    const toggleMenu = (productId) => {
        setOpenMenus(prev => ({ [productId]: !prev[productId] }));
    };

    const activeData = ordersCache[activeTab];

    return (
        <div style={{ position: 'relative' }}>
            {reshowReason && <div className='oveflowBg'>
                <div className={styles.align}>
                    <textarea readOnly rows={7} className={styles.textArea} value={reshowReason} />
                    <button onClick={() => setReshowReason(false)} className={styles.submitBtn}>close</button>
                </div>
            </div>}
            {showResone && <div className='oveflowBg'>
                <Reason
                    close={() => setShowResone(false)}
                    auth={auth}
                    session={session}
                    addNotification={addNotification}
                    order_id={showResone}
                    toggleMenu={toggleMenu}
                    onCancelled={(orderId) => handleOrderMoved(orderId, activeTab, 'sc')}
                />
            </div>}
            <div className={styles.container}>
                {showSomething && <PopUp showSomething={showSomething} setShowSomeThing={setShowSomeThing} showData={showData} />}
                <header className={styles.header}>
                    <h1 className={styles.title}>Order Management</h1>
                    <div className={styles.searchBar}>
                        <input type="text" placeholder="Search orders..." />
                        <button>Search</button>
                    </div>
                </header>

                <Overall overall={overall} />
                <div className={styles.filterSortContainer}>
                    <Options activeTab={activeTab} setActiveTab={setActiveTab} overall={overall} />
                    <div className={styles.sortOptions}>
                        <select value={sortOption} onChange={(e) => setSortOption(e.target.value)} className={styles.sortSelect}>
                            <option value="all">All</option>
                            <option value="latest">Latest Orders</option>
                            <option value="oldest">Oldest Orders</option>
                            <option value="prepaid">Prepaid Orders</option>
                            <option value="COD">COD Orders</option>
                            <option value="price-high">Price: High to Low</option>
                            <option value="price-low">Price: Low to High</option>
                        </select>
                    </div>
                </div>
                {
                    activeData === false
                        ? <Wait />
                        : <div className={styles.tableContainer}>
                            {
                                activeTab === 'pending' ?
                                    <PendingOrders
                                        pending={activeData}
                                        openMenus={openMenus}
                                        toggleMenu={toggleMenu}
                                        activeTab={activeTab}
                                        setShowSomeThing={setShowSomeThing}
                                        setShowResone={setShowResone}
                                        session={session}
                                        auth={auth}
                                        onOrderMoved={handleOrderMoved}
                                    />
                                    : activeTab === 'confirmed' ?
                                        <ConfirmedOrders
                                            openMenus={openMenus}
                                            toggleMenu={toggleMenu}
                                            activeTab={activeTab}
                                            setShowSomeThing={setShowSomeThing}
                                            setShowResone={setShowResone}
                                            session={session}
                                            auth={auth}
                                            confirmed={activeData}
                                            loading={false}
                                            warehouse={warehouse}
                                            addNotification={addNotification}
                                            onOrderMoved={handleOrderMoved}
                                        />
                                        : activeTab === 'pickup' ?
                                            <PickupOrders
                                                openMenus={openMenus}
                                                toggleMenu={toggleMenu}
                                                activeTab={activeTab}
                                                setShowSomeThing={setShowSomeThing}
                                                setShowResone={setShowResone}
                                                session={session}
                                                auth={auth}
                                                pickup={activeData}
                                                loading={false}
                                                addNotification={addNotification}
                                                warehouse={warehouse}
                                                onOrderMoved={handleOrderMoved}
                                            />
                                            : activeTab === 'processing' ?
                                                <ProcessingOrders
                                                    processing={activeData}
                                                    setShowSomeThing={setShowSomeThing}
                                                    addNotification={addNotification}
                                                />
                                                : activeTab === 'completed' ?
                                                    <CompletedOrders
                                                        data={activeData}
                                                        setShowSomeThing={setShowSomeThing}
                                                        session={session}
                                                        auth={auth}
                                                        addNotification={addNotification}
                                                    />
                                                    : (activeTab === 'sc' || activeTab === 'uc') ?
                                                        <CancelledOrders
                                                            data={activeData}
                                                            activeTab={activeTab}
                                                            setReason={setReshowReason}
                                                            session={session}
                                                            auth={auth}
                                                            addNotification={addNotification}
                                                            isSellerCancelled={activeTab === 'sc'}
                                                        />
                                                        : activeTab === 'rto' ?
                                                            <RtoOrders
                                                                data={activeData}
                                                                onRecordRto={onNavigate ? () => onNavigate('vms') : null}
                                                            />
                                                        : <table className={styles.productTable}>
                                                            <tbody className={styles.tableBody}>
                                                                <tr className={styles.tableRow}>
                                                                    <td colSpan={6} className={styles.noResultsCell}>No products found matching your criteria</td>
                                                                </tr>
                                                            </tbody>
                                                        </table>
                            }
                        </div>
                }
            </div>
        </div>
    );
};

export default OrderManagement;