'use client';

import { useEffect, useMemo, useState } from 'react';
import styles from './css/pickup.module.css';
import Wait from '../../../../components/wait';
import config from '../../../../utils/config';
import { MdArrowRight, MdOutlineSettingsBackupRestore } from 'react-icons/md';
import { ImSpinner2 } from 'react-icons/im';
import { FaEllipsisV, FaInfoCircle, FaBoxOpen, FaLink } from 'react-icons/fa';
import LabelViewer from '../../../../components/LabelViewer';
import { customerPlace } from '../../ui/format';
import { sellerPost, rupees } from '../../../../utils/sellerApi';
import PickupScheduler from './PickupScheduler';

const formatMoney = (value) => `₹${Number(value).toLocaleString('en-IN')}`;
const COMBO_TINT_COUNT = 5; // number of tint classes defined in the CSS (.comboTint0..4)

// label size options sent to /seller/create-label as `label_size`
const LABEL_SIZES = [
    { value: 'a4', label: 'A4 (4 per page)' },
    { value: '4x6', label: '4 x 6 in thermal' },
];
// documents /seller/create-label can generate (`document`)
const DOCUMENTS = [
    { value: 'shipping_label', label: 'Shipping label' },
    { value: 'packing_slip', label: 'Packing slip' },
    { value: 'fulfilment_sheet', label: 'Fulfilment sheet' },
];

// Label-count filter: 'all' or a number of labels already printed (0, 1, 2, …).
// Kept in the URL (?labels=1) so a refresh stays on the same filter.
const readLabelFilter = () => {
    if (typeof window === 'undefined') return 'all';
    const v = new URLSearchParams(window.location.search).get('labels');
    return v !== null && /^\d+$/.test(v) ? Number(v) : 'all';
};
const writeLabelFilter = (value) => {
    const url = new URL(window.location.href);
    if (value === 'all') url.searchParams.delete('labels');
    else url.searchParams.set('labels', String(value));
    window.history.replaceState(null, '', url.pathname + url.search);
};

