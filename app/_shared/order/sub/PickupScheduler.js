'use client';

// Schedule the Delhivery courier pickup for booked parcels (date + time, IST).
// Nothing is done on Delhivery's site; the server counts the parcels per warehouse.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImSpinner2 } from 'react-icons/im';
import { FaTruck, FaSyncAlt } from 'react-icons/fa';
import ship from '../../components/css/shipping.module.css';
import { sellerPost } from '../../../../utils/sellerApi';

const IST_OFFSET_MIN = 330;
const SLOT_MINUTES = 30;
const DEFAULT_RULES = { hours: { from: 9, to: 19 }, max_days_ahead: 7, min_lead_minutes: 60 };

const pad = (n) => String(n).padStart(2, '0');

// "now" expressed on an IST wall clock (read it with getUTC*).
const istNow = () => new Date(Date.now() + IST_OFFSET_MIN * 60000);

// Every allowed pickup slot from the server rules, grouped by IST date.
function buildSlots(rules) {
    const r = { ...DEFAULT_RULES, ...(rules || {}), hours: { ...DEFAULT_RULES.hours, ...(rules?.hours || {}) } };
    const earliest = Date.now() + (Number(r.min_lead_minutes) || 0) * 60000;
    const today = istNow();
    const days = [];
    for (let d = 0; d <= (Number(r.max_days_ahead) || 0); d++) {
        const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + d));
        const date = `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
        const times = [];
        for (let m = r.hours.from * 60; m <= r.hours.to * 60; m += SLOT_MINUTES) {
            // the instant this IST wall-clock time happens
            const at = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 0, m) - IST_OFFSET_MIN * 60000;
            if (at < earliest) continue;
            const h = Math.floor(m / 60), mi = m % 60;
            times.push({ value: `${pad(h)}:${pad(mi)}`, label: `${h % 12 || 12}:${pad(mi)} ${h >= 12 ? 'PM' : 'AM'}` });
        }
        if (!times.length) continue;
        const label = d === 0 ? 'Today' : d === 1 ? 'Tomorrow'
            : day.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
        days.push({ date, label: `${label} (${day.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' })})`, times });
    }
    return days;
}

const fmtSlot = (date, time) => {
    if (!date) return '';
    const [y, m, d] = String(date).split('-').map(Number);
    const [h = 0, mi = 0] = String(time || '').split(':').map(Number);
    const day = new Date(Date.UTC(y, m - 1, d));
    return `${day.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}, ${h % 12 || 12}:${pad(mi)} ${h >= 12 ? 'PM' : 'AM'}`;
};

