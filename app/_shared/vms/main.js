'use client';

// VMS — packing videos (URL: /vms, /vms/recordings). The website version of the seller
// app's VMS screen (../sellers lib/vms/main.dart).
//
// A USB webcam and a USB barcode scanner (keyboard / HID mode) on this computer. The
// phone's OTG step does not exist here: the computer is always the USB host.
//
// Scan flow:
//   no recording → look the order up (Order ID or AWB) → start recording
//   recording    → the other barcode of the same order → stop and save;
//                  the same barcode again → ignored; another order → rejected, goes on
//   an order that already has a video (in this browser, or on the CDN per the order
//                  lookup's vms_url / rto_url) → its scan report with Packing video,
//                  RTO video, Record again and Record RTO order
//   RTO            "Record RTO order" films a returned parcel being opened; either
//                  barcode of the same order (or "Finish RTO video") stops it
//
// Every scan shows the order's report (product, qty, amount, payment, customer name,
// district, state) and plays a hint sound. Videos stay in this browser (IndexedDB) until
// the CDN has them, with the per-order upload token from POST /seller/sales/order
// (vms_upload / rto_upload). Contract: ./library.js.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FiVideo, FiFilm, FiCpu, FiCheckCircle, FiAlertTriangle, FiSearch, FiInfo, FiMapPin, FiPlayCircle, FiCircle, FiStopCircle, FiCornerDownLeft } from 'react-icons/fi';
import { MdQrCodeScanner } from 'react-icons/md';
import ui from '../ui/ui.module.css';
import styles from './vms.module.css';
import { Badge, Drawer, Spinner, Thumb, cx } from '../ui/parts';
import { dateTime, orderStatus, rupees } from '../ui/format';
import { sellerPost } from '../../../utils/sellerApi';
import CameraPanel from './CameraPanel';
import Recordings from './Recordings';
import { vmsStore, uploadableMime, fromRemote } from './library.js';
import { createScanCapture, createSerialScanner, serialSupported } from './scanner.js';
import { HintSound } from './sound.js';
import {
    KINDS, KIND_PACKING, KIND_RTO, MATCH_FINISH, MATCH_REPEAT, UPLOAD, cdnIdOf, createSession, digits, formatSize, isOrderIdCode,
    lookupScan, scanInfo, startedOf, timeLabel, uploadOf, videoUrlOf,
} from './logic.js';

const TABS = [
    { id: 'scan', label: 'VMS', icon: FiVideo },
    { id: 'recordings', label: 'Recordings', icon: FiFilm },
];

const EMPTY = [];

const DEVICE_LOOK = {
    connected: ['Connected', 'success'],
    working: ['Working', 'success'],
    missing: ['Not connected', 'danger'],
    blocked: ['Blocked', 'danger'],
    unsupported: ['Not supported', 'neutral'],
    unverified: ['Waiting for a scan', 'warning'],
    nofocus: ['Click this page', 'warning'],
};

const DEVICE_HINT = {
    webcam: {
        missing: 'Plug a USB (UVC) webcam into this computer. Webcams that need their own power may need a powered USB hub.',
        blocked: 'The browser is not letting this page use the camera. Allow it from the camera icon in the address bar, then press Try again under the preview.',
        unsupported: 'This browser cannot use a camera here. Use Chrome or Edge on an https page.',
    },
    scanner: {
        unverified: 'Browsers do not say which keyboards are plugged in, so the scanner shows as working after its first scan. Scan any barcode now to test it. Nothing happens? Open Notepad and scan there: if no text appears, the scanner is not in USB keyboard (HID) mode — scan the "USB HID / USB keyboard" setup barcode in its manual, or, if it is in USB-COM (virtual COM) mode, press Connect USB-COM scanner below. If text appears in Notepad, click on this page and scan again.',
        nofocus: 'The scanner types into the window that is active, and that is not this page now (the address bar, another app or another tab has it). Click anywhere on this page, then scan.',
        connected: 'The scanner is connected in USB-COM (serial) mode. Each code must end with Enter (CR or LF) — the default for most scanners.',
    },
};

/* ───────────── the small card with the last scan only ───────────── */

const NOTE_CLASS = { info: styles.noteInfo, success: styles.noteSuccess, warning: styles.noteWarning, danger: styles.noteDanger, neutral: styles.noteNeutral };

const ALREADY = 'This order is already recorded. Play the video, record it again, or record its RTO.';

