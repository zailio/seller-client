'use client';

// "Add money" to the seller's shipping wallet (Razorpay Checkout).
// The wallet is credited only after the server confirms the payment with Razorpay
// (webhook or /seller/wallet/recharge-status), never from the Checkout callback alone.
import { useEffect, useRef, useState } from 'react';
import { ImSpinner2 } from 'react-icons/im';
import styles from './css/shipping.module.css';
import { sellerPost, rupees } from '../../../utils/sellerApi';

const RAZORPAY_SRC = 'https://checkout.razorpay.com/v1/checkout.js';
const PENDING_KEY = 'swr_pending_order';
const POLL_EVERY_MS = 3000;
const POLL_FOR_MS = 60000;

export const DEFAULT_RULES = { min_recharge: 200, max_recharge: 50000, currency: 'INR' };

let razorpayLoading = null;
function loadRazorpay() {
    if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
    if (window.Razorpay) return Promise.resolve(window.Razorpay);
    if (!razorpayLoading) {
        razorpayLoading = new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = RAZORPAY_SRC;
            s.async = true;
            s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Razorpay did not load')));
            s.onerror = () => { razorpayLoading = null; reject(new Error('Could not load Razorpay. Check your connection.')); };
            document.body.appendChild(s);
        });
    }
    return razorpayLoading;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Remembered so an unfinished recharge is checked again when the seller comes back.
export const getPendingRecharge = () => {
    try { return sessionStorage.getItem(PENDING_KEY) || null; } catch (_) { return null; }
};
const setPendingRecharge = (id) => {
    try { id ? sessionStorage.setItem(PENDING_KEY, id) : sessionStorage.removeItem(PENDING_KEY); } catch (_) { /* ignore */ }
};

// Asks the server (which asks Razorpay) until the recharge is no longer "created".
// Resolves the last { recharge, balance } seen, or null when the call failed.
export async function pollRechargeStatus({ auth, session, orderId, isCancelled = () => false }) {
    const started = Date.now();
    let last = null;
    while (!isCancelled()) {
        const r = await sellerPost('/seller/wallet/recharge-status', { session_id: session, razorpay_order_id: orderId }, auth);
        if (r.ok) {
            last = r.data;
            const st = r.data?.recharge?.status;
            if (st && st !== 'created') {
                setPendingRecharge(null);
                return last;
            }
        }
        if (Date.now() - started >= POLL_FOR_MS) break;
        await sleep(POLL_EVERY_MS);
    }
    return last;
}

