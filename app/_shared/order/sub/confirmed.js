'use client';

import { useMemo, useState } from 'react';
import styles from './css/confirm.module.css';
import Wait from '../../../../components/wait';
import MoreActions from './actions';
import BookShipment from './BookShipment';
import { MdArrowRight } from 'react-icons/md';
import { FaEllipsisV, FaInfoCircle, FaBoxOpen, FaLink } from 'react-icons/fa';
import { customerPlace } from '../../ui/format';

const formatMoney = (value) => `₹${Number(value).toLocaleString('en-IN')}`;
const MAX_ORDERS_PER_BOOKING = 50;
const COMBO_TINT_COUNT = 5; // number of tint classes defined in the CSS (.comboTint0..4)

const ConfirmOrders = ({
    toggleMenu,
    confirmed,
    loading,
    openMenus,
    activeTab,
    setShowSomeThing,
    setShowResone,
    session,
    auth,
    warehouse,
    addNotification,
    onOrderMoved
}) => {
    const [checked, setChecked] = useState([]);
    const [booking, setBooking] = useState(null); // { orderIds, warehouseName, result? }
    const whList = Array.isArray(warehouse) ? warehouse : [];
    const [whName, setWhName] = useState('');
    // One warehouse → use it without asking.
    const selectedWareHouse = whList.find(w => w.name === whName) || (whList.length === 1 ? whList[0] : null);

    // group orders that share a non-null `apide` — these were packed together
    // and must be picked up as a single unit, so they get one shared checkbox
    // and a shared light background tint. Groups of size 1 (the sibling row
    // isn't on this tab) are treated as ungrouped.
    const comboGroups = useMemo(() => {
        if (!Array.isArray(confirmed)) return {};
        const map = {};
        confirmed.forEach(o => {
            if (!o.apide) return;
            if (!map[o.apide]) map[o.apide] = [];
            map[o.apide].push(o.id);
        });
        Object.keys(map).forEach(key => {
            if (map[key].length < 2) delete map[key];
        });
        return map;
    }, [confirmed]);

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
        if (!Array.isArray(confirmed)) return map;
        confirmed.forEach(o => { map[o.id] = [o.id]; });
        Object.values(comboGroups).forEach(ids => {
            ids.forEach(id => { map[id] = ids; });
        });
        return map;
    }, [confirmed, comboGroups]);

    // re-order so grouped rows sit next to each other (required for the
    // shared checkbox cell's rowSpan to make sense visually)
    const sortedConfirmed = useMemo(() => {
        if (!Array.isArray(confirmed)) return [];
        const seen = new Set();
        const result = [];
        confirmed.forEach(o => {
            if (seen.has(o.id)) return;
            result.push(o);
            seen.add(o.id);
            const groupIds = o.apide ? comboGroups[o.apide] : undefined;
            if (groupIds) {
                groupIds.forEach(id => {
                    if (id === o.id || seen.has(id)) return;
                    const match = confirmed.find(x => x.id === id);
                    if (match) { result.push(match); seen.add(id); }
                });
            }
        });
        return result;
    }, [confirmed, comboGroups]);

    // per-row metadata: is it grouped, is it the first row of its group
    // (only the first gets the rendered, rowSpan'd checkbox cell), group size, tint
    const rowMeta = useMemo(() => {
        const seenGroupStart = new Set();
        return sortedConfirmed.map(o => {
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
    }, [sortedConfirmed, comboGroups, comboColorIndex]);

    // Opens the quote → book dialog for the selected orders (1–50).
    const openBooking = () => {
        if (!selectedWareHouse) {
            addNotification({ h2: 'Choose a warehouse', desc: 'Pick the warehouse to ship from. Add one in Delivery & Warehouse if the list is empty.', tag: 'error' });
            return;
        }
        if (checked.length > MAX_ORDERS_PER_BOOKING) {
            addNotification({ h2: 'Too many orders', desc: `Book at most ${MAX_ORDERS_PER_BOOKING} orders at a time.`, tag: 'error' });
            return;
        }
        setBooking({ orderIds: [...checked], warehouseName: selectedWareHouse.name });
    };

    // Booked orders leave this tab when the dialog closes (so the "booked" summary stays visible).
    const closeBooking = () => {
        const result = booking?.result;
        if (result) {
            const moved = new Set();
            (result.shipments || []).forEach(s => (s.order_ids || []).forEach(id => moved.add(id)));
            if (!moved.size) booking.orderIds.forEach(id => moved.add(id));
            moved.forEach(id => onOrderMoved?.(id, 'confirmed', 'pickup'));
            setChecked(prev => prev.filter(id => !moved.has(id)));
        }
        setBooking(null);
    };

    // toggling a grouped row's checkbox toggles every id in its group at once —
    // a combo pack can't be half-selected
    const handleChangeOfCheckBox = (e, id, selectAll = false) => {
        const isChecked = e.target.checked;
        if (selectAll) {
            setChecked(isChecked ? confirmed.map(a => a.id) : []);
            return;
        }
        const groupIds = orderGroupMap[id] || [id];
        setChecked(prev => {
            if (isChecked) return Array.from(new Set([...prev, ...groupIds]));
            return prev.filter(item => !groupIds.includes(item));
        });
    };

    if (confirmed === false || loading) return <Wait />;

    if (!confirmed.length) {
        return (
            <div className={styles.emptyState}>
                <FaBoxOpen className={styles.emptyIcon} />
                <p className={styles.emptyTitle}>No confirmed orders yet</p>
                <p className={styles.emptyBody}>Orders move here once you confirm them from the Pending tab.</p>
            </div>
        );
    }

    const allChecked = checked.length === confirmed.length;

    return (
        <div className={styles.wrapper}>
            <div className={styles.toolbar}>
                <div className={styles.warehouseStatus}>
                    <span className={`${styles.statusDot} ${selectedWareHouse ? styles.statusDotOn : styles.statusDotOff}`} />
                    {selectedWareHouse
                        ? <span>Dispatching from <strong>{selectedWareHouse.name}</strong></span>
                        : <span className={styles.warehouseMissing}>No warehouse selected</span>}
                </div>

                <div className={styles.toolbarActions}>
                    <select
                        className={styles.selectBox}
                        value={selectedWareHouse?.name || ''}
                        onChange={(e) => setWhName(e.target.value)}
                    >
                        <option disabled value="">{whList.length ? 'Select warehouse' : 'No warehouse — add one in Delivery'}</option>
                        {whList.map((w) => (
                            <option key={w.name} value={w.name}>{w.name}</option>
                        ))}
                    </select>

                    <button
                        className={styles.primaryBtn}
                        onClick={openBooking}
                        disabled={checked.length === 0 || Boolean(booking)}
                    >
                        {`Quote & ship${checked.length ? ` (${checked.length})` : ''}`}
                    </button>
                </div>
            </div>

            {booking && (
                <BookShipment
                    auth={auth}
                    session={session}
                    orderIds={booking.orderIds}
                    warehouseName={booking.warehouseName}
                    addNotification={addNotification}
                    onBooked={(result) => setBooking(b => (b ? { ...b, result } : b))}
                    onClose={closeBooking}
                />
            )}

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
                                    aria-label="Select all confirmed orders"
                                />
                            </th>
                            <th className={styles.headCell}>Order</th>
                            <th className={styles.headCell}>Customer</th>
                            <th className={styles.headCell}>Amount</th>
                            <th className={styles.headCell}>Payment</th>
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
                            <th className={styles.headCell}></th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedConfirmed.map((order, idx) => {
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
                                        <span className={`${styles.pill} ${order.payment_type === 'prepaid' ? styles.pillPrepaid : styles.pillCod}`}>
                                            {order.payment_type === 'prepaid' ? 'Prepaid' : 'COD'}
                                        </span>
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
                                        <div className={styles.actionsCell}>
                                            <button
                                                className={styles.moreBtn}
                                                onClick={() => toggleMenu(order.id)}
                                                aria-label="More actions"
                                            >
                                                <FaEllipsisV />
                                            </button>
                                            {openMenus[order.id] && (activeTab === 'pending' || activeTab === 'confirmed') && (
                                                <MoreActions
                                                    activeTab={activeTab}
                                                    setShowSomeThing={setShowSomeThing}
                                                    order={order}
                                                    session={session}
                                                    auth={auth}
                                                    setShowResone={setShowResone}
                                                    toggleMenu={toggleMenu}
                                                />
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

export default ConfirmOrders;