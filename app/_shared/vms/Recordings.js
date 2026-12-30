'use client';

// Every packing video in this browser (VMS → Recordings), newest first, with its upload
// state. One video per order: re-recording replaced the older one.
// Same screen as ../sellers lib/vms/recordings.dart.
import { useEffect, useState } from 'react';
import { FiFilm, FiPlayCircle, FiCopy, FiExternalLink, FiUploadCloud, FiDownload, FiTrash2, FiCircle, FiRefreshCw } from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './vms.module.css';
import { Badge, Drawer, Empty, cx } from '../ui/parts';
import { UPLOAD, clockLabel, formatDuration, formatSize, plural, shortStamp, uploadLook } from './logic.js';
import { downloadBlob } from './CameraPanel';

function VideoRow({ v, onOpen }) {
    const [label, tone] = uploadLook(v);
    return (
        <button type="button" className={styles.videoRow} onClick={onOpen}>
            <span className={styles.videoThumb} aria-hidden="true">
                <FiPlayCircle size={22} />
                <span>{formatDuration(v.durationMs)}</span>
            </span>
            <span className={styles.videoText}>
                <span className={ui.cellTitle}>Order #{v.orderId}</span>
                {v.awb && <span className={ui.cellSub}>AWB {v.awb}</span>}
                <span className={ui.cellSub}>{shortStamp(new Date(v.recordedAt))} · {formatDuration(v.durationMs)} · {formatSize(v.size)}</span>
                <span className={styles.rowBadge}><Badge tone={tone}>{label}</Badge></span>
                {v.state === UPLOAD.uploading && (
                    <span className={styles.progress} role="progressbar" aria-valuenow={Math.round((v.progress || 0) * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <span style={{ width: `${Math.round((v.progress || 0) * 100)}%` }} />
                    </span>
                )}
            </span>
        </button>
    );
}

function Kv({ k, v }) {
    return <div className={styles.kv}><span>{k}</span><strong>{v}</strong></div>;
}

function VideoDrawer({ v, library, uploader, canRecordAgain, highlight, onRecordAgain, onClose, addNotification, genAlert }) {
    const [src, setSrc] = useState(null);
    const [playError, setPlayError] = useState('');

    useEffect(() => {
        let url = null;
        let live = true;
        library.blob(v.key).then((blob) => {
            if (!live) return;
            if (!blob) { setPlayError('The file is missing in this browser.'); return; }
            url = URL.createObjectURL(blob);
            setSrc(url);
        }).catch(() => live && setPlayError('This video cannot be played.'));
        return () => { live = false; if (url) URL.revokeObjectURL(url); };
    }, [library, v.key]);

    const [label, tone] = uploadLook(v);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(v.url);
            addNotification?.({ h2: 'Copied', desc: 'Video link copied.', tag: 'done' });
        } catch (_) {
            addNotification?.({ h2: 'Could not copy', desc: v.url, tag: 'error' });
        }
    };

    const save = async () => {
        const blob = await library.blob(v.key).catch(() => null);
        if (blob) downloadBlob(blob, v.fileName);
    };

    const remove = () => {
        const go = async () => { await library.remove(v); onClose(); };
        genAlert({
            title: 'Delete from this browser?',
            message: v.state === UPLOAD.done ? `The CDN copy stays at ${v.url}.` : 'It has not been uploaded yet — it will be gone for good.',
            confirmText: 'Delete',
            cancelText: 'Keep',
            onConfirm: go,
        });
    };

    return (
        <Drawer open onClose={onClose} title={`Order #${v.orderId}`} subtitle={[v.customerName, v.productTitle].filter(Boolean).join(' · ') || undefined}>
            {highlight && (
                <div className={ui.notice} style={{ marginBottom: 12 }}>This order already has a packing video. Press “Record again” to replace it.</div>
            )}
            <div className={styles.playerBox}>
                {src ? (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <video src={src} controls playsInline className={styles.player} onError={() => setPlayError('This video cannot be played in this browser.')} />
                ) : (
                    <span className={styles.playerMsg}>{playError || 'Loading…'}</span>
                )}
                {src && playError && <span className={styles.playerMsg}>{playError}</span>}
            </div>

            <div style={{ marginTop: 12 }}>
                <Kv k="AWB" v={v.awb || '—'} />
                <Kv k="Recorded" v={clockLabel(new Date(v.recordedAt))} />
                {v.serverStart && <Kv k="Video clock starts" v={clockLabel(new Date(v.serverStart))} />}
                <Kv k="Length" v={formatDuration(v.durationMs)} />
                <Kv k="Size" v={formatSize(v.size)} />
                <Kv k="File" v={v.fileName} />
                <div className={styles.kv}><span>Upload</span><Badge tone={tone}>{label}</Badge></div>
            </div>

            {v.state === UPLOAD.uploading && (
                <span className={styles.progress}><span style={{ width: `${Math.round((v.progress || 0) * 100)}%` }} /></span>
            )}
            {v.error && v.state !== UPLOAD.done && <div className={cx(ui.notice, ui.noticeWarn)} style={{ marginTop: 10 }}>{v.error}</div>}

            {v.url && v.state === UPLOAD.done && (
                <div className={styles.linkCard}>
                    <a href={v.url} target="_blank" rel="noreferrer" className={styles.link}>{v.url}</a>
                    <button type="button" className={ui.iconBtn} onClick={copy} title="Copy link" aria-label="Copy link"><FiCopy size={16} /></button>
                    <a href={v.url} target="_blank" rel="noreferrer" className={ui.iconBtn} title="Open" aria-label="Open"><FiExternalLink size={16} /></a>
                </div>
            )}

            <div className={styles.actions}>
                {canRecordAgain && (
                    <button type="button" className={cx(ui.btn, ui.btnPrimary)} onClick={onRecordAgain}><FiCircle size={14} /> Record again</button>
                )}
                {(v.state === UPLOAD.failed || v.state === UPLOAD.unavailable) && (
                    <button type="button" className={cx(ui.btn, !canRecordAgain && ui.btnPrimary)} onClick={() => uploader.retry(v)}><FiUploadCloud size={14} /> Upload now</button>
                )}
                <button type="button" className={ui.btn} onClick={save}><FiDownload size={14} /> Download</button>
                <button type="button" className={cx(ui.btn, ui.btnDanger)} onClick={remove}><FiTrash2 size={14} /> Delete</button>
            </div>
        </Drawer>
    );
}

