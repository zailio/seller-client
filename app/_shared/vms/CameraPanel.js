'use client';

// The 16:9 camera window of VMS: a USB webcam (or the computer's own camera) with zoom
// when the webcam supports it. There is no record button: the screen starts and finishes
// recordings from scans (ref.start / ref.finish). The preview shows what the CDN burns
// into the uploaded video — the brand top-left (RTO videos: an orange "RTO" tag next
// to it), the date and time and the AWB bottom-left.
//
// Recorded with MediaRecorder at 1080p, no audio, MP4 (H.264) when the browser can — the
// CDN only takes MP4 / MOV. Same behaviour as ../sellers lib/vms/camera_panel.dart.
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { FiVideoOff, FiX, FiDownload, FiZoomIn, FiRefreshCw, FiVideo } from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './vms.module.css';
import { Spinner, cx } from '../ui/parts';
import { KIND_PACKING, KIND_RTO, VMS_BRAND, clockLabel, formatDuration, overlayClock, videoFileName } from './logic.js';

const CAMERA_KEY = 'aajteq-vms-camera';

// best first; the CDN only takes the mp4 ones
const MIME_CANDIDATES = [
    'video/mp4;codecs=avc1.640028',
    'video/mp4;codecs=avc1.4d0028',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=h264',
    'video/webm;codecs=vp9',
    'video/webm',
];

/** The format this browser records in ('' when it cannot record). */
export function recordingMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    if (typeof MediaRecorder.isTypeSupported !== 'function') return 'video/webm';
    return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

const baseMime = (m) => String(m || '').split(';')[0].trim() || 'video/webm';
const cleanLabel = (label, i) => String(label || '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim() || `Camera ${i + 1}`;

const readPref = () => { try { return localStorage.getItem(CAMERA_KEY) || ''; } catch (_) { return ''; } };
const writePref = (id) => { try { localStorage.setItem(CAMERA_KEY, id); } catch (_) { /* private mode */ } };

function cameraError(e) {
    switch (e?.name) {
        case 'NotAllowedError':
        case 'SecurityError':
            return 'Camera access is blocked. Allow the camera for this site (the icon in the address bar), then press Try again.';
        case 'NotFoundError':
        case 'OverconstrainedError':
            return 'No camera found. Plug a USB webcam into this computer.';
        case 'NotReadableError':
        case 'AbortError':
            return 'The camera is in use by another app or tab (Meet, Zoom, another VMS tab). Close it, then press Try again.';
        default:
            return `Could not open the camera${e?.message ? ` (${e.message})` : ''}.`;
    }
}

const download = (blob, fileName) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
};

/**
 * Props:
 *   ref           { start({ orderId, awb, clockStart, kind }) → Promise<bool>, finish() → Promise<clip|null>, cancel() }
 *                 clip = { blob, fileName, mime, recordedAt: Date, durationMs, size }
 *   onAutoSaved   (clip|null, reason) — the panel stopped a recording itself (camera
 *                 unplugged, screen left); reason 'camera' | 'left'
 *   onCancelled   () — the seller cancelled with ✕
 *   onStatus      ({ ready, devices, error, mime, label }) — for the device chips / details
 *   confirm       genAlert from the store (for "Cancel this recording?")
 */
