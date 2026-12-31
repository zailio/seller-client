'use client';

// Orders → RTO: shipments the courier is returning to the seller (status 'rto',
// visible_status 'Return To Origin'). Rows from POST /seller/list-order { method: 'rto' }
// (docs/ORDER_RTO_SERVER_PROMPT.txt). Shows where the parcel is, the courier's reason,
// the RTO charge, and the order's packing / RTO videos from VMS.
import styles from './css/cancelled.module.css';
import rto from './css/rto.module.css';
import { FaBoxOpen, FaPlayCircle, FaVideo, FaMapMarkerAlt } from 'react-icons/fa';

const formatMoney = (value) => `₹${Number(value).toLocaleString('en-IN')}`;

const timeAgo = (input) => {
    if (!input) return '';
    const then = new Date(input).getTime();
    if (Number.isNaN(then)) return '';
    const diff = Date.now() - then;
    if (diff < 60 * 1000) return 'Just now';
    const steps = [[365 * 864e5, 'year'], [30 * 864e5, 'month'], [864e5, 'day'], [36e5, 'hour'], [6e4, 'minute']];
    for (const [ms, word] of steps) {
        if (diff >= ms) {
            const v = Math.floor(diff / ms);
            return `${v} ${word}${v === 1 ? '' : 's'} ago`;
        }
    }
    return 'Just now';
};

const exact = (d) => (d && !Number.isNaN(Date.parse(d))
    ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '');

/** Where the returned parcel is: [label, class]. */
const STAGE = {
    rto_in_transit: ['Returning to you', rto.stageTransit],
    rto_delivered: ['Returned to you', rto.stageBack],
};
const stageOf = (o) => STAGE[o.rto_status] || STAGE.rto_in_transit;

const https = (u) => (typeof u === 'string' && u.startsWith('https://') ? u : null);

const RtoOrders = ({ data, onRecordRto }) => {
    const list = Array.isArray(data) ? data : [];

    if (!list.length) {
        return (
            <div className={styles.emptyState}>
                <FaBoxOpen className={styles.emptyIcon} />
                <p className={styles.emptyTitle}>No RTO orders</p>
                <p className={styles.emptyBody}>Orders the courier returns to you (Return To Origin) show up here.</p>
            </div>
        );
    }

    return (
        <div className={styles.wrapper}>
            <div className={rto.note}>
                When a returned parcel reaches you, open it on camera: VMS → scan the label → <strong>Record RTO order</strong>. The video is your proof for courier claims.
            </div>
            <div className={styles.tableScroll}>
                <table className={styles.table}>
                    <thead className={styles.tableHead}>
                        <tr>
                            <th className={styles.headCell}>Product</th>
                            <th className={styles.headCell}>AWB / Customer</th>
                            <th className={styles.headCell}>Price / Payment</th>
                            <th className={styles.headCell}>Ordered</th>
                            <th className={styles.headCell}>RTO</th>
                            <th className={styles.headCell}>Videos</th>
                        </tr>
                    </thead>
                    <tbody>
                        {list.map((o) => {
                            const [stage, stageClass] = stageOf(o);
                            const packingUrl = https(o.vms_url);
                            const rtoUrl = https(o.rto_url);
                            const place = [o.customer?.district, o.customer?.state].filter(Boolean).join(', ');
                            const prepaid = o.payment_type === 'prepaid';
                            return (
                                <tr key={o.id} className={styles.row}>
                                    <td className={styles.cell}>
                                        <div className={styles.productCell}>
                                            {o.product?.image && <img src={o.product.image} alt={o.product.title || ''} className={styles.productImage} />}
                                            <div>
                                                <div className={styles.orderIdLabel}>#{o.id}</div>
                                                <div className={styles.productName}>{o.product?.title}</div>
                                                {o.items > 1 && <div className={styles.naText}>Qty {o.items}</div>}
                                            </div>
                                        </div>
                                    </td>

                                    <td className={styles.cell}>
                                        <div className={rto.stack}>
                                            {o.tracking_id ? <span className={rto.mono}>{o.tracking_id}</span> : <span className={styles.naText}>No AWB</span>}
                                            {o.customer?.name && <span>{o.customer.name}</span>}
                                            {place && <span className={styles.naText}><FaMapMarkerAlt /> {place}</span>}
                                        </div>
                                    </td>

                                    <td className={styles.cell}>
                                        <div className={styles.priceCell}>
                                            {o.amount != null && (
                                                <span className={styles.priceRow}>
                                                    <span className={styles.priceLabel}>Order</span>
                                                    <span className={styles.money}>{formatMoney(o.amount)}</span>
                                                </span>
                                            )}
                                            {o.rto_charge != null && (
                                                <span className={styles.priceRow}>
                                                    <span className={styles.priceLabel}>RTO charge</span>
                                                    <span className={styles.money}>−{formatMoney(o.rto_charge)}</span>
                                                </span>
                                            )}
                                            <span className={`${styles.pill} ${prepaid ? styles.pillPrepaid : styles.pillCod}`}>{prepaid ? 'Prepaid' : 'COD'}</span>
                                        </div>
                                    </td>

                                    <td className={styles.cell}>
                                        <span className={styles.timeAgoText} title={exact(o.orderedAt)}>{timeAgo(o.orderedAt)}</span>
                                    </td>

                                    <td className={styles.cell}>
                                        <div className={rto.stack}>
                                            <span className={`${rto.stage} ${stageClass}`}>{stage}</span>
                                            {o.rto_status === 'rto_delivered' && o.returned_at
                                                ? <span className={styles.timeAgoText} title={exact(o.returned_at)}>Back {timeAgo(o.returned_at)}</span>
                                                : o.rto_at && <span className={styles.timeAgoText} title={exact(o.rto_at)}>Since {timeAgo(o.rto_at)}</span>}
                                            {o.current_location && o.rto_status !== 'rto_delivered' && <span className={styles.naText}>At {o.current_location}</span>}
                                            {o.reason && <span className={rto.reason} title={o.reason}>{o.reason}</span>}
                                        </div>
                                    </td>

                                    <td className={styles.cell}>
                                        <div className={rto.stack}>
                                            {packingUrl
                                                ? <a className={styles.linkBtn} href={packingUrl} target="_blank" rel="noreferrer"><FaPlayCircle /> Packing video</a>
                                                : <span className={styles.naText}>No packing video</span>}
                                            {rtoUrl
                                                ? <a className={styles.linkBtn} href={rtoUrl} target="_blank" rel="noreferrer"><FaPlayCircle /> RTO video</a>
                                                : onRecordRto && (
                                                    <button type="button" className={rto.recordBtn} onClick={onRecordRto}>
                                                        <FaVideo /> Record RTO video
                                                    </button>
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

export default RtoOrders;