/**
 * Props: videos (the owner's list), library, uploader, openKey / setOpenKey (the drawer),
 * highlightOrder (opened by scanning that order), canRecordAgain, onRecordAgain(orderId).
 */
export default function Recordings({ videos, library, uploader, openKey, setOpenKey, highlightOrder, canRecordAgain, onRecordAgain, addNotification, genAlert }) {
    const waiting = videos.filter((v) => v.state === UPLOAD.waiting || v.state === UPLOAD.failed || v.state === UPLOAD.uploading).length;
    const open = openKey ? videos.find((v) => v.key === openKey) : null;

    const refresh = async () => {
        await library.load({ force: true });
        uploader.uploadPending();
    };

    return (
        <div className={ui.panel}>
            <div className={ui.toolbar}>
                <span className={ui.mutedText}>
                    {videos.length ? `${plural(videos.length, 'video')} in this browser${waiting ? ` · ${waiting} to upload` : ''}` : 'Packing videos'}
                </span>
                <div style={{ flex: 1 }} />
                <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={refresh}><FiRefreshCw size={14} /> Refresh</button>
            </div>
            {!videos.length ? (
                <Empty icon={FiFilm} title="No packing videos yet">
                    Scan an order in VMS to record one. Videos are kept in this browser and sent to the CDN.
                </Empty>
            ) : (
                <div className={styles.videoList}>
                    {videos.map((v) => <VideoRow key={v.key} v={v} onOpen={() => setOpenKey(v.key)} />)}
                </div>
            )}
            {open && (
                <VideoDrawer
                    v={open}
                    library={library}
                    uploader={uploader}
                    canRecordAgain={canRecordAgain}
                    highlight={highlightOrder === open.orderId}
                    onRecordAgain={() => { setOpenKey(null); onRecordAgain(open.orderId); }}
                    onClose={() => setOpenKey(null)}
                    addNotification={addNotification}
                    genAlert={genAlert}
                />
            )}
        </div>
    );
}