const PickupOrders = ({
    pickup,
    session,
    auth,
    setShowSomeThing,
    addNotification,
    onOrderMoved, // parent-owned cache mutator: (orderId, fromTab, toTab)
}) => {
    const [checked, setChecked] = useState([]);
    const [proc, setProce] = useState(false);
    const [open, setOpen] = useState(false);
    const [backToConfirm, setBackToConfirm] = useState(false);
    const [labelFilter, setLabelFilterState] = useState(readLabelFilter);
    const setLabelFilter = (value) => {
        setLabelFilterState(value);
        writeLabelFilter(value);
    };
    const [labelSize, setLabelSize] = useState('a4');
    const [documentType, setDocumentType] = useState('shipping_label');
    // Labels created in this tab. The server deletes a PDF after its first download,
    // so the downloaded Blob is kept here to view / print / download again.
    const [recentLabels, setRecentLabels] = useState([]);
    const [viewing, setViewing] = useState(null);
    const [schedulerKey, setSchedulerKey] = useState(0);
    const scheduler = (
        <PickupScheduler auth={auth} session={session} addNotification={addNotification} refreshKey={`${schedulerKey}-${Array.isArray(pickup) ? pickup.length : 0}`} />
    );

    // orders visible under the current label-count filter
    const selectList = useMemo(() => {
        if (!Array.isArray(pickup)) return [];
        if (labelFilter === 'all') return pickup;
        return pickup.filter(e => (Number(e.label_created) || 0) === labelFilter);
    }, [pickup, labelFilter]);

    // filter options: All, then 0, 1, 2, … up to the highest label count seen (at least 3),
    // each with how many orders it holds
    const labelOptions = useMemo(() => {
        const list = Array.isArray(pickup) ? pickup : [];
        const counts = {};
        list.forEach(o => {
            const n = Number(o.label_created) || 0;
            counts[n] = (counts[n] || 0) + 1;
        });
        const max = Math.max(3, ...Object.keys(counts).map(Number));
        return [
            { value: 'all', label: `All (${list.length})` },
            ...Array.from({ length: max + 1 }, (_, n) => ({ value: n, label: `${n} label${n === 1 ? '' : 's'} (${counts[n] || 0})` })),
        ];
    }, [pickup]);

    // group orders that share a non-null `apide` — these were packed together
    // and must be picked up as a single unit, so they get one shared checkbox
    // and a shared light background tint. Groups of size 1 (the sibling row
    // isn't visible under this filter) are treated as ungrouped.
    const comboGroups = useMemo(() => {
        const map = {};
        selectList.forEach(o => {
            if (!o.apide) return;
            if (!map[o.apide]) map[o.apide] = [];
            map[o.apide].push(o.id);
        });
        Object.keys(map).forEach(key => {
            if (map[key].length < 2) delete map[key];
        });
        return map;
    }, [selectList]);

    // apide -> tint index, stable for the lifetime of this render
    const comboColorIndex = useMemo(() => {
        const map = {};
        Object.keys(comboGroups).forEach((key, idx) => {
            map[key] = idx % COMBO_TINT_COUNT;
        });
        return map;
    }, [comboGroups]);

    // order id -> every id in its group (including itself); [id] if ungrouped
    const orderGroupMap = useMemo(() => {
        const map = {};
        selectList.forEach(o => { map[o.id] = [o.id]; });
        Object.values(comboGroups).forEach(ids => {
            ids.forEach(id => { map[id] = ids; });
        });
        return map;
    }, [selectList, comboGroups]);

    // re-order so grouped rows sit next to each other (required for the
    // shared checkbox cell's rowSpan to make sense visually)
    const sortedList = useMemo(() => {
        const seen = new Set();
        const result = [];
        selectList.forEach(o => {
            if (seen.has(o.id)) return;
            result.push(o);
            seen.add(o.id);
            const groupIds = o.apide ? comboGroups[o.apide] : undefined;
            if (groupIds) {
                groupIds.forEach(id => {
                    if (id === o.id || seen.has(id)) return;
                    const match = selectList.find(x => x.id === id);
                    if (match) { result.push(match); seen.add(id); }
                });
            }
        });
        return result;
    }, [selectList, comboGroups]);

    // per-row metadata: is it grouped, is it the first row of its group
    // (only the first gets the rendered, rowSpan'd checkbox cell), group size, tint
    const rowMeta = useMemo(() => {
        const seenGroupStart = new Set();
        return sortedList.map(o => {
            const groupIds = o.apide ? comboGroups[o.apide] : undefined;
            if (!groupIds) return { isGrouped: false, isGroupStart: true, groupSize: 1, colorIndex: null };
            const isStart = !seenGroupStart.has(o.apide);
            if (isStart) seenGroupStart.add(o.apide);
            return {
                isGrouped: true,
                isGroupStart: isStart,
                groupSize: groupIds.length,
                colorIndex: comboColorIndex[o.apide]
            };
        });
    }, [sortedList, comboGroups, comboColorIndex]);

    // reset selection whenever the tab's underlying data changes (e.g. after
    // a refetch triggered by onOrderMoved) — stale ids in `checked` could
    // otherwise reference rows that no longer exist
    useEffect(() => {
        setChecked([]);
    }, [pickup]);

    const makeLabel = async () => {
        setProce(true);
        // Open the tab now, while still inside the click, so popup blockers allow it;
        // it is pointed at the PDF once the label is ready.
        let tab = null;
        try {
            tab = window.open('', '_blank');
            if (tab) {
                tab.document.title = 'Creating label…';
                tab.document.body.style.cssText = 'font-family:system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0;color:#555';
                tab.document.body.textContent = 'Creating label…';
            }
        } catch (e) {
            tab = null;
        }
        try {
            const res = await fetch(config.SERVER_URL + '/seller/create-label', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${auth}`
                },
                body: JSON.stringify({
                    session_id: session,
                    order_ids: checked,
                    label_size: labelSize, // 'a4' | '4x6'
                    document: documentType,
                }),
            });
            if (!res.ok) {
                throw new Error(`Error: ${res.statusText}`);
            };
            const result = await res.json();
            if (result.data.status) {
                // The server builds dl_url with a fixed protocol (https), which breaks on
                // http hosts (local dev), so fetch the file from the API we already talk to.
                const pdfUrl = result.data.fileName
                    ? `${config.SERVER_URL}/api/pdf/${encodeURIComponent(result.data.fileName)}.pdf`
                    : result.data.dl_url;
                const pdfResponse = await fetch(pdfUrl, { cache: 'no-store' });
                if (!pdfResponse.ok) throw new Error(`PDF download failed (${pdfResponse.status})`);
                const bytes = await pdfResponse.arrayBuffer();
                const head = new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength)));
                if (head !== '%PDF-') throw new Error('Server did not return a PDF');
                const blob = new Blob([bytes], { type: 'application/pdf' });
                const docLabel = DOCUMENTS.find((d) => d.value === documentType)?.label || 'Label';
                const printed = result.data.printed_order_ids || checked;
                const entry = {
                    id: result.data.fileName,
                    blob,
                    fileName: result.data.fileName,
                    title: `${docLabel} · ${printed.length} order${printed.length === 1 ? '' : 's'}`,
                    createdAt: new Date(),
                };
                setRecentLabels((list) => [entry, ...list].slice(0, 10));
                if (tab && !tab.closed) {
                    // kept alive (not revoked) so the tab can be reloaded; at most a few per session
                    tab.location.href = URL.createObjectURL(blob);
                    tab = null;
                } else {
                    // popup blocked — fall back to the in-page viewer
                    setViewing(entry);
                }
                if (Array.isArray(result.data.issues) && result.data.issues.length) {
                    addNotification({
                        h2: 'Some orders were skipped',
                        desc: `${result.data.issues.length} order(s) could not be printed — check the warnings.`,
                        tag: 'info',
                    });
                }

                // label_created counts on the affected orders have changed,
                // which shifts which rows show under the current filter —
                // force the pickup tab to refetch rather than mutating locally,
                // and switch to "All" so the just-printed orders stay in view
                setChecked([]);
                setLabelFilter('all');
                if (onOrderMoved) onOrderMoved(null, null, 'pickup');
            } else {
                const issues = Array.isArray(result.data.issues) ? result.data.issues : [];
                const first = issues[0];
                addNotification({
                    h2: 'Label not created',
                    desc: [
                        typeof result.data.message === 'string' ? result.data.message : 'No order could be printed.',
                        first ? `${first.order_ref || ''} ${(first.errors || []).join(', ')}`.trim() : '',
                    ].filter(Boolean).join(' — '),
                    tag: 'error',
                });
            }
        } catch (e) {
            console.log(e);
            addNotification({
                h2: 'Error',
                desc: 'Label Creation Faild, try again latter',
                tag: 'error',
            });
        } finally {
            // label not created — close the placeholder tab
            if (tab && !tab.closed) tab.close();
            setProce(false);
        }
    };

    // toggling a grouped row's checkbox toggles every id in its group at once —
    // a combo pack can't be half-selected
    const handleChangeOfCheckBox = (e, id, selectAll = false) => {
        const isChecked = e.target.checked;
        if (selectAll) {
            setChecked(isChecked ? selectList.map(a => a.id) : []);
            return;
        }
        const groupIds = orderGroupMap[id] || [id];
        setChecked((prev) => {
            if (isChecked) return Array.from(new Set([...prev, ...groupIds]));
            return prev.filter((item) => !groupIds.includes(item));
        });
    };

    const toggleMenu = (order_id) => {
        setOpen(prev => (prev === order_id ? false : order_id));
    };

    // Cancels the Delhivery booking before pickup. Every order in that parcel goes back
    // to "confirmed" and the charge returns to the wallet.
    const setToConfirm = async (id) => {
        setBackToConfirm(true);
        const r = await sellerPost('/seller/set-back-to-confirm', { session_id: session, order_id: id }, auth);
        setBackToConfirm(false);
        if (!r.ok) {
            addNotification({ h2: 'Not cancelled', desc: r.data.message, tag: 'error' });
            return;
        }
        const moved = Array.isArray(r.data.order_ids) && r.data.order_ids.length ? r.data.order_ids : [id];
        setOpen(false);
        setChecked(prev => prev.filter(item => !moved.includes(item)));
        addNotification({
            h2: 'Shipment cancelled',
            desc: `Order${moved.length === 1 ? '' : 's'} ${moved.map(x => `#${x}`).join(', ')} back to confirmed.`
                + (r.data.refunded != null ? ` ${rupees(r.data.refunded)} returned to your wallet (balance ${rupees(r.data.wallet_balance)}).` : ''),
            tag: 'done',
        });
        if (onOrderMoved) moved.forEach(x => onOrderMoved(x, 'pickup', 'confirmed'));
        setSchedulerKey(k => k + 1);
    };

    if (pickup === false) return <Wait />;

    if (!pickup.length) {
        return (
            <div className={styles.wrapper}>
                {scheduler}
                <div className={styles.emptyState}>
                    <FaBoxOpen className={styles.emptyIcon} />
                    <p className={styles.emptyTitle}>No orders waiting for pickup</p>
                    <p className={styles.emptyBody}>Book shipments from the Confirmed tab; they wait here for the courier.</p>
                </div>
            </div>
        );
    }

    const allChecked = checked.length > 0 && checked.length === selectList.length;

    return (
        <div className={styles.wrapper}>
            {scheduler}
            <div className={styles.toolbar}>
                <div className={styles.toolbarActions}>
                    <select className={styles.selectBox} defaultValue="">
                        <option disabled value=''>Select All Specific product</option>
                        <option>hi</option>
                        <option>hi</option>
                        <option>hi</option>
                        <option>hi</option>
                    </select>
                </div>

                <div className={styles.toolbarActions}>
                    <select
                        className={styles.selectBox}
                        value={String(labelFilter)}
                        onChange={(e) => {
                            const v = e.target.value;
                            setLabelFilter(v === 'all' ? 'all' : Number(v));
                            setChecked([]);
                        }}
                        aria-label="Filter by label count"
                    >
                        {labelOptions.map(opt => (
                            <option key={opt.value} value={String(opt.value)}>{opt.label}</option>
                        ))}
                    </select>

                    <select
                        className={styles.selectBox}
                        value={documentType}
                        onChange={(e) => setDocumentType(e.target.value)}
                        aria-label="Document"
                    >
                        {DOCUMENTS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>

                    <select
                        className={styles.selectBox}
                        disabled={documentType !== 'shipping_label'}
                        value={labelSize}
                        onChange={(e) => setLabelSize(e.target.value)}
                        aria-label="Label size"
                    >
                        {LABEL_SIZES.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>

                    <button
                        className={styles.primaryBtn}
                        onClick={makeLabel}
                        disabled={proc || checked.length === 0}
                    >
                        {proc
                            ? <span className={styles.btnSpinner}><ImSpinner2 className={styles.spin} /> Creating…</span>
                            : `Create label${checked.length ? ` (${checked.length})` : ''}`}
                    </button>
                </div>
            </div>

            {recentLabels.length > 0 && (
                <div className={styles.recentLabels}>
                    <span className={styles.recentTitle}>Labels from this session:</span>
                    {recentLabels.map((l) => (
                        <button key={l.id} className={styles.recentChip} onClick={() => setViewing(l)}>
                            {l.title} · {l.createdAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                        </button>
                    ))}
                </div>
            )}

            {viewing && (
                <LabelViewer
                    blob={viewing.blob}
                    fileName={viewing.fileName}
                    title={viewing.title}
                    onClose={() => setViewing(null)}
                    addNotification={addNotification}
                />
            )}

            {!selectList.length ? (
                <div className={styles.emptyState}>
                    <FaBoxOpen className={styles.emptyIcon} />
                    <p className={styles.emptyTitle}>No orders match this filter</p>
                    <p className={styles.emptyBody}>Try a different label count filter.</p>
                </div>
            ) : (
                <div className={styles.tableScroll}>
                    <table className={styles.table}>
                        <thead className={styles.tableHead}>
                            <tr>
                                <th className={styles.headCell}>
                                    <input
                                        type="checkbox"
                                        className={styles.checkbox}
                                        checked={allChecked}
                                        onChange={(e) => handleChangeOfCheckBox(e, null, true)}
                                        aria-label="Select all pickup orders"
                                    />
                                </th>
                                <th className={styles.headCell}>Order</th>
                                <th className={styles.headCell}>Customer</th>
                                <th className={styles.headCell}>Amount</th>
                                <th className={styles.headCell}>Payment</th>
                                <th className={styles.headCell}>Warehouse</th>
                                <th className={styles.headCell}>Tracking</th>
                                <th className={styles.headCell}>Delivery charge</th>
                                <th className={styles.headCell}>
                                    <span>Collected fee</span>
                                    <button
                                        type="button"
                                        className={styles.infoTrigger}
                                        onClick={() => addNotification({
                                            h2: 'Collected fee',
                                            desc: 'This is a system-collected charge that covers packing and delivery handling for this order. It is automatically calculated based on the order details and is included in the total amount charged to the customer.',
                                            tag: 'info',
                                        })}
                                        aria-label="What is the collected fee"
                                    >
                                        <FaInfoCircle />
                                    </button>
                                </th>
                                <th className={styles.headCell}>Labels</th>
                                <th className={styles.headCell}></th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedList.map((order, idx) => {
                                const meta = rowMeta[idx];
                                const tintClass = meta.isGrouped ? styles[`comboTint${meta.colorIndex}`] : '';
                                return (
                                    <tr key={order.id} className={`${styles.row} ${tintClass}`}>
                                        {meta.isGroupStart && (
                                            <td className={`${styles.cell} ${styles.checkboxCell}`} rowSpan={meta.groupSize}>
                                                <input
                                                    type="checkbox"
                                                    className={styles.checkbox}
                                                    checked={checked.includes(order.id)}
                                                    onChange={(e) => handleChangeOfCheckBox(e, order.id)}
                                                    aria-label={meta.isGrouped
                                                        ? `Select combo pack of ${meta.groupSize} orders starting at ${order.id}`
                                                        : `Select order ${order.id}`}
                                                />
                                            </td>
                                        )}

                                        <td className={styles.cell}>
                                            <div className={styles.productCell}>
                                                <img src={order.product.image} alt={order.product.title} className={styles.productImage} />
                                                <div>
                                                    <div className={styles.orderIdLabel}>#{order.id}</div>
                                                    <div className={styles.productName}>{order.product.title}</div>
                                                    <div className={styles.orderDate}>
                                                        {new Date(order.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                                    </div>
                                                    {meta.isGrouped && (
                                                        <span className={styles.comboBadge}>
                                                            <FaLink /> Packed together
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </td>

                                        <td className={styles.cell}>
                                            <div className={styles.stackedInfo}>
                                                <span className={styles.primaryLine}>{order.address.fullName}</span>
                                                <span className={styles.secondaryLine}>{customerPlace(order.address)}</span>
                                            </div>
                                            <button className={styles.linkBtn} onClick={() => setShowSomeThing({ type: 'customer', id: order.id })}>
                                                Details <MdArrowRight />
                                            </button>
                                        </td>

                                        <td className={styles.cell}>
                                            <div className={styles.stackedInfo}>
                                                <span className={styles.money}>{formatMoney(order.amount)}</span>
                                                <span className={styles.secondaryLine}>{order.items} item{order.items === 1 ? '' : 's'}</span>
                                            </div>
                                            <button className={styles.linkBtn} onClick={() => setShowSomeThing({ type: 'price', id: order.id })}>
                                                Details <MdArrowRight />
                                            </button>
                                        </td>

                                        <td className={styles.cell}>
                                            <span className={`${styles.pill} ${order.payment_type === 'prepaid'  ? styles.pillPrepaid : styles.pillCod}`}>
                                                {order.payment_type === 'prepaid'  ? 'Prepaid' : 'COD'}
                                            </span>
                                        </td>

                                        <td className={styles.cell}>
                                            {order.warehouseName
                                                ? <span className={styles.whPill}>{order.warehouseName}</span>
                                                : <span className={styles.naText}>Not found</span>}
                                        </td>

                                        <td className={styles.cell}>
                                            {order.tracking || order.tracking_id
                                                ? <span className={styles.whPill}>{order.tracking || order.tracking_id}</span>
                                                : <span className={styles.naText}>—</span>}
                                        </td>

                                        <td className={styles.cell}>
                                            {order.delivery_charge != null
                                                ? <span className={styles.money}>{formatMoney(order.delivery_charge)}</span>
                                                : <span className={styles.naText}>Not available</span>}
                                        </td>

                                        <td className={styles.cell}>
                                            {order.applied_additional_fee != null
                                                ? <span className={styles.money}>{formatMoney(order.applied_additional_fee)}</span>
                                                : <span className={styles.naText}>Not available</span>}
                                        </td>

                                        <td className={styles.cell}>
                                            <span className={styles.labelCount}>{order.label_created}</span>
                                        </td>

                                        <td className={styles.cell}>
                                            <div className={styles.actionsCell}>
                                                <button
                                                    className={styles.moreBtn}
                                                    onClick={() => toggleMenu(order.id)}
                                                    aria-label="More actions"
                                                >
                                                    <FaEllipsisV />
                                                </button>
                                                {open === order.id && (
                                                    <div className={styles.moreActionsMenu}>
                                                        <button
                                                            className={styles.moreActionsOption}
                                                            disabled={backToConfirm}
                                                            onClick={() => setToConfirm(order.id)}
                                                        >
                                                            {backToConfirm
                                                                ? <span className={styles.btnSpinner}><ImSpinner2 className={styles.spin} /> Please wait…</span>
                                                                : <>
                                                                    <MdOutlineSettingsBackupRestore className={styles.moreActionsIcon} />
                                                                    <span>Cancel shipment (refund to wallet)</span>
                                                                </>
                                                            }
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
};

export default PickupOrders;