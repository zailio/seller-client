'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FiSearch, FiClock, FiEdit2, FiCopy, FiRefreshCw, FiXCircle } from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import { bizPost } from '../../../utils/bizApi';
import { rupees, shortDate, timeAgo } from '../ui/format';
import { Badge, Drawer, Empty, Pager, SkeletonRows, Spinner, Thumb, cx, useDebouncedEffect } from '../ui/parts';
import { fieldLabel } from './fields';

// Products the seller submitted that are still waiting for (or failed) admin approval.
// Every amount comes from the server (POST /seller/products/pending — see needed-api.txt),
// so this list always matches what the customer will actually pay once it goes live.
// Changes to a live product are here too (status "pending", is_update: true, changed_fields):
// the live product stays as it is until approved. A rejected update is not listed — the seller
// gets a notification with the reason instead.

const STATUS = {
    pending: { label: 'Pending approval', tone: 'warning' },
    rejected: { label: 'Rejected', tone: 'danger' },
};

const FILTERS = [
    { id: 'pending', label: 'Pending' },
    { id: 'rejected', label: 'Rejected' },
    { id: 'all', label: 'All' },
];

const money = (n) => rupees(n, { decimals: 2 });
const changedList = (p) => (Array.isArray(p.changed_fields) ? p.changed_fields.map(fieldLabel).join(', ') : '');

