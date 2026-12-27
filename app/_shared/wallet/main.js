'use client';

// Wallet | Payouts — one screen, two tabs (URL: /wallet, /wallet/payouts).
//
// Wallet:  the seller's money held by AajTeq.
//   All       every wallet entry (ledger)
//   Received  money the seller added (recharges)
//   Deducted  money taken per order: product cost + marketplace fee (+ shipping when booked)
//   Marketplace fee rule: a fixed fee on every order, even a cancelled one, but it is only
//   collected 4 hours after the order is placed. An order cancelled inside those 4 hours
//   pays no marketplace fee.
//
// Payouts: one row per payout day (orders count, amount). Clicking a day opens a right
// drawer with short info about each order in it.
//
// Backend contract: wallet-payouts-api.txt (project root).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    FiCreditCard, FiArrowDownLeft, FiArrowUpRight, FiClock, FiSend, FiRefreshCw, FiInfo, FiCalendar, FiPackage,
} from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './wallet.module.css';
import { Badge, Drawer, Empty, Spinner, Thumb, cx } from '../ui/parts';
import { rupees, dateTime, shortDate, orderStatus } from '../ui/format';
import { sellerPost } from '../../../utils/sellerApi';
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
    product_cost: 'Product cost',
    product_cost_refund: 'Product cost refund',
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

