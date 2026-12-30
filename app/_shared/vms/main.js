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
//   an order that already has a video in this browser → opened in Recordings
//                  ("Record again" there records a new one that replaces it)
//
// Videos stay in this browser (IndexedDB) and go to the CDN with the per-order upload
// token from POST /seller/sales/order (vms_upload). Contract: ./library.js.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { FiVideo, FiFilm, FiCpu, FiCheckCircle, FiAlertTriangle, FiSearch, FiInfo } from 'react-icons/fi';
import { MdQrCodeScanner } from 'react-icons/md';
import ui from '../ui/ui.module.css';
import styles from './vms.module.css';
import { Badge, Drawer, Spinner, Thumb, cx } from '../ui/parts';
import { dateTime } from '../ui/format';
import { sellerPost } from '../../../utils/sellerApi';
import CameraPanel from './CameraPanel';
import Recordings from './Recordings';
import { vmsStore, uploadableMime } from './library.js';
import { createScanCapture } from './scanner.js';
import {
    MATCH_FINISH, MATCH_REPEAT, UPLOAD, createSession, digits, formatSize, isOrderIdCode, lookupScan, scanInfo, timeLabel,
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
};

const DEVICE_HINT = {
    webcam: {
        missing: 'Plug a USB (UVC) webcam into this computer. Webcams that need their own power may need a powered USB hub.',
        blocked: 'The browser is not letting this page use the camera. Allow it from the camera icon in the address bar, then press Try again under the preview.',
        unsupported: 'This browser cannot use a camera here. Use Chrome or Edge on an https page.',
    },
    scanner: {
        unverified: 'Browsers do not say which keyboards are plugged in, so the scanner shows as working after its first scan. Set the scanner to USB keyboard (HID) mode with Enter after each code — see its manual. Click anywhere on this page first so it has the keyboard focus.',
    },
};

/* ───────────── the small card with the last scan only ───────────── */

const NOTE_CLASS = { info: styles.noteInfo, success: styles.noteSuccess, warning: styles.noteWarning, danger: styles.noteDanger, neutral: styles.noteNeutral };

