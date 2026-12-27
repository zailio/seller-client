'use client';

import { useEffect, useMemo, useState } from 'react';
import {
    FiShoppingCart, FiMail, FiMapPin, FiCalendar, FiClock, FiUser,
    FiCheck, FiInbox, FiFilter, FiX, FiTrendingUp, FiCheckSquare, FiAlertCircle, FiRepeat
} from 'react-icons/fi';
import { FaWhatsapp } from 'react-icons/fa';
import styles from './page.module.css';
import Wait from '../../../components/wait';

import config from '../../../utils/config';
import { formatReadableDate12, timeAgo } from '../../../utils/fn';
import { Spinner } from '../ui/parts';

const PRICE_RANGES = [
    { value: 'all', label: 'All prices', test: () => true },
    { value: 'low', label: 'Under ₹1,000', test: (v) => v < 1000 },
    { value: 'mid', label: '₹1,000 - ₹5,000', test: (v) => v >= 1000 && v <= 5000 },
    { value: 'high', label: 'Above ₹5,000', test: (v) => v > 5000 },
];

// WhatsApp reminders stay hidden until chat_aajteq handles cart.abandoned.
// Turn on with NEXT_PUBLIC_ABANDONED_WHATSAPP=1.
const WHATSAPP_ON = config.abandoned_whatsapp;

const CONTACT_FILTERS = [
    { value: 'all', label: 'All carts', test: () => true },
    { value: 'none', label: 'Not contacted', test: (c) => !c.mail_sent && c.whatsapp !== 'sent' },
    { value: 'mail', label: 'Mail sent', test: (c) => !!c.mail_sent },
    ...(WHATSAPP_ON ? [{ value: 'whatsapp', label: 'WhatsApp sent', test: (c) => c.whatsapp === 'sent' }] : []),
];

const WHATSAPP_LABEL = {
    sent: 'WhatsApp sent',
    failed: 'Failed, try again',
    opted_out: 'Customer stopped messages',
};

// Why a WhatsApp reminder was not sent, keyed by the server's result.
const WHATSAPP_SKIPPED = {
    already_sent: (n) => `${n} already got this WhatsApp reminder`,
    opted_out: (n) => `${n} stopped WhatsApp messages`,
    no_phone: (n) => `${n} had no valid number`,
    messaged_today: (n) => `${n} already got a WhatsApp reminder in the last 24 hours`,
};

const WHATSAPP_BATCH = 50; // the server takes 1 to 50 ids per call

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const inr = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
});


const daysSince = (d) => Math.floor((Date.now() - new Date(d).getTime()) / 86400000);


const ageTone = (d) => {
    const diff = daysSince(d);
    if (diff >= 7) return 'old';
    if (diff >= 3) return 'mid';
    return 'new';
};