const PAYOUT_STATUS = {
    paid: { label: 'Paid', tone: 'success' },
    processing: { label: 'Processing', tone: 'info' },
    scheduled: { label: 'Scheduled', tone: 'warning' },
    hold: { label: 'On hold', tone: 'danger' },
    failed: { label: 'Failed', tone: 'danger' },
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
                        <span className={ui.cardHint}>Product cost, fees and shipping come from here</span>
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
                        {summary ? `Product cost ${rupees(summary.product_cost_total)} · Fees ${rupees(summary.marketplace_fee_total)}` : 'Product cost and marketplace fees'}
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
                    Each order takes its <strong>product cost</strong> and a fixed <strong>{rupees(fee)} marketplace fee</strong> from your wallet.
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
                        <th className={ui.num}>Product cost</th>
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
                        const costRefunded = d.product_cost_status === 'refunded';
                        const feeAmount = d.marketplace_fee ?? fee;
                        const total = d.total_deducted ?? (
                            (costRefunded ? 0 : Number(d.product_cost || 0))
                            + (fs === 'charged' ? feeAmount : 0)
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
                                    <span className={costRefunded ? styles.struck : undefined}>{rupees(d.product_cost, { decimals: 2 })}</span>
                                    {costRefunded && <span className={ui.cellSub}>Refunded</span>}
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

/* ─────────────────────────── Payouts tab ─────────────────────────── */

function PayoutsTab({ creds }) {
    const [list, loadList] = usePagedList('/seller/payouts', creds);
    const [openDate, setOpenDate] = useState(null);

    useEffect(() => { loadList(true); }, [loadList]);

    const s = list.extra;
    const open = useMemo(() => list.items.find((p) => p.date === openDate) || null, [list.items, openDate]);

    return (
        <>
            <div className={ui.cards}>
                <div className={cx(ui.card, ui.cardAccent)}>
                    <span className={ui.cardLabel}>Paid to your bank</span>
                    <span className={ui.cardValue}>{s ? rupees(s.paid_total, { decimals: 2 }) : '—'}</span>
                    <span className={ui.cardHint}>{s?.last_paid_at ? `Last payout ${shortDate(s.last_paid_at)}` : 'All time'}</span>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Upcoming</span>
                    <span className={ui.cardValue}>{s ? rupees(s.upcoming_total, { decimals: 2 }) : '—'}</span>
                    <span className={ui.cardHint}>{s?.next_payout_date ? `Next on ${shortDate(s.next_payout_date)}` : 'Scheduled and processing'}</span>
                </div>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Orders paid out</span>
                    <span className={ui.cardValue}>{s ? Number(s.orders_total || 0).toLocaleString('en-IN') : '—'}</span>
                    <span className={ui.cardHint}>{s?.bank ? `${s.bank.name || 'Bank'} •••• ${s.bank.last4 || ''}` : ' '}</span>
                </div>
            </div>

            <div className={ui.panel}>
                <div className={ui.toolbar}>
                    <span className={ui.panelTitle}>Daily payouts</span>
                    <div style={{ flex: 1 }} />
                    <button className={cx(ui.btn, ui.btnSm)} onClick={() => loadList(true)} disabled={list.loading}><FiRefreshCw size={14} /> Refresh</button>
                </div>

                {list.items.length > 0 && (
                    <div className={ui.tableWrap}>
                        <table className={ui.table}>
                            <thead>
                                <tr><th>Day</th><th className={ui.num}>Orders</th><th className={ui.num}>Amount</th><th>Status</th><th>Paid on</th><th>UTR</th></tr>
                            </thead>
                            <tbody>
                                {list.items.map((p) => {
                                    const st = PAYOUT_STATUS[p.status] || { label: p.status, tone: 'neutral' };
                                    return (
                                        <tr key={p.date} className={cx(ui.rowClickable, openDate === p.date && ui.rowSelected)} onClick={() => setOpenDate(p.date)}>
                                            <td style={{ whiteSpace: 'nowrap' }}>
                                                <span className={ui.cellTitle}><FiCalendar size={13} style={{ verticalAlign: -2, marginRight: 6 }} />{shortDate(p.date)}</span>
                                            </td>
                                            <td className={ui.num}>{Number(p.orders_count || 0).toLocaleString('en-IN')}</td>
                                            <td className={ui.num} style={{ fontWeight: 600 }}>{rupees(p.amount, { decimals: 2 })}</td>
                                            <td><Badge tone={st.tone} title={p.hold_reason || undefined}>{st.label}</Badge></td>
                                            <td style={{ whiteSpace: 'nowrap' }}>{p.paid_at ? shortDate(p.paid_at) : p.expected_at ? `Expected ${shortDate(p.expected_at)}` : '—'}</td>
                                            <td><span className={ui.mono}>{p.utr || '—'}</span></td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}

                <ListError state={list} what="Payouts" />
                {!list.loading && !list.error && list.page > 0 && !list.items.length && (
                    <Empty icon={FiSend} title="No payouts yet">Delivered orders are paid out to your bank day by day. They will show here.</Empty>
                )}
                <LoadMore state={list} onMore={() => loadList()} />
            </div>

            <PayoutDrawer creds={creds} payout={open} onClose={() => setOpenDate(null)} />
        </>
    );
}

function PayoutDrawer({ creds, payout, onClose }) {
    const [detail, setDetail] = useState(null);
    const [error, setError] = useState('');
    const date = payout?.date;

    useEffect(() => {
        if (!date) return undefined;
        let live = true;
        setDetail(null);
        setError('');
        sellerPost('/seller/payouts/day', { session_id: creds.session, date }, creds.auth).then((r) => {
            if (!live) return;
            if (r.ok) setDetail(r.data);
            else setError(r.data.message);
        });
        return () => { live = false; };
    }, [date, creds]);

    const st = payout ? (PAYOUT_STATUS[payout.status] || { label: payout.status, tone: 'neutral' }) : null;
    const orders = Array.isArray(detail?.orders) ? detail.orders : [];

    return (
        <Drawer
            open={Boolean(payout)}
            onClose={onClose}
            title={payout ? `Payout · ${shortDate(payout.date)}` : 'Payout'}
            subtitle={payout ? `${payout.orders_count} order${payout.orders_count === 1 ? '' : 's'} · ${rupees(payout.amount, { decimals: 2 })}` : ''}
            actions={st && <Badge tone={st.tone}>{st.label}</Badge>}
        >
            {payout && (
                <section className={ui.section}>
                    <dl className={ui.kv}>
                        <dt>Amount</dt><dd style={{ fontWeight: 600 }}>{rupees(payout.amount, { decimals: 2 })}</dd>
                        <dt>Orders</dt><dd>{payout.orders_count}</dd>
                        <dt>{payout.paid_at ? 'Paid on' : 'Expected on'}</dt><dd>{shortDate(payout.paid_at || payout.expected_at)}</dd>
                        {payout.utr && <><dt>UTR</dt><dd className={ui.mono}>{payout.utr}</dd></>}
                        {detail?.bank && <><dt>Bank</dt><dd>{detail.bank.name} •••• {detail.bank.last4}</dd></>}
                    </dl>
                    {payout.hold_reason && <div className={cx(ui.notice, ui.noticeWarn)} style={{ marginTop: 12 }}>{payout.hold_reason}</div>}
                </section>
            )}

            <section className={ui.section}>
                <h4 className={ui.sectionTitle}>Orders in this payout</h4>
                {error && <div className={cx(ui.notice, ui.noticeWarn)}>{error}</div>}
                {!detail && !error && (
                    <div style={{ display: 'grid', gap: 12 }}>
                        {[80, 60, 90, 70].map((w, i) => <span key={i} className={ui.skeleton} style={{ width: `${w}%` }} />)}
                    </div>
                )}
                {detail && !orders.length && <Empty icon={FiPackage} title="No orders listed" />}
                <ul className={styles.orderList}>
                    {orders.map((o) => {
                        const os = orderStatus(o.status, o.visible_status);
                        return (
                            <li key={o.order_id}>
                                <Thumb src={o.product?.image} />
                                <div className={styles.orderMain}>
                                    <span className={ui.cellTitle} title={o.product?.title}>{o.product?.title || '—'}</span>
                                    <span className={ui.cellSub}>
                                        <span className={ui.mono}>{o.order_label || o.order_id}</span> · Qty {o.quantity ?? 1}
                                        {o.payment_type ? ` · ${o.payment_type === 'cod' ? 'COD' : 'Prepaid'}` : ''}
                                    </span>
                                    <span className={ui.cellSub}>
                                        Sold {rupees(o.sold_price, { decimals: 2 })}
                                        {o.delivered_at ? ` · Delivered ${shortDate(o.delivered_at)}` : ''}
                                    </span>
                                </div>
                                <div className={styles.orderAmt}>
                                    <strong>{rupees(o.payout_amount, { decimals: 2 })}</strong>
                                    <Badge tone={os.tone}>{os.label}</Badge>
                                </div>
                            </li>
                        );
                    })}
                </ul>
                {detail?.has_more && <p className={ui.mutedText} style={{ marginTop: 8 }}>Showing the first {orders.length} orders.</p>}
            </section>
        </Drawer>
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

            {/* both stay mounted so switching tabs keeps loaded lists */}
            <div hidden={tab !== 'wallet'}><WalletTab creds={creds} addNotification={addNotification} /></div>
            {/* payouts load on first visit, then stay mounted */}
            <div hidden={tab !== 'payouts'}>{(tab === 'payouts' || payoutsSeen) && <PayoutsTab creds={creds} />}</div>
        </div>
    );
}