export default function WalletRecharge({
    auth,
    session,
    addNotification,
    rules = DEFAULT_RULES,
    suggestedAmount = 0, // e.g. the shortfall when a booking needs more money
    onClose,
    onCredited,          // (balance) => void, after the server confirms the payment
}) {
    const min = Number(rules?.min_recharge) || DEFAULT_RULES.min_recharge;
    const max = Number(rules?.max_recharge) || DEFAULT_RULES.max_recharge;
    const initial = Math.min(max, Math.max(min, Math.ceil(Number(suggestedAmount) || 0)));

    const [amount, setAmount] = useState(String(initial));
    const [phase, setPhase] = useState('form'); // form | opening | checkout | checking | done
    const [message, setMessage] = useState('');
    const cancelled = useRef(false);

    useEffect(() => {
        cancelled.current = false;
        return () => { cancelled.current = true; };
    }, []);

    const busy = phase !== 'form' && phase !== 'done';

    const close = () => {
        if (phase === 'opening' || phase === 'checkout') return;
        onClose?.();
    };

    const finish = async (orderId) => {
        if (cancelled.current) return;
        setPhase('checking');
        setMessage('Confirming the payment with Razorpay…');
        const res = await pollRechargeStatus({ auth, session, orderId, isCancelled: () => cancelled.current });
        if (cancelled.current) return;
        const status = res?.recharge?.status;
        if (status === 'paid') {
            setPhase('done');
            setMessage(`${rupees(res.recharge.amount)} added. Wallet balance: ${rupees(res.balance)}.`);
            addNotification?.({ h2: 'Money added', desc: `${rupees(res.recharge.amount)} added to your wallet.`, tag: 'done' });
            onCredited?.(res.balance);
        } else if (status === 'failed' || status === 'expired') {
            setPhase('form');
            setMessage(status === 'failed' ? 'The payment failed. No money was taken from the wallet. You can try again.' : 'This payment expired. Please start again.');
        } else {
            // Still "created": the seller closed Checkout or Razorpay has not confirmed yet.
            setPhase('form');
            setMessage('Payment not confirmed yet. If money was taken, it will be added automatically once Razorpay confirms it.');
            if (typeof res?.balance === 'number') onCredited?.(res.balance, { silent: true });
        }
    };

    const start = async (e) => {
        e.preventDefault();
        const value = Number(amount);
        if (!Number.isInteger(value) || value < min || value > max) {
            setMessage(`Enter a whole amount between ${rupees(min)} and ${rupees(max)}.`);
            return;
        }
        setPhase('opening');
        setMessage('');

        const r = await sellerPost('/seller/wallet/recharge', { session_id: session, amount: value }, auth);
        if (cancelled.current) return;
        if (!r.ok) {
            setPhase('form');
            setMessage(r.data.message);
            return;
        }
        const d = r.data;

        let Razorpay;
        try {
            Razorpay = await loadRazorpay();
        } catch (err) {
            setPhase('form');
            setMessage(err.message);
            return;
        }
        if (cancelled.current) return;

        setPendingRecharge(d.order_id);
        setPhase('checkout');
        let settled = false;
        const once = () => {
            if (settled) return;
            settled = true;
            finish(d.order_id);
        };
        const rzp = new Razorpay({
            key: d.key_id,
            order_id: d.order_id,
            amount: d.amount, // paise, as given by the server
            currency: d.currency || 'INR',
            name: 'AajTeq',
            description: 'Seller wallet',
            handler: once,
            modal: { ondismiss: once },
            theme: { color: '#2563eb' },
        });
        rzp.on('payment.failed', once);
        rzp.open();
    };

    return (
        <div className={styles.overlay} onClick={close}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="wr-title">
                <div className={styles.modalHead}>
                    <h3 id="wr-title">Add money to wallet</h3>
                    <button type="button" className={styles.closeX} onClick={close} disabled={phase === 'opening' || phase === 'checkout'} aria-label="Close">×</button>
                </div>

                {phase === 'done' ? (
                    <>
                        <p className={styles.okBox}>{message}</p>
                        <div className={styles.actions}>
                            <button type="button" className={styles.btnPrimary} onClick={onClose}>Done</button>
                        </div>
                    </>
                ) : (
                    <form onSubmit={start}>
                        {suggestedAmount > 0 && (
                            <p className={styles.infoBox}>
                                You need at least {rupees(suggestedAmount)} more to ship these orders
                                {Math.ceil(suggestedAmount) < min ? ` (the minimum top-up is ${rupees(min)})` : ''}.
                            </p>
                        )}
                        <label className={styles.field}>
                            <span>Amount (₹)</span>
                            <input
                                type="number"
                                inputMode="numeric"
                                min={min}
                                max={max}
                                step="1"
                                value={amount}
                                disabled={busy}
                                onChange={(e) => setAmount(e.target.value)}
                                required
                            />
                            <small>Between {rupees(min)} and {rupees(max)}.</small>
                        </label>
                        <div className={styles.quickRow}>
                            {[500, 1000, 2000, 5000].filter((v) => v >= min && v <= max).map((v) => (
                                <button type="button" key={v} className={styles.chip} disabled={busy} onClick={() => setAmount(String(v))}>
                                    {rupees(v)}
                                </button>
                            ))}
                        </div>
                        {message && <p className={phase === 'checking' ? styles.infoBox : styles.warnBox}>{message}</p>}
                        <div className={styles.actions}>
                            <button type="button" className={styles.btnGhost} onClick={close} disabled={phase === 'opening' || phase === 'checkout'}>Cancel</button>
                            <button type="submit" className={styles.btnPrimary} disabled={busy}>
                                {busy
                                    ? <><ImSpinner2 className={styles.spin} /> {phase === 'checking' ? 'Checking…' : 'Opening Razorpay…'}</>
                                    : 'Pay with Razorpay'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
