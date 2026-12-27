'use client';

// Wallet | Payouts — one screen, two tabs (URL: /wallet, /wallet/payouts).
//
// Wallet:  the seller's money held by AajTeq.
//   All       every wallet entry (ledger)
//   Received  money the seller added (recharges)
//   Deducted  money taken per order: marketplace fee (+ shipping when booked).
//             Sellers own their stock, so product cost never touches the wallet.
//   Marketplace fee rule: a fixed fee on every order, even a cancelled one, but it is only
//   collected 4 hours after the order is placed. An order cancelled inside those 4 hours
//   pays no marketplace fee.
//
// Payouts: one row per payout day (orders count, amount). Clicking a day opens a right
// drawer with short info about each order in it. Lives in ./payouts.js (sample data
// until POST /seller/payouts exists).
//
// Backend contract: wallet-payouts-api.txt (project root).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    FiCreditCard, FiArrowDownLeft, FiArrowUpRight, FiClock, FiSend, FiRefreshCw, FiInfo,
} from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './wallet.module.css';
import { Badge, Empty, Spinner, Thumb, cx } from '../ui/parts';
import { rupees, dateTime, orderStatus } from '../ui/format';
import { sellerPost } from '../../../utils/sellerApi';
import Payouts from './payouts';
import WalletRecharge, { DEFAULT_RULES, getPendingRecharge, pollRechargeStatus } from '../components/WalletRecharge';

export const MARKETPLACE_FEE = 5; // ₹ per order (server may send its own value)
export const FEE_DELAY_HOURS = 4;
const HOUR = 3600 * 1000;

const TABS = [
    { id: 'wallet', label: 'Wallet', icon: FiCreditCard },
    { id: 'payouts', label: 'Payouts', icon: FiSend },
];

const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'received', label: 'Received' },
    { id: 'deducted', label: 'Deducted' },
];

const KIND_LABEL = {
    recharge: 'Money added',
    marketplace_fee: 'Marketplace fee',
    shipping: 'Shipping',
    shipping_refund: 'Shipping refund',
    adjustment: 'Adjustment',
};

const RECHARGE_STATUS = {
    paid: { label: 'Added', tone: 'success' },
    created: { label: 'Waiting for payment', tone: 'warning' },
    failed: { label: 'Failed', tone: 'danger' },
    expired: { label: 'Expired', tone: 'neutral' },
};

const isCancelled = (status) => status === 'sc' || status === 'uc' || status === 'cancelled';

/**
 * Marketplace fee state of one order.
 *   pending  placed less than 4h ago and not cancelled → collected at `due_at`
 *   charged  4h have passed (cancelled later or not)
 *   waived   cancelled inside the first 4h → no fee
 * The server's `fee_status` wins; this is only the fallback when it is missing.
 */
export function feeState(row, now = Date.now()) {
    const placed = new Date(row.placed_at || row.created_at).getTime();
    const dueAt = row.fee_due_at ? new Date(row.fee_due_at).getTime() : placed + FEE_DELAY_HOURS * HOUR;
    if (row.fee_status) return { status: row.fee_status, dueAt };
    const cancelledAt = row.cancelled_at ? new Date(row.cancelled_at).getTime() : null;
    if (cancelledAt != null && cancelledAt < dueAt) return { status: 'waived', dueAt };
    if (now < dueAt) return { status: 'pending', dueAt };
    return { status: 'charged', dueAt };
}

const timeOnly = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

function FeeBadge({ row, now }) {
    const { status, dueAt } = feeState(row, now);
    if (status === 'waived') return <Badge tone="neutral" title={`Cancelled within ${FEE_DELAY_HOURS} hours of the order`}>Waived</Badge>;
    if (status === 'pending') return <Badge tone="warning" title="Collected 4 hours after the order, even if it is cancelled later">Due {timeOnly(dueAt)}</Badge>;
    return <Badge tone="success">Charged</Badge>;
}

