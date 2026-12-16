'use client';

// Quote → book shipments for confirmed orders on AajTeq's Delhivery account.
// Orders that share an `apide` go as ONE parcel (one charge, split by value).
// Booking takes Delhivery's charge from the seller's wallet.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImSpinner2 } from 'react-icons/im';
import ship from '../../components/css/shipping.module.css';
import { sellerPost, rupees } from '../../../../utils/sellerApi';
import WalletRecharge from '../../components/WalletRecharge';

const ids = (list) => (Array.isArray(list) ? list.map((x) => `#${x}`).join(', ') : '');

export default function BookShipment({ auth, session, orderIds, warehouseName, addNotification, onClose, onBooked }) {
    const [quote, setQuote] = useState(null);
    const [quoting, setQuoting] = useState(true);
    const [booking, setBooking] = useState(false);
    const [error, setError] = useState('');
    const [shortfall, setShortfall] = useState(0);
    const [booked, setBooked] = useState(null);
    const [showRecharge, setShowRecharge] = useState(false);
    const bookingRef = useRef(false);

    const getQuote = useCallback(async () => {
        setQuoting(true);
        setError('');
        const r = await sellerPost('/seller/quote-shipping', { session_id: session, order_ids: orderIds, warehouseName }, auth);
        setQuoting(false);
        if (!r.ok) {
            setQuote(null);
            setError(r.data.message);
            return;
        }
        setQuote(r.data);
        setShortfall(r.data.can_book ? 0 : Number(r.data.shortfall) || 0);
    }, [auth, session, orderIds, warehouseName]);

    useEffect(() => { getQuote(); }, [getQuote]);

    const book = async () => {
        if (bookingRef.current) return; // double tap
        bookingRef.current = true;
        setBooking(true);
        setError('');
        const r = await sellerPost('/seller/create-pickup', { session_id: session, order_ids: orderIds, warehouseName }, auth);
        bookingRef.current = false;
        setBooking(false);

        if (r.ok) {
            setBooked(r.data);
            onBooked?.(r.data);
            addNotification?.({ h2: 'Shipments booked', desc: `${rupees(r.data.charged)} taken from your wallet. Print labels and schedule the courier pickup.`, tag: 'done' });
            return;
        }
        if (r.httpStatus === 402 || r.data.code === 'insufficient_balance') {
            setShortfall(Number(r.data.shortfall) || 0);
            setQuote((q) => (q ? { ...q, wallet_balance: r.data.balance ?? q.wallet_balance, can_book: false, shortfall: r.data.shortfall } : q));
        }
        // 502: Delhivery refused — the charge is already back in the wallet; the message says why.
        setError(r.data.message);
    };

    const busy = quoting || booking;
    const canBook = quote && quote.can_book && !shortfall;

    return (
        <div className={ship.overlay} onClick={() => !booking && onClose?.()}>
            <div className={`${ship.modal} ${ship.modalWide}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="bs-title">
                <div className={ship.modalHead}>
                    <h3 id="bs-title">{booked ? 'Shipments booked' : `Ship ${orderIds.length} order${orderIds.length === 1 ? '' : 's'}`}</h3>
                    <button type="button" className={ship.closeX} onClick={onClose} disabled={booking} aria-label="Close">×</button>
                </div>

                {booked ? (
                    <>
                        <p className={ship.okBox}>
                            {rupees(booked.charged)} was taken from your wallet. New balance: <strong>{rupees(booked.wallet_balance)}</strong>.
                        </p>
                        <ul className={ship.parcelList}>
                            {(booked.shipments || []).map((s) => (
                                <li key={s.waybill}>
                                    <div>
                                        <div>Waybill <span className={ship.tracking}>{s.waybill}</span></div>
                                        <div className={ship.muted}>Orders {ids(s.order_ids)}</div>
                                    </div>
                                    <span className={ship.money}>{rupees(s.charge)}</span>
                                </li>
                            ))}
                        </ul>
                        <p className={ship.infoBox}>
                            Next: open the <strong>Pickup</strong> tab to print labels and schedule the courier pickup (date and time).
                        </p>
                        <div className={ship.actions}>
                            <button type="button" className={ship.btnPrimary} onClick={onClose}>Done</button>
                        </div>
                    </>
                ) : (
                    <>
                        <p className={ship.muted} style={{ marginTop: 0 }}>From warehouse <strong>{warehouseName}</strong>. Charges are Delhivery&apos;s quote, taken from your wallet.</p>

                        {quoting && <p className={ship.infoBox}><ImSpinner2 className={ship.spin} /> Getting Delhivery&apos;s rate…</p>}

                        {quote && (
                            <>
                                <ul className={ship.parcelList}>
                                    {(quote.parcels || []).map((p, i) => (
                                        <li key={i}>
                                            <div>
                                                <div>Parcel {i + 1}{p.order_ids?.length > 1 ? ' (packed together)' : ''}</div>
                                                <div className={ship.muted}>Orders {ids(p.order_ids)} · {p.weight} kg</div>
                                            </div>
                                            <span className={ship.money}>{rupees(p.charge)}</span>
                                        </li>
                                    ))}
                                </ul>
                                <div className={ship.summary}>
                                    <div className={ship.summaryTotal}><span>Total delivery charge</span><span>{rupees(quote.total_charge)}</span></div>
                                    <div><span>Wallet balance</span><span>{rupees(quote.wallet_balance)}</span></div>
                                </div>
                            </>
                        )}

                        {shortfall > 0 && (
                            <p className={ship.warnBox}>
                                Your wallet is short by <strong>{rupees(shortfall)}</strong>. Add money, then book.
                            </p>
                        )}
                        {error && <p className={ship.errBox}>{error}</p>}

                        <div className={ship.actions}>
                            <button type="button" className={ship.btnGhost} onClick={onClose} disabled={booking}>Cancel</button>
                            {!quote && !quoting && (
                                <button type="button" className={ship.btnGhost} onClick={getQuote}>Try again</button>
                            )}
                            {shortfall > 0 && (
                                <button type="button" className={ship.btnGhost} onClick={() => setShowRecharge(true)} disabled={busy}>Add money</button>
                            )}
                            <button type="button" className={ship.btnPrimary} onClick={book} disabled={!canBook || busy}>
                                {booking
                                    ? <><ImSpinner2 className={ship.spin} /> Booking…</>
                                    : quote ? `Pay ${rupees(quote.total_charge)} & book` : 'Book'}
                            </button>
                        </div>
                    </>
                )}
            </div>

            {showRecharge && (
                <div onClick={(e) => e.stopPropagation()}>
                    <WalletRecharge
                        auth={auth}
                        session={session}
                        addNotification={addNotification}
                        suggestedAmount={shortfall}
                        onClose={() => setShowRecharge(false)}
                        onCredited={(_, opts) => {
                            if (opts?.silent) return; // not confirmed yet
                            setShowRecharge(false);
                            getQuote();
                        }}
                    />
                </div>
            )}
        </div>
    );
}