/**
 * The window with the last scan: the order's scan report and what VMS did, with the
 * buttons for the order (play, record again, RTO).
 * actions: { onWatch, onWatchRto, onRecordAgain, onRecordRto, onFinishRto } (each optional)
 */
function LastScanCard({ scan, actions = {}, badge = null }) {
    if (!scan) {
        return (
            <div className={cx(ui.panel, styles.scanCard)}>
                <div className={styles.scanRow}>
                    <MdQrCodeScanner size={22} className={ui.mutedText} />
                    <span className={ui.mutedText}>Scan the Order ID or AWB barcode to start recording.</span>
                </div>
            </div>
        );
    }
    const info = scanInfo(scan);
    const report = !scan.loading && !scan.error && Boolean(scan.order);
    const st = report && (info.status || info.visibleStatus) ? orderStatus(info.status, info.visibleStatus) : null;
    const facts = report ? [
        info.quantity != null && ['Qty', String(info.quantity)],
        info.amount != null && ['Amount', rupees(info.amount)],
        info.paymentType && ['Payment', info.paymentType],
        info.district && ['District', info.district],
        info.state && ['State', info.state],
    ].filter(Boolean) : [];
    const { onWatch, onWatchRto, onRecordAgain, onRecordRto, onFinishRto } = actions;
    const any = onWatch || onWatchRto || onRecordAgain || onRecordRto || onFinishRto;
    return (
        <div className={cx(ui.panel, styles.scanCard)}>
            {(badge || st) && (
                <div className={styles.reportPills}>
                    {badge && <Badge tone={badge[1]}>{badge[0]}</Badge>}
                    {st && <Badge tone={st.tone}>{st.label}</Badge>}
                </div>
            )}
            <div className={styles.scanRow}>
                {scan.loading ? <span className={styles.scanIcon}><Spinner size={20} /></span>
                    : scan.error ? <span className={cx(styles.scanIcon, styles.scanIconError)}><FiAlertTriangle size={20} /></span>
                        : <Thumb src={info.image} />}
                <div style={{ minWidth: 0 }}>
                    <span className={ui.cellTitle}>{scan.loading ? `Looking up ${scan.code}…` : scan.error ? scan.code : info.customerName}</span>
                    {report && info.place && <span className={styles.place}><FiMapPin size={13} aria-hidden="true" /> {info.place}</span>}
                    {scan.error && <span className={styles.scanError}>{scan.error}</span>}
                    {!scan.error && !scan.loading && scan.order && (
                        <>
                            <span className={ui.cellSub}>#{info.orderLabel}{info.productTitle ? ` · ${info.productTitle}` : ''}</span>
                            {info.trackingId && <span className={ui.cellSub}>AWB {info.trackingId}</span>}
                            {info.orderedAt && <span className={ui.cellSub}>Ordered {dateTime(info.orderedAt)}</span>}
                        </>
                    )}
                    <span className={ui.cellSub}>Scanned {timeLabel(scan.scannedAt)}</span>
                </div>
            </div>
            {facts.length > 0 && (
                <div className={styles.facts}>
                    {facts.map(([k, v]) => <span key={k} className={styles.fact}><small>{k}</small><strong title={v}>{v}</strong></span>)}
                </div>
            )}
            {scan.note && <div className={cx(styles.note, NOTE_CLASS[scan.noteTone || 'info'])}>{scan.note}</div>}
            {any && (
                <div className={styles.scanActions}>
                    {onFinishRto && <button type="button" className={cx(ui.btn, ui.btnSm, ui.btnPrimary)} onClick={onFinishRto}><FiStopCircle size={14} /> Finish RTO video</button>}
                    {onWatch && <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={onWatch}><FiPlayCircle size={14} /> Packing video</button>}
                    {onWatchRto && <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={onWatchRto}><FiPlayCircle size={14} /> RTO video</button>}
                    {onRecordRto && <button type="button" className={cx(ui.btn, ui.btnSm, styles.btnRto)} onClick={onRecordRto}><FiCornerDownLeft size={14} /> Record RTO order</button>}
                    {onRecordAgain && <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={onRecordAgain}><FiCircle size={14} /> Record again</button>}
                </div>
            )}
        </div>
    );
}