function LastScanCard({ scan }) {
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
    return (
        <div className={cx(ui.panel, styles.scanCard)}>
            <div className={styles.scanRow}>
                {scan.loading ? <span className={styles.scanIcon}><Spinner size={20} /></span>
                    : scan.error ? <span className={cx(styles.scanIcon, styles.scanIconError)}><FiAlertTriangle size={20} /></span>
                        : <Thumb src={info.image} />}
                <div style={{ minWidth: 0 }}>
                    <span className={ui.cellTitle}>{scan.loading ? `Looking up ${scan.code}…` : scan.error ? scan.code : info.customerName}</span>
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
            {scan.note && <div className={cx(styles.note, NOTE_CLASS[scan.noteTone || 'info'])}>{scan.note}</div>}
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
    const [highlightOrder, setHighlightOrder] = useState(null);
    const [details, setDetails] = useState(null); // 'webcam' | 'scanner' | 'all'
    const [manual, setManual] = useState('');
    const [recording, setRecording] = useState(false);
    const [storage, setStorage] = useState(null);

    const sessionRef = useRef(null); // the packing video being recorded
    const lookingUp = useRef(false);
    const mounted = useRef(true);
    const notifyRef = useRef(addNotification);
    notifyRef.current = addNotification;

    const setLast = (r) => { if (mounted.current) setLastState(r); };
    const setSession = (s) => { sessionRef.current = s; if (mounted.current) setRecording(Boolean(s)); };

    const post = useCallback((path, body) => sellerPost(path, { session_id: session, ...body }, auth), [auth, session]);

    // this account's videos; the ones not sent yet (offline, tab closed) go out now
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
        const meta = {
            key: `${clip.fileName}#${Math.random().toString(36).slice(2, 8)}`,
            owner,
            orderId: s.orderId,
            awb: s.trackingId,
            cdnId: info.vmsCdnId,
            serverStart: info.vmsStarted ? info.vmsStarted.toISOString() : null,
            recordedAt: clip.recordedAt.toISOString(),
            durationMs: clip.durationMs,
            size: clip.size,
            mime: clip.mime,
            fileName: clip.fileName,
            productTitle: info.productTitle || null,
            customerName: s.start.order ? info.customerName : null,
            ticket: info.vmsUpload,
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

    const startFrom = async (done) => {
        const next = createSession(done, new Date());
        const started = Boolean(camera.current) && await camera.current.start({
            orderId: next.orderId,
            awb: next.trackingId,
            clockStart: next.info.vmsStarted,
        });
        if (started) setSession(next);
        // re-recording: the earlier video is replaced once this one is saved
        const again = started && library.byOrder(next.orderId) != null;
        setLast({
            ...done,
            note: started
                ? `● Recording — scan the ${next.finishLabel} barcode to finish.${again ? ' This replaces the earlier video of this order.' : ''}`
                : cam.mime ? 'Camera not ready. Choose a camera, then scan again.' : 'This browser cannot record video. Use Chrome, Edge or Safari.',
            noteTone: started ? 'danger' : 'warning',
        });
    };

    const finish = async (code, at, s) => {
        setSession(null);
        const shown = { code, scannedAt: at, order: s.start.order };
        setLast({ ...shown, note: 'Saving the video…', noteTone: 'info' });
        const clip = await camera.current?.finish();
        const saved = clip ? await keep(s, clip) : null;
        setLast({
            ...shown,
            note: !saved ? 'The video could not be saved.'
                : `Video saved: ${saved.fileName}${uploader.canUpload(saved) ? ' · uploading to the CDN' : ''}`,
            noteTone: saved ? 'success' : 'danger',
        });
    };

    // the panel stopped by itself: camera unplugged, or VMS left while recording
    const onAutoSaved = async (clip, reason) => {
        const s = sessionRef.current;
        setSession(null);
        if (!s) return;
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

    /** The browser's video of the order [code] points to (Order ID or AWB). */
    const localVideoFor = (code) => {
        const c = code.trim();
        if (isOrderIdCode(c)) return library.byOrder(digits(c));
        return library.list().find((v) => v.awb && v.awb.toUpperCase() === c.toUpperCase()) || null;
    };

    const showRecordings = (orderId) => {
        const v = orderId ? library.byOrder(orderId) : null;
        setHighlightOrder(orderId || null);
        setOpenKey(v ? v.key : null);
        setTab('recordings');
    };

    const openExisting = (v, scan) => {
        setLast({ ...scan, note: 'This order already has a video — opened in Recordings.', noteTone: 'info' });
        showRecordings(v.orderId);
    };

    /** "Record again": the same packing lookup as a scan, then a recording that replaces the earlier video once saved. */
    const recordAgain = async (orderId) => {
        if (sessionRef.current) return;
        setTab('scan');
        const r = { code: orderId, scannedAt: new Date(), loading: true };
        setLast(r);
        const done = await lookupScan(post, r);
        if (!done.order) { setLast(done); return; }
        await startFrom(done);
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
                setLast({ code, scannedAt: at, order: s.start.order, note: `Recording — scan the ${s.finishLabel} barcode of this order to finish.`, noteTone: 'warning' });
            } else {
                setLast({ code, scannedAt: at, error: `Not order #${s.orderId}. Still recording it — scan its ${s.finishLabel} barcode to finish.` });
            }
            return;
        }

        if (lookingUp.current) return;
        lookingUp.current = true;
        try {
            // already recorded in this browser (works offline): show that video
            await library.load();
            const local = localVideoFor(code);
            if (local) { openExisting(local, { code, scannedAt: at }); return; }
            const r = { code, scannedAt: at, loading: true };
            setLast(r);
            const done = await lookupScan(post, r);
            if (!mounted.current) return;
            if (!done.order) { setLast(done); return; }
            // e.g. an AWB scan of an order whose video was saved without its AWB
            const existing = library.byOrder(scanInfo(done).orderId || '');
            if (existing) { openExisting(existing, done); return; }
            await startFrom(done);
        } finally {
            lookingUp.current = false;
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
    const scannerState = lastScanAt ? 'working' : 'unverified';
    const webm = cam.mime && !uploadableMime(cam.mime);

    const chipDrawer = details && details !== 'all' ? details : null;

    return (
        <div className={ui.page}>
            <div className={ui.header}>
                <div>
                    <h1 className={ui.title}>VMS</h1>
                    <p className={ui.subtitle}>Packing videos: scan the label, pack on camera, scan the other barcode to finish. Each video goes to the CDN with the time and AWB burned in.</p>
                </div>
                <div className={ui.headerActions}>
                    <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => setDetails('all')}><FiCpu size={14} /> Connection details</button>
                </div>
            </div>

            <div className={ui.tabs} role="tablist">
                {TABS.map((t) => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} className={cx(ui.tab, tab === t.id && ui.tabActive)} onClick={() => { if (t.id === 'recordings') showRecordings(null); else setTab(t.id); }}>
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
                    <LastScanCard scan={last} />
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
                            Keep this tab open while uploading.
                        </span>
                    </div>
                </div>
            </div>

            <div hidden={tab !== 'recordings'}>
                <Recordings
                    videos={videos}
                    library={library}
                    uploader={uploader}
                    openKey={openKey}
                    setOpenKey={setOpenKey}
                    highlightOrder={highlightOrder}
                    canRecordAgain={!recording}
                    onRecordAgain={recordAgain}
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
                        ['Scanner', lastScanAt ? `Working (last scan ${timeLabel(lastScanAt)})` : 'No scan yet'],
                        ['Videos in this browser', String(videos.length)],
                        ['Storage used', storage?.usage != null ? `${formatSize(storage.usage)}${storage.quota ? ` of ${formatSize(storage.quota)}` : ''}` : '—'],
                        ['Kept when disk is low', storage ? (storage.persisted ? 'Yes' : 'No — the browser may clear videos') : '—'],
                    ].map(([k, v]) => <div key={k} className={styles.kv}><span>{k}</span><strong>{v}</strong></div>)}
                    {cam.error && <div className={cx(ui.notice, ui.noticeWarn)} style={{ marginTop: 10 }}>{cam.error}</div>}
                </Drawer>
            )}
        </div>
    );
}