// "Load more" list state for one endpoint.
function usePagedList(path, creds, extra) {
    const [state, setState] = useState({ page: 0, items: [], hasMore: true, loading: false, error: '', missing: false, extra: null });
    const ref = useRef(state);
    ref.current = state;
    const extraKey = JSON.stringify(extra || {});

    const load = useCallback(async (reset = false) => {
        const page = reset ? 1 : ref.current.page + 1;
        setState((s) => ({ ...s, loading: true, error: '', ...(reset ? { items: [], page: 0 } : {}) }));
        const r = await sellerPost(path, { session_id: creds.session, page, ...(extra || {}) }, creds.auth);
        setState((s) => {
            if (!r.ok) return { ...s, loading: false, error: r.data.message, missing: r.httpStatus === 404 };
            const rows = Array.isArray(r.data.data) ? r.data.data : [];
            return {
                page,
                items: reset ? rows : [...s.items, ...rows],
                hasMore: Boolean(r.data.has_more),
                loading: false,
                error: '',
                missing: false,
                extra: r.data.summary || s.extra,
            };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [path, creds, extraKey]);

    return [state, load];
}

function LoadMore({ state, onMore }) {
    return (
        <div className={styles.center}>
            {state.loading
                ? <span className={ui.mutedText}><Spinner /> Loading…</span>
                : state.hasMore && state.page > 0 && <button className={ui.btn} onClick={onMore}>Load more</button>}
        </div>
    );
}

function ListError({ state, what }) {
    if (!state.error) return null;
    if (state.missing) {
        return <Empty icon={FiClock} title={`${what} are not available yet`}>This list will show here as soon as it is switched on for your account.</Empty>;
    }
    return <div className={cx(ui.notice, ui.noticeWarn)} style={{ margin: 16 }}>{state.error}</div>;
}

/* ─────────────────────────── Wallet tab ─────────────────────────── */

function WalletTab({ creds, addNotification }) {
    const [balance, setBalance] = useState(null);
    const [rules, setRules] = useState(DEFAULT_RULES);
    const [summary, setSummary] = useState(null);
    const [fee, setFee] = useState(MARKETPLACE_FEE);
    const [filter, setFilter] = useState('all');
    const [showAdd, setShowAdd] = useState(false);
    const [now, setNow] = useState(() => Date.now());
    const checking = useRef(false);

    const [entries, loadEntries] = usePagedList('/seller/wallet/entries', creds, { type: 'all' });
    const [recharges, loadRecharges] = usePagedList('/seller/wallet/recharges', creds);
    const [deductions, loadDeductions] = usePagedList('/seller/wallet/deductions', creds);
    const lists = { all: [entries, loadEntries], received: [recharges, loadRecharges], deducted: [deductions, loadDeductions] };

    const loadWallet = useCallback(async () => {
        const r = await sellerPost('/seller/wallet', { session_id: creds.session }, creds.auth);
        if (!r.ok) return;
        if (typeof r.data.balance === 'number') setBalance(r.data.balance);
        if (r.data.rules) setRules({ ...DEFAULT_RULES, ...r.data.rules });
        if (r.data.summary) setSummary(r.data.summary);
        if (typeof r.data.marketplace_fee === 'number') setFee(r.data.marketplace_fee);
    }, [creds]);

    const refreshAll = useCallback(() => {
        loadWallet();
        loadEntries(true);
        loadRecharges(true);
        loadDeductions(true);
    }, [loadWallet, loadEntries, loadRecharges, loadDeductions]);

    // A recharge left open (Checkout closed, app switched away): ask the server again.
    const checkPending = useCallback(async () => {
        const orderId = getPendingRecharge();
        if (!orderId || checking.current) return;
        checking.current = true;
        const res = await pollRechargeStatus({ auth: creds.auth, session: creds.session, orderId });
        checking.current = false;
        if (res?.recharge?.status === 'paid') {
            setBalance(res.balance);
            addNotification?.({ h2: 'Money added', desc: `${rupees(res.recharge.amount, { decimals: 2 })} added to your wallet.`, tag: 'done' });
            refreshAll();
        }
    }, [creds, addNotification, refreshAll]);

    useEffect(() => {
        loadWallet();
        checkPending();
        const onVisible = () => { if (document.visibilityState === 'visible') checkPending(); };
        document.addEventListener('visibilitychange', onVisible);
        const t = setInterval(() => setNow(Date.now()), 60 * 1000); // keeps "Due 3:40 PM" fresh
        return () => { document.removeEventListener('visibilitychange', onVisible); clearInterval(t); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const [state, load] = lists[filter];
        if (state.page === 0 && !state.loading && !state.error) load(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filter]);

    const [current, loadCurrent] = lists[filter];
    const pendingFees = summary?.fee_pending_count;

    return (
        <>
            <div className={ui.cards}>
                <div className={cx(ui.card, ui.cardAccent, styles.balanceCard)}>
                    <div>
                        <span className={ui.cardLabel}>Wallet balance</span>
                        <span className={cx(ui.cardValue, balance < 0 && ui.negative)}>{balance == null ? '…' : rupees(balance, { decimals: 2 })}</span>
                        <span className={ui.cardHint}>Marketplace fees and shipping come from here</span>
                    </div>
                    <button className={cx(ui.btn, ui.btnPrimary)} onClick={() => setShowAdd(true)}>+ Add money</button>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Received</span>
                    <span className={cx(ui.cardValue, ui.positive)}>{summary ? rupees(summary.received_total, { decimals: 2 }) : '—'}</span>
                    <span className={ui.cardHint}>Money you added</span>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Deducted</span>
                    <span className={ui.cardValue}>{summary ? rupees(summary.deducted_total, { decimals: 2 }) : '—'}</span>
                    <span className={ui.cardHint}>
                        {summary ? `Fees ${rupees(summary.marketplace_fee_total)} · Shipping ${rupees(summary.shipping_total)}` : 'Marketplace fees and shipping'}
                    </span>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Fees due soon</span>
                    <span className={ui.cardValue}>{pendingFees != null ? rupees(summary.fee_pending_amount ?? pendingFees * fee) : '—'}</span>
                    <span className={ui.cardHint}>{pendingFees != null ? `${pendingFees} order${pendingFees === 1 ? '' : 's'} under ${FEE_DELAY_HOURS} hours old` : ' '}</span>
                </div>
            </div>

            <div className={ui.notice} style={{ marginBottom: 16, display: 'flex', gap: 8 }}>
                <FiInfo size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                    Each order takes a fixed <strong>{rupees(fee)} marketplace fee</strong> from your wallet.
                    The fee is collected {FEE_DELAY_HOURS} hours after the order is placed, even if the order is cancelled later.
                    An order cancelled within the first {FEE_DELAY_HOURS} hours pays no marketplace fee.
                </span>
            </div>

            <div className={ui.panel}>
                <div className={ui.toolbar}>
                    <div className={ui.chips} role="group" aria-label="Wallet history">
                        {FILTERS.map((f) => (
                            <button key={f.id} className={cx(ui.chip, filter === f.id && ui.chipActive)} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
                                {f.label}
                            </button>
                        ))}
                    </div>
                    <div style={{ flex: 1 }} />
                    <button className={cx(ui.btn, ui.btnSm)} onClick={refreshAll} disabled={current.loading}><FiRefreshCw size={14} /> Refresh</button>
                </div>

                {filter === 'all' && <AllTable state={entries} />}
                {filter === 'received' && <ReceivedTable state={recharges} />}
                {filter === 'deducted' && <DeductedTable state={deductions} fee={fee} now={now} />}

                <ListError state={current} what={filter === 'deducted' ? 'Order deductions' : 'Wallet entries'} />
                {!current.loading && !current.error && current.page > 0 && !current.items.length && (
                    <Empty icon={filter === 'received' ? FiArrowDownLeft : filter === 'deducted' ? FiArrowUpRight : FiCreditCard} title={
                        filter === 'received' ? 'No money added yet' : filter === 'deducted' ? 'No order deductions yet' : 'No wallet activity yet'
                    }>
                        {filter === 'received' ? 'Use “Add money” to top up your wallet.' : 'Deductions show here when orders come in.'}
                    </Empty>
                )}
                <LoadMore state={current} onMore={() => loadCurrent()} />
            </div>

            {showAdd && (
                <WalletRecharge
                    auth={creds.auth}
                    session={creds.session}
                    addNotification={addNotification}
                    rules={rules}
                    onClose={() => setShowAdd(false)}
                    onCredited={(b) => { if (typeof b === 'number') setBalance(b); refreshAll(); }}
                />
            )}
        </>
    );
}

function OrderRef({ order }) {
    if (!order) return null;
    return <span className={ui.cellSub}><span className={ui.mono}>{order.order_label || order.id}</span>{order.product_title ? ` · ${order.product_title}` : ''}</span>;
}

function AllTable({ state }) {
    if (!state.items.length) return null;
    return (
        <div className={ui.tableWrap}>
            <table className={ui.table}>
                <thead>
                    <tr><th>Date</th><th>Description</th><th>Type</th><th className={ui.num}>Amount</th><th className={ui.num}>Balance after</th></tr>
                </thead>
                <tbody>
                    {state.items.map((tx) => {
                        const credit = tx.direction === 'credit';
                        return (
                            <tr key={tx.id}>
                                <td style={{ whiteSpace: 'nowrap' }}>{dateTime(tx.created_at)}</td>
                                <td>
                                    <span className={ui.cellTitle}>{tx.description || KIND_LABEL[tx.kind] || tx.kind}</span>
                                    <OrderRef order={tx.order} />
                                </td>
                                <td><Badge tone={credit ? 'success' : 'neutral'}>{KIND_LABEL[tx.kind] || tx.kind}</Badge></td>
                                <td className={cx(ui.num, credit ? ui.positive : ui.negative)} style={{ fontWeight: 600 }}>
                                    {credit ? '+' : '−'}{rupees(Math.abs(tx.amount), { decimals: 2 })}
                                </td>
                                <td className={ui.num}>{tx.balance_after != null ? rupees(tx.balance_after, { decimals: 2 }) : '—'}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function ReceivedTable({ state }) {
    if (!state.items.length) return null;
    return (
        <div className={ui.tableWrap}>
            <table className={ui.table}>
                <thead>
                    <tr><th>Date</th><th className={ui.num}>Amount</th><th>Status</th><th>Added at</th><th>Payment ref</th></tr>
                </thead>
                <tbody>
                    {state.items.map((rc) => {
                        const st = RECHARGE_STATUS[rc.status] || { label: rc.status, tone: 'neutral' };
                        return (
                            <tr key={rc.razorpay_order_id || rc.id}>
                                <td style={{ whiteSpace: 'nowrap' }}>{dateTime(rc.created_at)}</td>
                                <td className={cx(ui.num, rc.status === 'paid' && ui.positive)} style={{ fontWeight: 600 }}>+{rupees(rc.amount, { decimals: 2 })}</td>
                                <td><Badge tone={st.tone}>{st.label}</Badge></td>
                                <td style={{ whiteSpace: 'nowrap' }}>{rc.paid_at ? dateTime(rc.paid_at) : '—'}</td>
                                <td><span className={ui.mono}>{rc.razorpay_payment_id || rc.razorpay_order_id || '—'}</span></td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

function DeductedTable({ state, fee, now }) {
    if (!state.items.length) return null;
    return (
        <div className={ui.tableWrap}>
            <table className={ui.table}>
                <thead>
                    <tr>
                        <th>Order</th>
                        <th>Product</th>
                        <th className={ui.num}>Marketplace fee</th>
                        <th className={ui.num}>Shipping</th>
                        <th className={ui.num}>Total deducted</th>
                        <th>Order status</th>
                    </tr>
                </thead>
                <tbody>
                    {state.items.map((d) => {
                        const st = orderStatus(d.status, d.visible_status);
                        const fs = feeState(d, now).status;
                        const feeAmount = d.marketplace_fee ?? fee;
                        const total = d.total_deducted ?? (
                            (fs === 'charged' ? feeAmount : 0)
                            + (d.shipping_status === 'refunded' ? 0 : Number(d.shipping_charge || 0))
                        );
                        return (
                            <tr key={d.order_id}>
                                <td style={{ whiteSpace: 'nowrap' }}>
                                    <span className={cx(ui.cellTitle, ui.mono)}>{d.order_label || d.order_id}</span>
                                    <span className={ui.cellSub}>{dateTime(d.placed_at)}</span>
                                </td>
                                <td>
                                    <div className={ui.productCell}>
                                        <Thumb src={d.product?.image} />
                                        <div style={{ minWidth: 0 }}>
                                            <span className={ui.cellTitle} title={d.product?.title}>{d.product?.title || '—'}</span>
                                            <span className={ui.cellSub}>Qty {d.quantity ?? 1}{d.product?.sku ? ` · ${d.product.sku}` : ''}</span>
                                        </div>
                                    </div>
                                </td>
                                <td className={ui.num}>
                                    <span className={fs === 'waived' ? styles.struck : undefined}>{rupees(feeAmount, { decimals: 2 })}</span>
                                    <div><FeeBadge row={d} now={now} /></div>
                                </td>
                                <td className={ui.num}>
                                    {d.shipping_charge ? (
                                        <>
                                            <span className={d.shipping_status === 'refunded' ? styles.struck : undefined}>{rupees(d.shipping_charge, { decimals: 2 })}</span>
                                            {d.shipping_status === 'refunded' && <span className={ui.cellSub}>Refunded</span>}
                                        </>
                                    ) : <span className={ui.mutedText}>—</span>}
                                </td>
                                <td className={cx(ui.num, ui.negative)} style={{ fontWeight: 600 }}>−{rupees(total, { decimals: 2 })}</td>
                                <td><Badge tone={st.tone}>{st.label}</Badge></td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

/* ─────────────────────────── screen ─────────────────────────── */

export default function WalletPayouts({ auth, session, addNotification, initialTab = 'wallet', onTabChange }) {
    const creds = useMemo(() => ({ auth, session }), [auth, session]);
    const valid = TABS.some((t) => t.id === initialTab) ? initialTab : 'wallet';
    const [tab, setTabState] = useState(valid);
    const [payoutsSeen, setPayoutsSeen] = useState(valid === 'payouts');
    useEffect(() => { setTabState(valid); }, [valid]);
    useEffect(() => { if (tab === 'payouts') setPayoutsSeen(true); }, [tab]);
    const setTab = (id) => { setTabState(id); onTabChange?.(id); };

    return (
        <div className={ui.page}>
            <div className={ui.header}>
                <div>
                    <h1 className={ui.title}>Wallet | Payouts</h1>
                    <p className={ui.subtitle}>Money you added, what each order took from it, and what was paid to your bank.</p>
                </div>
            </div>

            <div className={ui.tabs} role="tablist">
                {TABS.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} className={cx(ui.tab, tab === t.id && ui.tabActive)} onClick={() => setTab(t.id)}>
                        <t.icon size={15} /> {t.label}
                    </button>
                ))}
            </div>

            <div hidden={tab !== 'wallet'}><WalletTab creds={creds} addNotification={addNotification} /></div>
            {/* payouts load on first visit, then stay mounted */}
            <div hidden={tab !== 'payouts'}>{(tab === 'payouts' || payoutsSeen) && <Payouts addNotification={addNotification} />}</div>
        </div>
    );
}