export default function CameraPanel({ ref, onAutoSaved, onCancelled, onStatus, confirm }) {
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const recRef = useRef(null); // { recorder, chunks, start: Date, orderId, awb, kind, mime, done: Promise }
    const mountedRef = useRef(true);
    const genRef = useRef(0); // the latest open() wins (camera switches, StrictMode remounts)
    const cbRef = useRef({});
    cbRef.current = { onAutoSaved, onCancelled, onStatus };

    const [devices, setDevices] = useState([]);
    const [deviceId, setDeviceId] = useState('');
    const [opening, setOpening] = useState(false);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');
    const [zoom, setZoom] = useState(null); // { min, max, step, value }
    const [rec, setRec] = useState(null); // { start: Date, clockStart, orderId, awb, kind }
    const [saving, setSaving] = useState(false);
    const [last, setLast] = useState(null); // last clip, for Download
    const [, setTick] = useState(0);
    const [mime] = useState(() => (typeof window === 'undefined' ? '' : recordingMime()));

    // the clock in the preview and the REC timer
    useEffect(() => {
        const t = setInterval(() => setTick((n) => n + 1), 1000);
        return () => clearInterval(t);
    }, []);

    const label = devices.find((d) => d.deviceId === deviceId)?.label || '';
    useEffect(() => {
        cbRef.current.onStatus?.({ ready, devices, error, mime, label });
    }, [ready, devices, error, mime, label]);

    const listCameras = useCallback(async () => {
        try {
            const all = await navigator.mediaDevices.enumerateDevices();
            const cams = all.filter((d) => d.kind === 'videoinput').map((d, i) => ({ deviceId: d.deviceId, label: cleanLabel(d.label, i) }));
            if (mountedRef.current) setDevices(cams);
            return cams;
        } catch (_) {
            return [];
        }
    }, []);

    const stopStream = useCallback(() => {
        streamRef.current?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
        streamRef.current = null;
        if (videoRef.current) videoRef.current.srcObject = null;
        if (mountedRef.current) { setReady(false); setZoom(null); }
    }, []);

    /* ───────── recording ───────── */

    // Stops the recorder and resolves the clip (null when nothing was recorded).
    const stopRecorder = useCallback(() => {
        const r = recRef.current;
        if (!r) return Promise.resolve(null);
        recRef.current = null;
        if (mountedRef.current) setRec(null);
        if (r.recorder.state !== 'inactive') {
            try { r.recorder.stop(); } catch (_) { /* already stopped */ }
        }
        return r.done.then((blob) => {
            if (!blob || !blob.size) return null;
            const ext = baseMime(r.mime) === 'video/mp4' ? 'mp4' : 'webm';
            return {
                blob,
                fileName: videoFileName(r.orderId, r.awb, r.start, ext, r.kind),
                mime: baseMime(r.mime),
                recordedAt: r.start,
                durationMs: Date.now() - r.start.getTime(),
                size: blob.size,
            };
        });
    }, []);

    const autoSave = useCallback(async (reason) => {
        if (!recRef.current) return;
        if (mountedRef.current) setSaving(true);
        const clip = await stopRecorder();
        if (mountedRef.current) { setSaving(false); if (clip) setLast(clip); }
        cbRef.current.onAutoSaved?.(clip, reason);
    }, [stopRecorder]);

    /* ───────── camera ───────── */

    const open = useCallback(async (wanted) => {
        if (!navigator.mediaDevices?.getUserMedia) {
            setError(window.isSecureContext ? 'This browser cannot use a camera.' : 'The camera needs a secure (https) page.');
            return;
        }
        const gen = ++genRef.current;
        setOpening(true);
        stopStream();
        const video = { width: { ideal: 1920 }, height: { ideal: 1080 }, aspectRatio: { ideal: 16 / 9 }, frameRate: { ideal: 30 } };
        let stream = null;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...video, ...(wanted ? { deviceId: { exact: wanted } } : {}) } });
        } catch (e) {
            // the saved camera is gone: take any camera
            if (wanted && (e?.name === 'OverconstrainedError' || e?.name === 'NotFoundError')) {
                try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video }); } catch (e2) { e = e2; } // eslint-disable-line no-ex-assign
            }
            if (!stream) {
                if (gen !== genRef.current) return;
                if (mountedRef.current) { setError(cameraError(e)); setOpening(false); }
                await listCameras();
                return;
            }
        }
        if (!mountedRef.current || gen !== genRef.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        const id = track?.getSettings?.().deviceId || wanted || '';
        setDeviceId(id);
        if (id) writePref(id);
        // unplugged while open: save what was filmed
        if (track) {
            track.onended = () => {
                autoSave('camera');
                stopStream();
                if (mountedRef.current) setError('The camera was disconnected. Plug it in again, then press Try again.');
                listCameras();
            };
        }
        const caps = track?.getCapabilities?.() || {};
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
            setZoom({ min: caps.zoom.min, max: caps.zoom.max, step: caps.zoom.step || 0.1, value: track.getSettings().zoom ?? caps.zoom.min });
        }
        if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play?.().catch(() => { /* autoplay of a muted stream is allowed */ });
        }
        setError('');
        setReady(true);
        setOpening(false);
        await listCameras(); // labels show only after the permission
    }, [autoSave, listCameras, stopStream]);

    useEffect(() => {
        mountedRef.current = true;
        open(readPref());
        const onChange = async () => {
            const cams = await listCameras();
            // a webcam was plugged in while none was open
            if (!streamRef.current && cams.length && mountedRef.current) open(readPref());
        };
        navigator.mediaDevices?.addEventListener?.('devicechange', onChange);
        return () => {
            mountedRef.current = false;
            genRef.current += 1;
            navigator.mediaDevices?.removeEventListener?.('devicechange', onChange);
            // left VMS while recording: keep the video, then let go of the camera
            if (recRef.current) {
                const stream = streamRef.current;
                streamRef.current = null;
                autoSave('left').finally(() => stream?.getTracks().forEach((t) => t.stop()));
            } else {
                streamRef.current?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
                streamRef.current = null;
            }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const choose = (id) => {
        if (recRef.current || id === deviceId) return; // locked while recording
        writePref(id);
        open(id);
    };

    const setZoomLevel = async (v) => {
        const track = streamRef.current?.getVideoTracks()[0];
        setZoom((z) => (z ? { ...z, value: v } : z));
        try { await track?.applyConstraints({ advanced: [{ zoom: v }] }); } catch (_) { /* not supported */ }
    };

    useImperativeHandle(ref, () => ({
        /** False when the camera is not ready (or already recording). */
        async start({ orderId, awb, clockStart, kind = KIND_PACKING } = {}) {
            const stream = streamRef.current;
            if (!stream || !stream.active || recRef.current || saving || !mime) return false;
            let recorder;
            try {
                recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
            } catch (_) {
                try { recorder = new MediaRecorder(stream); } catch (e) { setError(`Recording is not possible here (${e.message}).`); return false; }
            }
            const chunks = [];
            const done = new Promise((resolve) => {
                recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
                recorder.onstop = () => resolve(new Blob(chunks, { type: baseMime(recorder.mimeType || mime) }));
                recorder.onerror = () => resolve(chunks.length ? new Blob(chunks, { type: baseMime(recorder.mimeType || mime) }) : null);
            });
            const start = new Date();
            try {
                recorder.start(1000); // a chunk every second: a crash loses at most a second
            } catch (e) {
                setError(`Recording could not start (${e.message}).`);
                return false;
            }
            recRef.current = { recorder, chunks, start, orderId, awb, kind, mime: recorder.mimeType || mime, done };
            setRec({ start, clockStart: clockStart || null, orderId, awb, kind });
            return true;
        },
        /** Stops and keeps the recording as it is (no re-encoding). */
        async finish() {
            if (!recRef.current) return null;
            setSaving(true);
            const clip = await stopRecorder();
            if (mountedRef.current) { setSaving(false); if (clip) setLast(clip); }
            return clip;
        },
        /** Stops and throws the recording away. */
        async cancel() {
            await stopRecorder();
        },
        get recording() { return Boolean(recRef.current); },
    }), [mime, saving, stopRecorder]);

    const askCancel = () => {
        const go = async () => {
            await stopRecorder();
            cbRef.current.onCancelled?.();
        };
        if (!confirm) { go(); return; }
        confirm({
            title: 'Cancel this recording?',
            message: `The ${recRef.current?.kind === KIND_RTO ? 'RTO ' : ''}video of this order is thrown away.`,
            confirmText: 'Cancel recording',
            cancelText: 'Keep recording',
            onConfirm: go,
        });
    };

    const now = new Date();
    const clock = rec ? overlayClock(rec.clockStart, rec.start, now) : now;
    const ids = rec ? [rec.awb && `AWB ${rec.awb}`, rec.orderId && `Order #${rec.orderId}`].filter(Boolean).join('   ') : '';

    return (
        <div>
            <div className={styles.cameraBox}>
                <video ref={videoRef} className={styles.preview} autoPlay muted playsInline hidden={!ready} />

                {!ready && (
                    <div className={styles.noCamera}>
                        {opening ? <Spinner size={26} /> : (
                            <>
                                <FiVideoOff size={30} aria-hidden="true" />
                                <strong>{error || 'No webcam connected'}</strong>
                                {!error && <span>Plug a USB webcam into this computer. A webcam on a hub may need a powered hub.</span>}
                                <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => open(readPref())}>
                                    <FiRefreshCw size={14} /> Try again
                                </button>
                            </>
                        )}
                    </div>
                )}

                {/* what is burned into the video: brand, clock, AWB */}
                {ready && (
                    <>
                        <span className={styles.ovTopLeft}>
                            <span className={cx(styles.ovBox, styles.ovBrand)}>{VMS_BRAND}</span>
                            {rec?.kind === KIND_RTO && <span className={cx(styles.ovBox, styles.ovBrand, styles.ovRto)}>RTO</span>}
                        </span>
                        <div className={styles.ovBottom}>
                            <span className={styles.ovBox}>{clockLabel(clock)}</span>
                            {ids && <span className={styles.ovBox}>{ids}</span>}
                        </div>
                    </>
                )}

                <div className={styles.ovTopRight}>
                    {rec ? (
                        <>
                            <span className={styles.recBadge}>● {rec.kind === KIND_RTO ? 'RTO' : 'REC'} {formatDuration(now - rec.start)}</span>
                            <button type="button" className={styles.roundBtn} onClick={askCancel} title="Cancel recording" aria-label="Cancel recording">
                                <FiX size={16} />
                            </button>
                        </>
                    ) : devices.length > 0 && (
                        <label className={styles.sourcePill}>
                            <FiVideo size={14} aria-hidden="true" />
                            <select value={deviceId} onChange={(e) => choose(e.target.value)} aria-label="Camera">
                                {!devices.some((d) => d.deviceId === deviceId) && <option value="">Choose a camera</option>}
                                {devices.map((d) => <option key={d.deviceId || d.label} value={d.deviceId}>{d.label}</option>)}
                            </select>
                        </label>
                    )}
                </div>

                {ready && zoom && (
                    <label className={styles.zoom}>
                        <FiZoomIn size={14} aria-hidden="true" />
                        <input type="range" min={zoom.min} max={zoom.max} step={zoom.step} value={zoom.value} onChange={(e) => setZoomLevel(Number(e.target.value))} aria-label="Zoom" />
                        <span>{Number(zoom.value).toFixed(1)}×</span>
                    </label>
                )}

                {saving && (
                    <div className={styles.savingVeil}><Spinner size={22} /> Saving video…</div>
                )}
            </div>

            {last && !rec && (
                <div className={styles.lastRow}>
                    <span className={ui.mutedText} title={last.fileName}>{last.fileName}</span>
                    <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => download(last.blob, last.fileName)}>
                        <FiDownload size={14} /> Download
                    </button>
                </div>
            )}
        </div>
    );
}

export { download as downloadBlob };