export default function PendingProducts({ auth, session, addNotification, onEdit, refreshKey = 0, onCounts }) {
    const creds = useMemo(() => ({ auth, session }), [auth, session]);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('pending');
    const [page, setPage] = useState(1);
    const [data, setData] = useState({ products: [], total: 0, total_pages: 1, counts: {} });
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(null);

    const query = JSON.stringify({ search: search.trim() || undefined, status: status === 'all' ? undefined : status });

    const load = useCallback(async (p) => {
        setLoading(true);
        try {
            const res = await bizPost('products/pending', creds, { ...JSON.parse(query), page: p, page_size: 20 });
            setData({ products: res.products || [], total: res.total || 0, total_pages: res.total_pages || 1, counts: res.counts || {} });
            onCounts?.(res.counts || {});
        } catch (err) {
            addNotification({ h2: 'Pending products', desc: err.message, tag: 'error' });
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [creds, query]);

    useDebouncedEffect(() => { setPage(1); load(1); }, [query, refreshKey], 300);

    // keep the open drawer in sync after a reload
    useEffect(() => {
        if (!open) return;
        const fresh = data.products.find((p) => p.id === open.id);
        if (fresh && fresh !== open) setOpen(fresh);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data.products]);

    const goToPage = (p) => { setPage(p); load(p); };
    const counts = data.counts;
    const filtered = Boolean(search.trim());

    return (
        <div className={ui.page} style={{ padding: 0, maxWidth: 'none' }}>
            <div className={ui.cards}>
                <button type="button" className={cx(ui.card, status === 'pending' && ui.cardAccent)} style={cardBtn} onClick={() => setStatus('pending')}>
                    <span className={ui.cardLabel}>Waiting for approval</span>
                    <span className={ui.cardValue}>{counts.pending ?? '—'}</span>
                    <span className={ui.cardHint}>Usually reviewed within 24–48 hours</span>
                </button>
                <button type="button" className={cx(ui.card, status === 'rejected' && ui.cardAccent)} style={cardBtn} onClick={() => setStatus('rejected')}>
                    <span className={ui.cardLabel}>Rejected</span>
                    <span className={cx(ui.cardValue, counts.rejected ? ui.negative : undefined)}>{counts.rejected ?? '—'}</span>
                    <span className={ui.cardHint}>Fix and resubmit from Edit</span>
                </button>
                <div className={ui.card}>
                    <span className={ui.cardLabel}>Approved this month</span>
                    <span className={cx(ui.cardValue, ui.positive)}>{counts.approved_this_month ?? '—'}</span>
                    <span className={ui.cardHint}>Now live in Products</span>
                </div>
            </div>

            <div className={ui.panel}>
                <div className={ui.toolbar}>
                    <div className={ui.search}>
                        <FiSearch size={15} />
                        <input className={ui.input} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or SKU" aria-label="Search pending products" />
                    </div>
                    <div className={ui.chips} role="tablist" aria-label="Approval status">
                        {FILTERS.map((f) => (
                            <button key={f.id} type="button" role="tab" aria-selected={status === f.id} className={cx(ui.chip, status === f.id && ui.chipActive)} onClick={() => setStatus(f.id)}>
                                {f.label}
                                {f.id !== 'all' && counts[f.id] > 0 && <span className={ui.chipCount}>{counts[f.id]}</span>}
                            </button>
                        ))}
                    </div>
                    <button type="button" className={ui.btn} style={{ marginLeft: 'auto' }} onClick={() => load(page)} disabled={loading} title="Refresh">
                        {loading ? <Spinner /> : <FiRefreshCw size={14} />} Refresh
                    </button>
                </div>

                <div className={ui.tableWrap}>
                    <table className={ui.table}>
                        <thead>
                            <tr>
                                <th>Product</th>
                                <th className={ui.num}>Price</th>
                                <th className={ui.num}>MRP</th>
                                <th className={ui.num} title="Shipping charge collected from the customer">Shipping</th>
                                <th className={ui.num} title="Packing charge collected from the customer">Packing</th>
                                <th className={ui.num} title="Payment gateway / COD fee">Gateway fee</th>
                                <th className={ui.num}>Marketplace fee</th>
                                <th className={ui.num}>Net to you</th>
                                <th className={ui.num}>Customer pays</th>
                                <th>Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && !data.products.length ? <SkeletonRows rows={6} cols={10} /> : data.products.map((p) => {
                                const st = STATUS[p.status] || STATUS.pending;
                                return (
                                    <tr key={p.id} className={ui.rowClickable} onClick={() => setOpen(p)}>
                                        <td>
                                            <div className={ui.productCell}>
                                                <Thumb src={p.image} />
                                                <div style={{ minWidth: 0 }}>
                                                    <span className={ui.cellTitle} title={p.title}>
                                                        {p.is_update && <><Badge tone="info" title="Changes to a live product">Update</Badge>{' '}</>}
                                                        {p.title}
                                                    </span>
                                                    {p.is_update && changedList(p) && <span className={ui.cellSub}>Changed: {changedList(p)}</span>}
                                                    <span className={cx(ui.cellSub, ui.mono)}>{p.sku} · {timeAgo(p.submitted_at)}</span>
                                                </div>
                                            </div>
                                        </td>
                                        <td className={ui.num} style={{ fontWeight: 600 }}>{money(p.selling_price)}</td>
                                        <td className={ui.num}>{p.mrp > p.selling_price ? <s className={ui.mutedText}>{money(p.mrp)}</s> : money(p.mrp)}</td>
                                        <td className={ui.num}>{money(p.shipping_collected)}</td>
                                        <td className={ui.num}>{money(p.packing_collected)}</td>
                                        <td className={cx(ui.num, ui.mutedText)}>−{money(p.gateway_fee)}</td>
                                        <td className={cx(ui.num, ui.mutedText)}>−{money(p.marketplace_fee)}</td>
                                        <td className={cx(ui.num, p.net_amount >= 0 ? ui.positive : ui.negative)} style={{ fontWeight: 600 }}>{money(p.net_amount)}</td>
                                        <td className={ui.num} style={{ fontWeight: 700 }}>{money(p.customer_pays)}</td>
                                        <td><Badge tone={st.tone} title={p.reject_reason || undefined}>{st.label}</Badge></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                    {!loading && !data.products.length && (
                        <Empty icon={FiClock} title={filtered ? 'No products match' : status === 'rejected' ? 'Nothing rejected' : 'Nothing waiting for approval'}>
                            {filtered ? 'Try a different title or SKU.' : 'Products you upload show here until our team approves them, then they move to Products.'}
                        </Empty>
                    )}
                </div>
                <Pager page={page} totalPages={data.total_pages} total={data.total} label="products" onPage={goToPage} disabled={loading} />
            </div>

            <PendingDrawer product={open} onClose={() => setOpen(null)} onEdit={onEdit} addNotification={addNotification} />
        </div>
    );
}

const cardBtn = { textAlign: 'left', cursor: 'pointer', font: 'inherit' };

function PendingDrawer({ product, onClose, onEdit, addNotification }) {
    if (!product) return null;
    const st = STATUS[product.status] || STATUS.pending;
    const p = product;
    const copySku = () => {
        navigator.clipboard?.writeText(p.sku).then(() => addNotification({ h2: 'Copied', desc: `SKU ${p.sku} copied.`, tag: 'done' })).catch(() => { });
    };
    const charges = (Number(p.shipping_collected) || 0) + (Number(p.packing_collected) || 0);
    // true when shipping + packing are added on top of the selling price, false when the price already includes them
    const chargesOnTop = charges > 0 && Math.abs((Number(p.customer_pays) || 0) - (Number(p.selling_price) || 0) - charges) < 0.01;
    const discount = p.mrp > p.selling_price ? Math.round(((p.mrp - p.selling_price) / p.mrp) * 100) : 0;

    return (
        <Drawer
            open
            onClose={onClose}
            title={p.title}
            subtitle={`${p.is_update ? 'Changes sent' : 'Submitted'} ${shortDate(p.submitted_at)}`}
            actions={<>{p.is_update && <Badge tone="info">Update</Badge>} <Badge tone={st.tone}>{st.label}</Badge></>}
        >
            {p.is_update && (
                <section className={ui.section}>
                    <div className={ui.notice}>
                        <strong>Changes to your live product</strong>
                        {changedList(p) && <><br />Changed: {changedList(p)}</>}
                        <br />Buyers see the live version until our team approves these changes. Price and stock changes are already live.
                    </div>
                </section>
            )}
            {p.status === 'rejected' && (
                <section className={ui.section}>
                    <div className={cx(ui.notice, ui.noticeWarn)} style={{ display: 'flex', gap: 8 }}>
                        <FiXCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                        <div><strong>Why it was rejected</strong><br />{p.reject_reason || 'No reason was given. Contact support for details.'}</div>
                    </div>
                </section>
            )}

            <section className={ui.section} style={{ display: 'flex', gap: 14 }}>
                {p.image
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={p.image} alt="" style={{ width: 96, height: 96, borderRadius: 10, objectFit: 'cover', border: '1px solid #e5e7eb' }} />
                    : <span className={ui.thumb} style={{ width: 96, height: 96 }} />}
                <dl className={ui.kv} style={{ flex: 1, gridTemplateColumns: '90px 1fr' }}>
                    <dt>SKU</dt><dd><span className={ui.mono}>{p.sku}</span> <button className={ui.btnLink} onClick={copySku} aria-label="Copy SKU"><FiCopy size={12} /></button></dd>
                    {p.sub_category && <><dt>Category</dt><dd>{p.sub_category}{p.category && <span className={ui.cellSub}>{p.category}</span>}</dd></>}
                    {p.quantity !== undefined && <><dt>Stock</dt><dd>{p.quantity}</dd></>}
                    {p.weight ? <><dt>Weight</dt><dd>{p.weight} g</dd></> : null}
                </dl>
            </section>

            <section className={ui.section}>
                <h4 className={ui.sectionTitle}>What the customer pays</h4>
                <table className={ui.breakdown}>
                    <tbody>
                        <tr><td>MRP</td><td><s className={ui.mutedText}>{money(p.mrp)}</s></td></tr>
                        <tr><td>Selling price{discount > 0 && <span className={ui.breakdownNote}>{discount}% off MRP</span>}</td><td>{money(p.selling_price)}</td></tr>
                        <tr><td>Shipping collected{!chargesOnTop && <span className={ui.breakdownNote}>Included in the selling price</span>}</td><td>{chargesOnTop ? '+' : ''}{money(p.shipping_collected)}</td></tr>
                        <tr><td>Packing collected{!chargesOnTop && <span className={ui.breakdownNote}>Included in the selling price</span>}</td><td>{chargesOnTop ? '+' : ''}{money(p.packing_collected)}</td></tr>
                        <tr className={ui.breakdownTotal}><td>Customer pays</td><td>{money(p.customer_pays)}</td></tr>
                    </tbody>
                </table>
            </section>

            <section className={ui.section}>
                <h4 className={ui.sectionTitle}>What you receive</h4>
                <table className={ui.breakdown}>
                    <tbody>
                        <tr><td>Customer pays</td><td>{money(p.customer_pays)}</td></tr>
                        <tr><td>Shipping &amp; packing<span className={ui.breakdownNote}>Passed to the courier</span></td><td>−{money(charges)}</td></tr>
                        <tr><td>Gateway fee<span className={ui.breakdownNote}>Payment gateway / COD collection fee</span></td><td>−{money(p.gateway_fee)}</td></tr>
                        <tr><td>Marketplace fee{p.marketplace_fee_percent ? <span className={ui.breakdownNote}>{p.marketplace_fee_percent}% of selling price</span> : null}</td><td>−{money(p.marketplace_fee)}</td></tr>
                        <tr className={ui.breakdownTotal}><td>Net to you<span className={ui.breakdownNote}>Before product cost, coupons and offers</span></td><td className={p.net_amount >= 0 ? ui.positive : ui.negative}>{money(p.net_amount)}</td></tr>
                    </tbody>
                </table>
            </section>

            {onEdit && (
                <section className={ui.section} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button className={cx(ui.btn, ui.btnPrimary)} onClick={() => { onClose(); onEdit(p.sku); }}>
                        <FiEdit2 size={14} /> {p.status === 'rejected' ? 'Fix and resubmit' : 'Edit details'}
                    </button>
                </section>
            )}
        </Drawer>
    );
}