function StatusChip({ icon: Icon, label, state, onClick }) {
    const [text, tone] = DEVICE_LOOK[state];
    return (
        <button type="button" className={cx(styles.chip, styles[`chip_${tone}`])} onClick={onClick}>
            <Icon size={18} aria-hidden="true" />
            <span>
                <strong>{label}</strong>
                <small>{text}</small>
            </span>
        </button>
    );
}

/* ───────────── screen ───────────── */

/**
 * Props: auth, session, addNotification, genAlert, owner (the signed-in account; videos
 * are kept per account), initialTab ('scan' | 'recordings'), onTabChange.
 */
export default function VmsScreen({ auth, session, addNotification, genAlert, owner, initialTab = 'scan', onTabChange }) {
    const { library, uploader } = useMemo(() => vmsStore(), []);
    const videos = useSyncExternalStore(library.subscribe, library.list, () => EMPTY);

    const valid = TABS.some((t) => t.id === initialTab) ? initialTab : 'scan';
    const [tab, setTabState] = useState(valid);
    useEffect(() => { setTabState(valid); }, [valid]);
    const setTab = useCallback((id) => { setTabState(id); onTabChange?.(id); }, [onTabChange]);

    const camera = useRef(null);
    const [cam, setCam] = useState({ ready: false, devices: [], error: '', mime: '', label: '' });
    const [last, setLastState] = useState(null);
    const [lastScanAt, setLastScanAt] = useState(null); // the scanner proved it works
    const [openKey, setOpenKey] = useState(null);
    const [highlight, setHighlight] = useState(null); // { orderId, kind }: opened from the scan report
    const [recKind, setRecKind] = useState(KIND_PACKING); // the Recordings tab
    const [current, setSessionState] = useState(null); // the recording, for the report's buttons
    const [busy, setBusy] = useState(false); // a lookup is running
    const [details, setDetails] = useState(null); // 'webcam' | 'scanner' | 'all'
    const [manual, setManual] = useState('');
    const [recording, setRecording] = useState(false);
    const [storage, setStorage] = useState(null);
    const [pageFocused, setPageFocused] = useState(true); // keyboard scanners type only into the active window
    const [serial, setSerial] = useState(null); // a USB-COM scanner: { close }
    const [serialError, setSerialError] = useState('');

    const sessionRef = useRef(null); // the packing video being recorded
    const lookingUp = useRef(false);
    const mounted = useRef(true);
    const notifyRef = useRef(addNotification);
    notifyRef.current = addNotification;

    const lastRef = useRef(null);
    const setLast = (r) => { lastRef.current = r; if (mounted.current) setLastState(r); };
    const setSession = (s) => { sessionRef.current = s; if (mounted.current) { setRecording(Boolean(s)); setSessionState(s); } };
    const setLooking = (v) => { lookingUp.current = v; if (mounted.current) setBusy(v); };

    const post = useCallback((path, body) => sellerPost(path, { session_id: session, ...body }, auth), [auth, session]);

    // this account's videos; the ones not sent yet (offline, tab closed) go out now
    useEffect(() => { HintSound.preload(); }, []);

    useEffect(() => {
        library.setOwner(owner);
        uploader.attach(post);
        library.load().then(() => uploader.uploadPending());
    }, [library, uploader, owner, post]);

    // ask the browser not to clear the videos when disk space runs low
    useEffect(() => {
        (async () => {
            try {
                const persisted = (await navigator.storage?.persisted?.()) || (await navigator.storage?.persist?.()) || false;
                const est = await navigator.storage?.estimate?.();
                if (mounted.current) setStorage({ persisted, usage: est?.usage, quota: est?.quota });
            } catch (_) { /* not available */ }
        })();
    }, [videos.length]);

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    // closing the tab loses a recording in progress and stops an upload
    useEffect(() => {
        const uploading = videos.some((v) => v.state === UPLOAD.uploading);
        if (!recording && !uploading) return undefined;
        const onLeave = (e) => { e.preventDefault(); e.returnValue = ''; };
        window.addEventListener('beforeunload', onLeave);
        return () => window.removeEventListener('beforeunload', onLeave);
    }, [recording, videos]);

    /* ───────── saving a recording ───────── */

    const keep = useCallback(async (s, clip) => {
        const info = s.info;
        const order = s.start.order;
        const started = startedOf(order, s.videoKind);
        const meta = {
            key: `${clip.fileName}#${Math.random().toString(36).slice(2, 8)}`,
            owner,
            kind: s.videoKind,
            orderId: s.orderId,
            awb: s.trackingId,
            cdnId: cdnIdOf(order, s.videoKind),
            serverStart: started ? started.toISOString() : null,
            recordedAt: clip.recordedAt.toISOString(),
            durationMs: clip.durationMs,
            size: clip.size,
            mime: clip.mime,
            fileName: clip.fileName,
            productTitle: info.productTitle || null,
            customerName: s.start.order ? info.customerName : null,
            ticket: uploadOf(order, s.videoKind),
            state: UPLOAD.waiting,
            progress: 0,
            attempts: 0,
            url: null,
            error: null,
        };
        try {
            const saved = await library.save(meta, clip.blob);
            uploader.uploadPending();
            return saved;
        } catch (e) {
            console.error('VMS save failed', e);
            return null;
        }
    }, [library, uploader, owner]);

    const startFrom = async (done, kind = KIND_PACKING) => {
        const next = createSession(done, new Date(), kind);
        const started = Boolean(camera.current) && await camera.current.start({
            orderId: next.orderId,
            awb: next.trackingId,
            clockStart: startedOf(done.order, kind),
            kind,
        });
        if (started) {
            setSession(next);
            HintSound.recordingStarted(); // the server answered and the camera is recording
        } else {
            HintSound.scanError(); // camera not ready
        }
        // re-recording: the earlier video is replaced once this one is saved
        const again = started && library.byOrder(next.orderId, kind) != null;
        const replaces = again ? ` This replaces the earlier ${next.rto ? 'RTO ' : ''}video of this order.` : '';
        setLast({
            ...done,
            note: !started
                ? (cam.mime ? `Camera not ready. Choose a camera, then ${next.rto ? 'press Record RTO order again' : 'scan again'}.` : 'This browser cannot record video. Use Chrome, Edge or Safari.')
                : next.rto
                    ? `● Recording RTO — open the returned parcel on camera, then scan its ${next.finishLabel} barcode or press Finish RTO video.${replaces}`
                    : `● Recording — scan the ${next.finishLabel} barcode to finish.${replaces}`,
            noteTone: started ? 'danger' : 'warning',
        });
    };

    const finish = async (code, at, s) => {
        setSession(null);
        HintSound.recordingEnded(); // the finishing scan is accepted: right away, before saving
        const shown = { code, scannedAt: at, order: s.start.order };
        setLast({ ...shown, note: 'Saving the video…', noteTone: 'info' });
        const clip = await camera.current?.finish();
        const saved = clip ? await keep(s, clip) : null;
        setLast({
            ...shown,
            note: !saved ? 'The video could not be saved.'
                : `${s.rto ? 'RTO video' : 'Video'} saved: ${saved.fileName}${uploader.canUpload(saved) ? ' · uploading to the CDN' : ''}`,
            noteTone: saved ? 'success' : 'danger',
        });
    };

    // the panel stopped by itself: camera unplugged, or VMS left while recording
    const onAutoSaved = async (clip, reason) => {
        const s = sessionRef.current;
        setSession(null);
        if (!s) return;
        HintSound.recordingEnded();
        const saved = clip ? await keep(s, clip) : null;
        if (reason === 'left' || !mounted.current) {
            notifyRef.current?.({
                h2: saved ? 'Packing video saved' : 'Packing video lost',
                desc: saved ? `You left VMS while recording order #${s.orderId}. The video so far was saved.` : `The recording of order #${s.orderId} could not be saved.`,
                tag: saved ? 'done' : 'error',
            });
            return;
        }
        setLast({
            ...s.start,
            note: saved ? `Recording stopped (camera disconnected). Saved: ${saved.fileName}` : 'Recording stopped (camera disconnected).',
            noteTone: 'warning',
        });
    };

    const onCancelled = () => {
        const s = sessionRef.current;
        setSession(null);
        if (s) setLast({ ...s.start, note: 'Recording cancelled. Scan a barcode to start again.', noteTone: 'neutral' });
    };

    /* ───────── scans ───────── */

    /** The account's video of the order `code` points to (Order ID or AWB): its packing video, else its RTO video. */
    const localVideoFor = (code) => {
        const c = code.trim();
        if (isOrderIdCode(c)) {
            const id = digits(c);
            return library.byOrder(id) || library.byOrder(id, KIND_RTO);
        }
        const same = library.list().filter((v) => v.awb && v.awb.toUpperCase() === c.toUpperCase());
        return same.find((v) => v.kind === KIND_PACKING) || same[0] || null;
    };

    /** Videos the order lookup says are on the CDN (vms_url / rto_url) join the library, so the report can play them. */
    const mergeFromOrder = async (done) => {
        const o = done.order;
        const id = scanInfo(done).orderId;
        if (!o || !id) return;
        const found = KINDS
            .filter((k) => !library.byOrder(id, k) && videoUrlOf(o, k))
            .map((k) => fromRemote({
                kind: k,
                order_id: id,
                tracking_id: scanInfo(done).trackingId,
                cdn_id: cdnIdOf(o, k),
                url: videoUrlOf(o, k),
                [`${k === KIND_RTO ? 'rto' : 'vms'}_started`]: o[`${k === KIND_RTO ? 'rto' : 'vms'}_started`],
                uploaded_at: o[`${k === KIND_RTO ? 'rto' : 'vms'}_uploaded_at`],
                product: o.product,
                customer: o.customer,
            }, owner));
        if (found.length) await library.mergeRemote(found); // nothing new: no write at scan time
    };

    const showRecordings = (orderId, kind = KIND_PACKING) => {
        const v = orderId ? library.byOrder(orderId, kind) : null;
        setHighlight(orderId ? { orderId, kind } : null);
        setRecKind(kind);
        setOpenKey(v ? v.key : null);
        setTab('recordings');
    };

    /** A scan of an order that already has a video: its report (from this browser at once, then the full order). */
    const showExisting = async (v, at) => {
        const shown = {
            code: v.orderId,
            scannedAt: at,
            order: {
                id: v.orderId,
                ...(v.awb ? { tracking_id: v.awb } : {}),
                ...(v.productTitle ? { product: { title: v.productTitle } } : {}),
                ...(v.customerName ? { customer: { name: v.customerName } } : {}),
            },
        };
        setLast({ ...shown, note: ALREADY, noteTone: 'info' });
        // the plain details call: reserves nothing, the video is there already
        const full = await lookupScan(post, shown, { details: true });
        if (!mounted.current || !full.order || lastRef.current?.scannedAt !== at) return;
        await mergeFromOrder(full);
        setLast({ ...full, note: ALREADY, noteTone: 'info' });
    };

    /** "Record again": the same packing lookup as a scan, then a recording that replaces the earlier video once saved. */
    const recordAgain = async (orderId) => {
        if (sessionRef.current || lookingUp.current) return;
        setTab('scan');
        setLooking(true);
        try {
            const r = { code: orderId, scannedAt: new Date(), loading: true };
            setLast(r);
            const done = await lookupScan(post, r);
            if (!mounted.current) return;
            if (!done.order) { HintSound.scanError(); setLast(done); return; }
            HintSound.scanFound();
            await startFrom(done);
        } finally {
            setLooking(false);
        }
    };

    /**
     * "Record RTO order": the returned parcel is filmed while it is opened. The lookup
     * { order_id, rto: true } reserves the order's RTO CDN id (cdn.aajteq.com/rto_vms/…) and start time.
     */
    const recordRto = async (orderId) => {
        if (sessionRef.current || lookingUp.current) return;
        setTab('scan');
        setLooking(true);
        try {
            const r = { code: orderId, scannedAt: new Date(), loading: true };
            setLast(r);
            const done = await lookupScan(post, r, { kind: KIND_RTO });
            if (!mounted.current) return;
            if (!done.order) { HintSound.scanError(); setLast(done); return; }
            await startFrom(done, KIND_RTO);
        } finally {
            setLooking(false);
        }
    };

    /** "Finish RTO video" (or a scan of the same order). */
    const finishRto = async () => {
        const s = sessionRef.current;
        if (!s || !s.rto) return;
        await finish(s.start.code, new Date(), s);
    };

    const onScan = async (raw) => {
        const code = String(raw).trim();
        if (!code) return;
        const at = new Date();
        if (mounted.current) setLastScanAt(at);
        // a scan always acts on VMS: close Recordings / drawers on top (the camera keeps recording)
        if (mounted.current) { setOpenKey(null); setDetails(null); setTab('scan'); }

        const s = sessionRef.current;
        if (s) {
            const m = s.match(code, at);
            if (m === MATCH_FINISH) await finish(code, at, s);
            else if (m === MATCH_REPEAT) {
                HintSound.scanError();
                setLast({
                    code,
                    scannedAt: at,
                    order: s.start.order,
                    note: s.rto
                        ? `Recording RTO — scan the ${s.finishLabel} barcode of this order again, or press Finish RTO video.`
                        : `Recording — scan the ${s.finishLabel} barcode of this order to finish.`,
                    noteTone: 'warning',
                });
            } else {
                HintSound.scanError();
                setLast({ code, scannedAt: at, error: `Not order #${s.orderId}. Still recording it — scan its ${s.finishLabel} barcode to finish.` });
            }
            return;
        }

        if (lookingUp.current) return;
        setLooking(true);
        try {
            // already recorded (works offline): show its report
            await library.load();
            const local = localVideoFor(code);
            if (local) { HintSound.scanFound(); await showExisting(local, at); return; }
            const r = { code, scannedAt: at, loading: true };
            setLast(r);
            const done = await lookupScan(post, r);
            if (!mounted.current) return;
            if (!done.order) { HintSound.scanError(); setLast(done); return; }
            HintSound.scanFound(); // the order came back: chirp (the start beep follows)
            // e.g. an AWB scan of an order whose video was saved without its AWB, or a video
            // already on the CDN (another computer / phone: the lookup says so with vms_url / rto_url)
            await mergeFromOrder(done);
            const id = scanInfo(done).orderId || '';
            if (library.byOrder(id) || library.byOrder(id, KIND_RTO)) {
                setLast({ ...done, note: ALREADY, noteTone: 'info' });
                return;
            }
            await startFrom(done);
        } finally {
            setLooking(false);
        }
    };

    // the scanner types into the page: catch it everywhere on VMS
    const onScanRef = useRef(onScan);
    onScanRef.current = onScan;
    useEffect(() => {
        const capture = createScanCapture((c) => onScanRef.current(c));
        const onKey = (e) => { if (capture.handleKey(e)) e.preventDefault(); };
        window.addEventListener('keydown', onKey, true);
        return () => { window.removeEventListener('keydown', onKey, true); capture.clear(); };
    }, []);

    // a laptop scanner "types" only into the active window: say so when this page is not it
    useEffect(() => {
        const check = () => setPageFocused(document.hasFocus());
        check();
        window.addEventListener('focus', check);
        window.addEventListener('blur', check);
        document.addEventListener('visibilitychange', check);
        return () => {
            window.removeEventListener('focus', check);
            window.removeEventListener('blur', check);
            document.removeEventListener('visibilitychange', check);
        };
    }, []);

    // USB-COM (serial) scanners: reopen a port this site was allowed before, and follow plug / unplug
    const serialRef = useRef(null);
    const openSerial = useCallback(async (port) => {
        if (serialRef.current) return;
        try {
            const conn = await createSerialScanner(port, (c) => onScanRef.current(c), {
                onClose: () => { serialRef.current = null; if (mounted.current) setSerial(null); },
            });
            serialRef.current = conn;
            if (mounted.current) { setSerial(conn); setSerialError(''); }
        } catch (err) {
            if (mounted.current) setSerialError(/in use|already open/i.test(err?.message || '')
                ? 'The scanner port is in use by another tab or app. Close it there and try again.'
                : 'Could not open the scanner port. Unplug the scanner, plug it back in and try again.');
        }
    }, []);
    useEffect(() => {
        if (!serialSupported()) return undefined;
        let live = true;
        navigator.serial.getPorts().then((ports) => { if (live && ports[0]) openSerial(ports[0]); }).catch(() => {});
        const onConnect = (e) => { if (live) openSerial(e.target || e.port); };
        navigator.serial.addEventListener('connect', onConnect);
        return () => {
            live = false;
            navigator.serial.removeEventListener('connect', onConnect);
            serialRef.current?.close();
            serialRef.current = null;
        };
    }, [openSerial]);
    const connectSerial = async () => {
        setSerialError('');
        try {
            const port = await navigator.serial.requestPort();
            await openSerial(port);
        } catch (err) {
            if (err?.name !== 'NotFoundError') setSerialError('Could not open the scanner port.'); // NotFoundError: the picker was closed
        }
    };

    const submitManual = (e) => {
        e.preventDefault();
        const c = manual.trim();
        if (!c) return;
        setManual('');
        onScan(c);
    };

    /* ───────── devices ───────── */

    const hasCameraApi = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    const webcamState = !hasCameraApi ? 'unsupported'
        : cam.ready ? 'connected'
            : /blocked/i.test(cam.error) ? 'blocked' : 'missing';
    const scannerState = serial ? 'connected' : !pageFocused ? 'nofocus' : lastScanAt ? 'working' : 'unverified';
    const webm = cam.mime && !uploadableMime(cam.mime);

    const chipDrawer = details && details !== 'all' ? details : null;

    // what the scan report can do for the scanned order
    const reportId = last && !last.loading && !last.error ? scanInfo(last).orderId : null;
    const packingVideo = reportId ? library.byOrder(reportId) : null;
    const rtoVideo = reportId ? library.byOrder(reportId, KIND_RTO) : null;
    const idle = !current && !busy;
    const actions = current?.rto ? { onFinishRto: finishRto }
        : !reportId || !idle ? {}
            : {
                onWatch: packingVideo ? () => showRecordings(reportId) : null,
                onWatchRto: rtoVideo ? () => showRecordings(reportId, KIND_RTO) : null,
                onRecordAgain: packingVideo ? () => recordAgain(reportId) : null,
                onRecordRto: () => recordRto(reportId),
            };
    const badge = current?.rto ? ['● Recording RTO', 'danger']
        : current ? ['● Recording packing', 'danger']
            : packingVideo && rtoVideo ? ['Packing + RTO recorded', 'success']
                : packingVideo ? ['Packing video recorded', 'success']
                    : rtoVideo ? ['RTO video recorded', 'warning'] : null;

    return (
        <div className={ui.page}>
            <div className={ui.header}>
                <div>
                    <h1 className={ui.title}>VMS</h1>
                    <p className={ui.subtitle}>Packing and RTO videos: scan the label, pack (or open the returned parcel) on camera, scan again to finish. Each video goes to the CDN with the time and AWB burned in.</p>
                </div>
                <div className={ui.headerActions}>
                    <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => setDetails('all')}><FiCpu size={14} /> Connection details</button>
                </div>
            </div>

            <div className={ui.tabs} role="tablist">
                {TABS.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} className={cx(ui.tab, tab === t.id && ui.tabActive)} onClick={() => { if (t.id === 'recordings') showRecordings(null, recKind); else setTab(t.id); }}>
                        <t.icon size={15} /> {t.label}
                        {t.id === 'recordings' && videos.length > 0 && <span className={ui.tabCount}>{videos.length}</span>}
                    </button>
                ))}
            </div>

            {/* the camera stays mounted on both tabs: a recording goes on behind Recordings */}
            <div hidden={tab !== 'scan'} className={styles.layout}>
                <div className={styles.cameraCol}>
                    {webm && (
                        <div className={cx(ui.notice, ui.noticeWarn)} style={{ marginBottom: 10 }}>
                            This browser records WebM, which the CDN does not take. Videos stay in this browser only. Use Chrome, Edge or Safari to upload them.
                        </div>
                    )}
                    <CameraPanel ref={camera} onAutoSaved={onAutoSaved} onCancelled={onCancelled} onStatus={setCam} confirm={genAlert} />
                </div>
                <div className={styles.sideCol}>
                    <div className={styles.chips}>
                        <StatusChip icon={FiVideo} label="Webcam" state={webcamState} onClick={() => setDetails('webcam')} />
                        <StatusChip icon={MdQrCodeScanner} label="Scanner" state={scannerState} onClick={() => setDetails('scanner')} />
                    </div>
                    <LastScanCard scan={last} actions={actions} badge={badge} />
                    <form className={styles.manual} onSubmit={submitManual}>
                        <FiSearch size={15} aria-hidden="true" />
                        <input
                            className={ui.input}
                            value={manual}
                            onChange={(e) => setManual(e.target.value)}
                            placeholder="No scanner? Type an Order ID or AWB"
                            aria-label="Order ID or AWB"
                            spellCheck={false}
                            autoComplete="off"
                        />
                        <button type="submit" className={cx(ui.btn, ui.btnSm)} disabled={!manual.trim()}>Go</button>
                    </form>
                    <div className={ui.notice} style={{ display: 'flex', gap: 8 }}>
                        <FiInfo size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                        <span>
                            Start with either barcode on the shipping label; finish with the other one. An order without an AWB yet finishes with its Order ID again.
                            For a returned parcel, scan it and press Record RTO order. Keep this tab open while uploading.
                        </span>
                    </div>
                </div>
            </div>

            <div hidden={tab !== 'recordings'}>
                <Recordings
                    videos={videos}
                    library={library}
                    uploader={uploader}
                    post={post}
                    owner={owner}
                    active={tab === 'recordings'}
                    kind={recKind}
                    setKind={setRecKind}
                    openKey={openKey}
                    setOpenKey={setOpenKey}
                    highlight={highlight}
                    canRecordAgain={!recording && !busy}
                    onRecordAgain={(v) => (v.kind === KIND_RTO ? recordRto(v.orderId) : recordAgain(v.orderId))}
                    addNotification={addNotification}
                    genAlert={genAlert}
                />
            </div>

            {chipDrawer && (
                <Drawer
                    open
                    onClose={() => setDetails(null)}
                    title={chipDrawer === 'webcam' ? 'Webcam' : 'Barcode scanner'}
                    actions={<Badge tone={DEVICE_LOOK[chipDrawer === 'webcam' ? webcamState : scannerState][1]}>{DEVICE_LOOK[chipDrawer === 'webcam' ? webcamState : scannerState][0]}</Badge>}
                >
                    {chipDrawer === 'webcam' && cam.devices.map((d) => (
                        <div key={d.deviceId || d.label} className={styles.deviceRow}>
                            <FiVideo size={16} /> <span>{d.label}</span>
                            {cam.ready && d.label === cam.label && <Badge tone="success">In use</Badge>}
                        </div>
                    ))}
                    {chipDrawer === 'scanner' && lastScanAt && (
                        <div className={styles.deviceRow}><FiCheckCircle size={16} /> <span>Last scan at {timeLabel(lastScanAt)}</span></div>
                    )}
                    {chipDrawer === 'scanner' && serialSupported() && (
                        <div style={{ marginTop: 10 }}>
                            {serial
                                ? <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => serial.close()}>Disconnect USB-COM scanner</button>
                                : <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={connectSerial}>Connect USB-COM scanner</button>}
                            {serialError && <div className={ui.notice} style={{ marginTop: 8 }}>{serialError}</div>}
                        </div>
                    )}
                    {DEVICE_HINT[chipDrawer][chipDrawer === 'webcam' ? webcamState : scannerState] && (
                        <div className={ui.notice} style={{ marginTop: 10 }}>{DEVICE_HINT[chipDrawer][chipDrawer === 'webcam' ? webcamState : scannerState]}</div>
                    )}
                </Drawer>
            )}

            {details === 'all' && (
                <Drawer open onClose={() => setDetails(null)} title="Connection details" subtitle="What this browser reports — for support.">
                    {[
                        ['Secure page (https)', typeof window !== 'undefined' && window.isSecureContext ? 'Yes' : 'No'],
                        ['Camera access', hasCameraApi ? (cam.error ? 'Error' : cam.ready ? 'Allowed' : 'Not open') : 'Not available'],
                        ['Camera in use', cam.ready ? cam.label || 'Yes' : '—'],
                        ['Cameras found', String(cam.devices.length)],
                        ['Recording format', cam.mime || 'Cannot record'],
                        ['Uploads to the CDN', cam.mime ? (webm ? 'No (WebM)' : 'Yes') : 'No'],
                        ['Scanner', `${serial ? 'USB-COM (serial)' : 'Keyboard (HID)'} · ${lastScanAt ? `working (last scan ${timeLabel(lastScanAt)})` : 'no scan yet'}${pageFocused ? '' : ' · page not focused'}`],
                        ['Packing videos', String(videos.filter((v) => v.kind === KIND_PACKING).length)],
                        ['RTO videos', String(videos.filter((v) => v.kind === KIND_RTO).length)],
                        ['Kept in this browser', String(videos.filter((v) => v.local !== false).length)],
                        ['Storage used', storage?.usage != null ? `${formatSize(storage.usage)}${storage.quota ? ` of ${formatSize(storage.quota)}` : ''}` : '—'],
                        ['Kept when disk is low', storage ? (storage.persisted ? 'Yes' : 'No — the browser may clear videos') : '—'],
                    ].map(([k, v]) => <div key={k} className={styles.kv}><span>{k}</span><strong>{v}</strong></div>)}
                    {cam.error && <div className={cx(ui.notice, ui.noticeWarn)} style={{ marginTop: 10 }}>{cam.error}</div>}
                </Drawer>
            )}
        </div>
    );
}