export default function PickupScheduler({ auth, session, addNotification, refreshKey }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [form, setForm] = useState(null); // { warehouse, date, time }
    const [submitting, setSubmitting] = useState(false);
    const [formError, setFormError] = useState('');
    const submittingRef = useRef(false);

    const load = useCallback(async () => {
        setLoading(true);
        const r = await sellerPost('/seller/pickup-requests', { session_id: session }, auth);
        setLoading(false);
        if (!r.ok) { setLoadError(r.data.message); return; }
        setLoadError('');
        setData(r.data);
    }, [auth, session]);

    useEffect(() => { load(); }, [load, refreshKey]);

    const slots = useMemo(() => buildSlots(data?.rules), [data?.rules, form]); // `form`: recompute when the picker opens

    const openForm = (warehouse) => {
        const first = slots[0];
        setFormError('');
        setForm({ warehouse, date: first?.date || '', time: first?.times[0]?.value || '' });
    };

    const pickDate = (date) => {
        const day = slots.find((s) => s.date === date);
        setForm((f) => ({ ...f, date, time: day?.times.some((t) => t.value === f.time) ? f.time : day?.times[0]?.value || '' }));
    };

    const submit = async (e) => {
        e.preventDefault();
        if (submittingRef.current || !form?.date || !form?.time) return;
        submittingRef.current = true;
        setSubmitting(true);
        setFormError('');
        const r = await sellerPost('/seller/schedule-pickup', {
            session_id: session, warehouseName: form.warehouse, pickup_date: form.date, pickup_time: form.time,
        }, auth);
        submittingRef.current = false;
        setSubmitting(false);
        if (r.ok) {
            const req = r.data.request || {};
            addNotification?.({
                h2: 'Pickup scheduled',
                desc: `Courier pickup at ${form.warehouse} on ${fmtSlot(form.date, form.time)}${req.pickup_id ? ` (ID ${req.pickup_id})` : ''}.`,
                tag: 'done',
            });
            setForm(null);
        } else {
            setFormError(r.data.message);
            if (r.data.rules) setData((d) => ({ ...(d || {}), rules: r.data.rules }));
        }
        load(); // failed attempts are saved too and show in the list
    };

    const waiting = Array.isArray(data?.waiting) ? data.waiting : [];
    const requests = Array.isArray(data?.requests) ? data.requests : [];
    const formDay = form ? slots.find((s) => s.date === form.date) : null;

    return (
        <section className={ship.panel} aria-labelledby="pickup-sched-title">
            <div className={ship.panelHead}>
                <h3 id="pickup-sched-title"><FaTruck /> Courier pickup</h3>
                <button type="button" className={ship.btnGhost} onClick={load} disabled={loading}>
                    {loading ? <ImSpinner2 className={ship.spin} /> : <FaSyncAlt />} Refresh
                </button>
            </div>

            {loadError && <p className={ship.errBox}>{loadError}</p>}

            {!loading && !loadError && !waiting.length && (
                <p className={ship.muted} style={{ margin: '0 0 8px' }}>No booked parcels are waiting for a courier pickup.</p>
            )}

            {waiting.map((w) => (
                <div key={w.warehouse}>
                    <div className={ship.waitRow}>
                        <span>
                            <strong>{w.package_count} parcel{w.package_count === 1 ? '' : 's'}</strong> ready at <strong>{w.warehouse}</strong>
                            {Array.isArray(w.order_ids) && w.order_ids.length > 0 && (
                                <span className={ship.muted}> · orders {w.order_ids.map((id) => `#${id}`).join(', ')}</span>
                            )}
                        </span>
                        {form?.warehouse !== w.warehouse && (
                            <button type="button" className={ship.btnSmall} onClick={() => openForm(w.warehouse)}>Schedule pickup</button>
                        )}
                    </div>

                    {form?.warehouse === w.warehouse && (
                        <form onSubmit={submit} className={ship.waitRow} style={{ display: 'block' }}>
                            {!slots.length ? (
                                <p className={ship.warnBox}>No pickup slot is open right now. Try again later.</p>
                            ) : (
                                <div className={ship.fieldRow}>
                                    <label className={ship.field}>
                                        <span>Date</span>
                                        <select value={form.date} onChange={(e) => pickDate(e.target.value)} disabled={submitting}>
                                            {slots.map((s) => <option key={s.date} value={s.date}>{s.label}</option>)}
                                        </select>
                                    </label>
                                    <label className={ship.field}>
                                        <span>Time (IST)</span>
                                        <select value={form.time} onChange={(e) => setForm((f) => ({ ...f, time: e.target.value }))} disabled={submitting}>
                                            {(formDay?.times || []).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                                        </select>
                                    </label>
                                </div>
                            )}
                            {data?.rules && (
                                <p className={ship.muted} style={{ margin: '0 0 8px' }}>
                                    Between {pad(data.rules.hours?.from ?? 9)}:00 and {pad(data.rules.hours?.to ?? 19)}:00 IST,
                                    at least {data.rules.min_lead_minutes ?? 60} minutes from now, up to {data.rules.max_days_ahead ?? 7} days ahead.
                                </p>
                            )}
                            {formError && <p className={ship.errBox}>{formError}</p>}
                            <div className={ship.actions} style={{ marginTop: 4 }}>
                                <button type="button" className={ship.btnGhost} onClick={() => setForm(null)} disabled={submitting}>Cancel</button>
                                <button type="submit" className={ship.btnPrimary} disabled={submitting || !form.date || !form.time}>
                                    {submitting ? <><ImSpinner2 className={ship.spin} /> Scheduling…</> : 'Confirm pickup'}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            ))}

            {requests.length > 0 && (
                <div className={ship.tableScroll} style={{ marginTop: 8 }}>
                    <table className={ship.requestTable}>
                        <thead>
                            <tr><th>Warehouse</th><th>Pickup slot (IST)</th><th>Parcels</th><th>Status</th><th>Pickup ID / note</th></tr>
                        </thead>
                        <tbody>
                            {requests.map((q) => (
                                <tr key={q.id}>
                                    <td>{q.warehouse}</td>
                                    <td>{fmtSlot(q.pickup_date, q.pickup_time)}</td>
                                    <td>{q.package_count}</td>
                                    <td><span className={`${ship.status} ${ship['status_' + q.status] || ''}`}>{q.status}</span></td>
                                    <td>
                                        {q.pickup_id && <span className={ship.tracking}>{q.pickup_id}</span>}
                                        {q.message && <div className={ship.muted}>{q.message}</div>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}