const AbandonedCart = ({
    auth,
    session,
    addNotification,
    carts,
    setCarts
}) => {

    const [isLoading, setIsLoading] = useState(true);

    const [selected, setSelected] = useState(new Set());
    const [priceFilter, setPriceFilter] = useState('all');
    const [stateFilter, setStateFilter] = useState('all');
    const [contactFilter, setContactFilter] = useState('all');

    // keys are `${channel}:${cartId}`, channel = mail | whatsapp
    const [sending, setSending] = useState(new Set());

    const callApi = async (endpoint, payload = {}, method = 'POST') => {
        const isGet = method === 'GET' || method === 'HEAD';
        const data = { session_id: session, ...payload };

        // GET/HEAD can't carry a body, so the data goes in the query string instead.
        const url = isGet
            ? `${config.SERVER_URL}/seller/abandoned-cart/${endpoint}?${new URLSearchParams(data)}`
            : `${config.SERVER_URL}/seller/abandoned-cart/${endpoint}`;

        const res = await fetch(url, {
            method,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${auth}`
            },
            ...(isGet ? {} : { body: JSON.stringify(data) })
        });

        const json = await res.json();
        if (!json.status || json.data?.status === false) {
            throw new Error(json.data?.message || 'Request failed');
        }
        return json.data;
    };

    // silent = refresh in place (after a send) without the full-page loader
    const fetchCarts = async ({ silent = false } = {}) => {
        if (!silent) setIsLoading(true);
        try {
            const data = await callApi('', { include_sent: 1 }, 'GET');
            setCarts(Array.isArray(data.data) ? data.data : []);
        } catch (err) {
            console.error('fetchCarts error:', err);
            addNotification({ h2: 'Error occurred', desc: err.message || 'Could not load abandoned carts. Please try again.' });
        } finally {
            setIsLoading(false);
        }
    };

    // Always refresh on open; show the loader only when nothing is cached yet.
    useEffect(() => {
        if (carts.length === 0) fetchCarts();
        else {
            setIsLoading(false);
            fetchCarts({ silent: true });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const states = useMemo(() => [...new Set(carts.map((c) => c.state))].sort(), [carts]);

    const visible = useMemo(() => {
        const range = PRICE_RANGES.find((r) => r.value === priceFilter);
        const contact = CONTACT_FILTERS.find((r) => r.value === contactFilter) || CONTACT_FILTERS[0];
        return carts.filter(
            (c) => (stateFilter === 'all' || c.state === stateFilter) && range.test(c.value) && contact.test(c)
        );
    }, [carts, priceFilter, stateFilter, contactFilter]);

    const selectedVisible = visible.filter((c) => selected.has(c.id));
    const allSelected = visible.length > 0 && selectedVisible.length === visible.length;
    const totalValue = carts.reduce((sum, c) => sum + c.value, 0);
    const selectedValue = selectedVisible.reduce((sum, c) => sum + c.value, 0);
    const filtersActive = priceFilter !== 'all' || stateFilter !== 'all' || contactFilter !== 'all';
    const mailable = selectedVisible.filter((c) => c.can_mail).map((c) => c.id);
    const whatsappable = selectedVisible.filter((c) => c.can_whatsapp).map((c) => c.id);
    const isSending = (channel, id) => sending.has(`${channel}:${id}`);
    const anySending = (channel, ids) => ids.some((id) => isSending(channel, id));

    const toggleAll = () => {
        setSelected((prev) => {
            const next = new Set(prev);
            if (allSelected) visible.forEach((c) => next.delete(c.id));
            else visible.forEach((c) => next.add(c.id));
            return next;
        });
    };

    const toggleOne = (id) => {
        setSelected((prev) => {
            const next = new Set(prev);
            next.has(id) ? next.delete(id) : next.add(id);
            return next;
        });
    };

    const clearFilters = () => {
        setPriceFilter('all');
        setStateFilter('all');
        setContactFilter('all');
    };

    const markSending = (channel, ids, on) => {
        setSending((prev) => {
            const next = new Set(prev);
            ids.forEach((id) => (on ? next.add(`${channel}:${id}`) : next.delete(`${channel}:${id}`)));
            return next;
        });
    };

    // Carts stay in the list after a send; the list is fetched again so the
    // mail / WhatsApp status comes from the server.
    const afterSend = (ids) => {
        setSelected((prev) => {
            const next = new Set(prev);
            ids.forEach((id) => next.delete(id));
            return next;
        });
        fetchCarts({ silent: true });
    };

    // send endpoints may answer with the numbers at data or at data.data
    const unwrap = (data) => (data?.data && typeof data.data === 'object' && !Array.isArray(data.data) ? data.data : data) || {};

    // The reminder mail is sent once per cart.
    const sendMail = async (ids) => {
        if (!ids.length) return;
        if (ids.length > 1 && !confirm(`Send a reminder mail to ${ids.length} customers? Each cart gets one reminder mail and stays in this list.`)) return;

        markSending('mail', ids, true);
        try {
            const r = unwrap(await callApi('send-mail', { cart_ids: ids }));
            const sent = Number(r.sent) || 0;
            const failed = Number(r.failed) || 0;
            const parts = [`Reminder mail sent to ${plural(sent, 'customer')}.`];
            if (failed) parts.push(`${failed} could not be sent.`);
            addNotification({ h2: sent ? 'Success' : 'Nothing sent', desc: parts.join(' ') });
            afterSend(ids);
        } catch (err) {
            console.error('sendMail error:', err);
            addNotification({ h2: 'Error occurred', desc: err.message || 'Could not send mail. Please try again.' });
        } finally {
            markSending('mail', ids, false);
        }
    };

    const sendWhatsapp = async (ids) => {
        if (!ids.length) return;
        if (ids.length > 1 && !confirm(`Send a WhatsApp reminder to ${ids.length} customers? Each cart gets one WhatsApp reminder and stays in this list.`)) return;

        markSending('whatsapp', ids, true);
        let sent = 0;
        const skipped = {};
        try {
            for (let i = 0; i < ids.length; i += WHATSAPP_BATCH) {
                const r = unwrap(await callApi('send-whatsapp', { cart_ids: ids.slice(i, i + WHATSAPP_BATCH) }));
                sent += Number(r.sent) || 0;
                (Array.isArray(r.results) ? r.results : []).forEach(({ result }) => {
                    if (result && result !== 'sent') skipped[result] = (skipped[result] || 0) + 1;
                });
            }
            const parts = [`WhatsApp reminder sent to ${plural(sent, 'customer')}.`];
            const reasons = Object.entries(skipped).map(([k, n]) => (WHATSAPP_SKIPPED[k] ? WHATSAPP_SKIPPED[k](n) : `${n} not sent (${k})`));
            if (reasons.length) parts.push(`Not sent: ${reasons.join('; ')}.`);
            addNotification({ h2: sent ? 'Success' : 'Nothing sent', desc: parts.join(' ') });
            afterSend(ids);
        } catch (err) {
            console.error('sendWhatsapp error:', err);
            addNotification({ h2: 'Error occurred', desc: err.message || 'Could not send WhatsApp. Please try again.' });
            if (sent) fetchCarts({ silent: true }); // an earlier batch went through
        } finally {
            markSending('whatsapp', ids, false);
        }
    };

    return (
        <div className={styles.wrap}>
            <div className={styles.topBar}>
                <h2 className={styles.pageTitle}><FiShoppingCart /> Abandoned Carts</h2>
                <p className={styles.pageSub}>
                    Unpaid prepaid checkouts. Each cart can get one reminder mail{WHATSAPP_ON ? ' and one WhatsApp reminder' : ''}. Sent carts stay here, marked as contacted.
                </p>
            </div>

            {isLoading ? (
                <Wait />
            ) : (
                <>
                    <div className={styles.stats}>
                        <div className={styles.statCard}>
                            <span className={`${styles.statIcon} ${styles.iconIndigo}`}><FiShoppingCart /></span>
                            <div>
                                <span className={styles.statLabel}>Abandoned carts</span>
                                <strong className={styles.statValue}>{carts.length}</strong>
                            </div>
                        </div>
                        <div className={styles.statCard}>
                            <span className={`${styles.statIcon} ${styles.iconGreen}`}><FiTrendingUp /></span>
                            <div>
                                <span className={styles.statLabel}>Recoverable value</span>
                                <strong className={styles.statValue}>{inr.format(totalValue)}</strong>
                            </div>
                        </div>
                        <div className={styles.statCard}>
                            <span className={`${styles.statIcon} ${styles.iconAmber}`}><FiCheckSquare /></span>
                            <div>
                                <span className={styles.statLabel}>Selected</span>
                                <strong className={styles.statValue}>{selectedVisible.length}</strong>
                            </div>
                        </div>
                    </div>

                    <div className={styles.toolbar}>
                        <button
                            className={`${styles.selectAll} ${allSelected ? styles.selectAllOn : ''}`}
                            onClick={toggleAll}
                            disabled={visible.length === 0}
                        >
                            <span className={styles.box}>{allSelected && <FiCheck />}</span>
                            Select all
                            <span className={styles.countPill}>{visible.length}</span>
                        </button>

                        <div className={styles.filters}>
                            <span className={styles.filterIcon}><FiFilter /></span>
                            <select
                                className={styles.select}
                                value={contactFilter}
                                onChange={(e) => setContactFilter(e.target.value)}
                            >
                                {CONTACT_FILTERS.map((r) => (
                                    <option key={r.value} value={r.value}>{r.label}</option>
                                ))}
                            </select>
                            <select
                                className={styles.select}
                                value={priceFilter}
                                onChange={(e) => setPriceFilter(e.target.value)}
                            >
                                {PRICE_RANGES.map((r) => (
                                    <option key={r.value} value={r.value}>{r.label}</option>
                                ))}
                            </select>
                            <select
                                className={styles.select}
                                value={stateFilter}
                                onChange={(e) => setStateFilter(e.target.value)}
                            >
                                <option value="all">All states</option>
                                {states.map((s) => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>
                            {filtersActive && (
                                <button className={styles.clearBtn} onClick={clearFilters}>
                                    <FiX /> Clear
                                </button>
                            )}
                        </div>
                    </div>

                    {visible.length === 0 ? (
                        <div className={styles.emptyState}>
                            <FiInbox className={styles.emptyIcon} />
                            <p>
                                {carts.length === 0
                                    ? 'No abandoned carts.'
                                    : 'No carts match these filters.'}
                            </p>
                        </div>
                    ) : (
                        <div className={styles.grid}>
                            {visible.map((cart) => {
                                const isSelected = selected.has(cart.id);
                                const mailSending = isSending('mail', cart.id);
                                const waSending = isSending('whatsapp', cart.id);
                                const busy = mailSending || waSending;
                                return (
                                    <div
                                        key={cart.id}
                                        className={`${styles.card} ${isSelected ? styles.cardSelected : ''} ${busy ? styles.cardSending : ''}`}
                                    >
                                        <div className={styles.imageWrap}>
                                            <img src={cart.image} alt={cart.title} loading="lazy" />
                                            <button
                                                className={`${styles.check} ${isSelected ? styles.checkOn : ''}`}
                                                onClick={() => toggleOne(cart.id)}
                                                aria-label={`Select ${cart.title}`}
                                            >
                                                {isSelected && <FiCheck />}
                                            </button>
                                            <span className={`${styles.agePill} ${styles[`age_${ageTone(cart.abandonedAt)}`]}`}>
                                                <FiClock /> {timeAgo(cart.abandonedAt)}
                                            </span>
                                        </div>

                                        <div className={styles.body}>
                                            <div className={styles.tags}>
                                                <span className={`${styles.tag} ${cart.payment_failed ? styles.tagFailed : styles.tagUnpaid}`}>
                                                    <FiAlertCircle /> {cart.payment_failed ? 'Payment failed' : 'Not paid'}
                                                </span>
                                                {cart.tries > 1 && (
                                                    <span className={styles.tag}><FiRepeat /> Tried {cart.tries} times</span>
                                                )}
                                            </div>
                                            <h3 className={styles.productTitle}>{cart.title}</h3>

                                            <div className={styles.customerRow}>
                                                <span className={styles.avatar}><FiUser /></span>
                                                <div>
                                                    <span className={styles.customerName}>{cart.customer}</span>
                                                    <span className={styles.location}>
                                                        <FiMapPin /> Ordered from: {cart.city}, {cart.district}, {cart.state}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className={styles.metaRow}>
                                                <div>
                                                    <span className={styles.metaLabel}>Order value</span>
                                                    <strong className={styles.price}>{inr.format(cart.value)}</strong>
                                                </div>
                                                <div className={styles.metaRight}>
                                                    <span className={styles.metaLabel}>Abandoned</span>
                                                    <span className={styles.dateChip}>
                                                        <FiCalendar /> {formatReadableDate12(cart.abandonedAt)}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className={styles.sendRow}>
                                                <button
                                                    className={`${styles.mailBtn} ${cart.mail_sent ? styles.btnDone : ''}`}
                                                    disabled={mailSending || !cart.can_mail}
                                                    onClick={() => sendMail([cart.id])}
                                                >
                                                    {mailSending ? <Spinner /> : cart.mail_sent ? <FiCheck /> : <FiMail />}{' '}
                                                    {mailSending ? 'Sending…' : cart.mail_sent ? 'Mail sent' : 'Send mail'}
                                                </button>
                                                {WHATSAPP_ON && (
                                                    <button
                                                        className={`${styles.waBtn} ${cart.whatsapp === 'sent' ? styles.btnDone : ''} ${cart.whatsapp === 'failed' ? styles.waFailed : ''}`}
                                                        disabled={waSending || !cart.can_whatsapp}
                                                        onClick={() => sendWhatsapp([cart.id])}
                                                    >
                                                        {waSending ? <Spinner /> : cart.whatsapp === 'sent' ? <FiCheck /> : <FaWhatsapp />}{' '}
                                                        {waSending ? 'Sending…' : WHATSAPP_LABEL[cart.whatsapp] || 'Send WhatsApp'}
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {selectedVisible.length > 0 && (
                        <div className={styles.actionBar}>
                            <div className={styles.actionInfo}>
                                <strong>{selectedVisible.length} selected</strong>
                                <span>{inr.format(selectedValue)} recoverable</span>
                            </div>
                            <div className={styles.actionBtns}>
                                <button className={styles.cancelBtn} onClick={() => setSelected(new Set())}>
                                    Clear
                                </button>
                                <button
                                    className={styles.sendAllBtn}
                                    disabled={!mailable.length || anySending('mail', mailable)}
                                    onClick={() => sendMail(mailable)}
                                    title={mailable.length < selectedVisible.length ? `${selectedVisible.length - mailable.length} selected cart(s) cannot get a mail` : undefined}
                                >
                                    <FiMail /> Send mail ({mailable.length})
                                </button>
                                {WHATSAPP_ON && (
                                    <button
                                        className={`${styles.sendAllBtn} ${styles.sendAllWa}`}
                                        disabled={!whatsappable.length || anySending('whatsapp', whatsappable)}
                                        onClick={() => sendWhatsapp(whatsappable)}
                                        title={whatsappable.length < selectedVisible.length ? `${selectedVisible.length - whatsappable.length} selected cart(s) cannot get a WhatsApp` : undefined}
                                    >
                                        <FaWhatsapp /> Send WhatsApp ({whatsappable.length})
                                    </button>
                                )}
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
};

export default AbandonedCart;