'use client';

// Every VMS video (VMS → Recordings), newest first, with its upload state, in two tabs:
// Packing and RTO. One video per order and tab: re-recording replaced the older one.
// Uploaded videos come from the server (POST /seller/vms/list — every computer and
// phone), merged with the ones still in this browser; once on the CDN they play from there.
// Same screen as ../sellers lib/vms/recordings.dart.
import { useCallback, useEffect, useRef, useState } from 'react';
import { FiFilm, FiPlayCircle, FiCopy, FiExternalLink, FiUploadCloud, FiDownload, FiTrash2, FiCircle, FiRefreshCw, FiPackage, FiCornerDownLeft } from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './vms.module.css';
import { Badge, Drawer, Empty, Spinner, cx } from '../ui/parts';
import { KINDS, KIND_RTO, UPLOAD, clockLabel, formatDuration, formatSize, kindInfo, plural, shortStamp, uploadLook } from './logic.js';
import { playsFromCdn, remotePage } from './library.js';
import { downloadBlob } from './CameraPanel';

const KIND_ICON = { packing: FiPackage, rto: FiCornerDownLeft };
const title = (v) => `${v.kind === KIND_RTO ? 'RTO · ' : ''}Order #${v.orderId}`;

function VideoRow({ v, onOpen }) {
    const [label, tone] = uploadLook(v);
    return (
        <button type="button" className={styles.videoRow} onClick={onOpen}>
            <span className={styles.videoThumb} aria-hidden="true">
                <FiPlayCircle size={22} />
                <span>{formatDuration(v.durationMs)}</span>
            </span>
            <span className={styles.videoText}>
                <span className={ui.cellTitle}>{title(v)}</span>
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
    const cdn = playsFromCdn(v);

    // the browser copy while there is one, else straight from the CDN
    useEffect(() => {
        let url = null;
        let live = true;
        setPlayError('');
        if (cdn) {
            setSrc(v.url);
            return undefined;
        }
        setSrc(null);
        library.blob(v.key).then((blob) => {
            if (!live) return;
            if (blob) { url = URL.createObjectURL(blob); setSrc(url); return; }
            if (v.url) setSrc(v.url);
            else setPlayError('This video is not in this browser or on the CDN.');
        }).catch(() => live && setPlayError('This video cannot be played.'));
        return () => { live = false; if (url) URL.revokeObjectURL(url); };
    }, [library, v.key, v.url, cdn]);

    const [label, tone] = uploadLook(v);
    const what = v.kind === KIND_RTO ? 'RTO' : 'Packing';

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(v.url);
            addNotification?.({ h2: 'Copied', desc: 'Video link copied.', tag: 'done' });
        } catch (_) {
            addNotification?.({ h2: 'Could not copy', desc: v.url, tag: 'error' });
        }
    };

    const save = async () => {
        const blob = cdn ? null : await library.blob(v.key).catch(() => null);
        if (blob) downloadBlob(blob, v.fileName);
        else if (v.url) window.open(v.url, '_blank', 'noopener');
    };

    // only a video not on the CDN yet can be deleted; uploaded ones live on the CDN
    const remove = () => {
        const go = async () => { await library.remove(v); onClose(); };
        genAlert({
            title: 'Delete from this browser?',
            message: 'It has not been uploaded yet — it will be gone for good.',
            confirmText: 'Delete',
            cancelText: 'Keep',
            onConfirm: go,
        });
    };

    return (
        <Drawer open onClose={onClose} title={title(v)} subtitle={[v.customerName, v.productTitle].filter(Boolean).join(' · ') || undefined}>
            {highlight && (
                <div className={ui.notice} style={{ marginBottom: 12 }}>
                    This order already has {v.kind === KIND_RTO ? 'an RTO' : 'a packing'} video. Press “Record again” to replace it.
                </div>
            )}
            <div className={styles.playerBox}>
                {src ? (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <video
                        key={src}
                        src={src}
                        controls
                        playsInline
                        preload="metadata"
                        className={styles.player}
                        onError={() => setPlayError(cdn ? 'Could not load the video from the CDN. Check the connection.' : 'This video cannot be played in this browser.')}
                    />
                ) : (
                    <span className={styles.playerMsg}>{playError || 'Loading…'}</span>
                )}
                {src && playError && <span className={styles.playerMsg}>{playError}</span>}
            </div>

            <div className={styles.actions}>
                {canRecordAgain && (
                    <button type="button" className={cx(ui.btn, ui.btnPrimary)} onClick={onRecordAgain}><FiCircle size={14} /> Record again</button>
                )}
                {(v.state === UPLOAD.failed || v.state === UPLOAD.unavailable) && (
                    <button type="button" className={cx(ui.btn, !canRecordAgain && ui.btnPrimary)} onClick={() => uploader.retry(v)}><FiUploadCloud size={14} /> Upload now</button>
                )}
                <button type="button" className={ui.btn} onClick={save}>{cdn ? <><FiExternalLink size={14} /> Open</> : <><FiDownload size={14} /> Download</>}</button>
                {v.state !== UPLOAD.done && (
                    <button type="button" className={cx(ui.btn, ui.btnDanger)} onClick={remove}><FiTrash2 size={14} /> Delete</button>
                )}
            </div>

            <div style={{ marginTop: 12 }}>
                <Kv k="Video" v={what} />
                <Kv k="AWB" v={v.awb || '—'} />
                <Kv k="Recorded" v={clockLabel(new Date(v.recordedAt))} />
                {v.serverStart && <Kv k="Video clock starts" v={clockLabel(new Date(v.serverStart))} />}
                <Kv k="Length" v={formatDuration(v.durationMs)} />
                <Kv k="Size" v={formatSize(v.size)} />
                {!cdn && <Kv k="File" v={v.fileName} />}
                <Kv k="Plays from" v={cdn ? 'CDN' : 'This browser'} />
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
        </Drawer>
    );
}

const freshPaging = () => ({ page: 0, totalPages: 1, loading: false, error: '', live: true });

/**
 * Props: videos (the owner's list, both kinds), library, uploader, post (sellerPost-like),
 * owner, active (the tab is shown), kind / setKind (Packing | RTO tab), openKey /
 * setOpenKey (the drawer), highlight ({ orderId, kind } opened from the scan report),
 * canRecordAgain, onRecordAgain(video).
 */
export default function Recordings({
    videos, library, uploader, post, owner, active, kind, setKind, openKey, setOpenKey, highlight, canRecordAgain, onRecordAgain, addNotification, genAlert,
}) {
    const [paging, setPaging] = useState(() => ({ packing: freshPaging(), rto: freshPaging() }));
    const pagingRef = useRef(paging);
    pagingRef.current = paging;

    // a new account: its own server list
    useEffect(() => { setPaging({ packing: freshPaging(), rto: freshPaging() }); }, [owner]);

    const patch = (k, change) => setPaging((p) => ({ ...p, [k]: { ...p[k], ...change } }));

    /** Uploaded videos of `k` from the server, merged with this browser's. */
    const loadRemote = useCallback(async (k, { reset = false } = {}) => {
        const p = pagingRef.current[k];
        if (!post || p.loading || (!p.live && !reset)) return;
        if (!reset && p.page >= p.totalPages) return;
        patch(k, { loading: true, error: '', live: true });
        try {
            const r = await remotePage(post, reset ? 1 : p.page + 1, { kind: k, owner });
            if (!r) { patch(k, { loading: false, live: false }); return; }
            await library.mergeRemote(r.videos);
            patch(k, { loading: false, page: r.page, totalPages: r.totalPages });
        } catch (e) {
            patch(k, { loading: false, error: e.message });
        }
    }, [post, owner, library]);

    // first visit of a tab: its uploaded videos from the server
    useEffect(() => {
        if (active && paging[kind].page === 0 && paging[kind].live && !paging[kind].loading && !paging[kind].error) loadRemote(kind, { reset: true });
    }, [active, kind, paging, loadRemote]);

    const list = videos.filter((v) => v.kind === kind);
    const counts = Object.fromEntries(KINDS.map((k) => [k, videos.filter((v) => v.kind === k).length]));
    const rto = kind === KIND_RTO;
    const p = paging[kind];
    const waiting = list.filter((v) => v.state === UPLOAD.waiting || v.state === UPLOAD.failed || v.state === UPLOAD.uploading).length;
    const open = openKey ? videos.find((v) => v.key === openKey) : null;

    const refresh = async () => {
        await library.load({ force: true });
        uploader.uploadPending();
        await loadRemote(kind, { reset: true });
    };

    return (
        <div className={ui.panel}>
            <div className={ui.toolbar}>
                <div className={styles.kindTabs} role="tablist" aria-label="Video type">
                    {KINDS.map((k) => {
                        const Icon = KIND_ICON[k];
                        return (
                            <button key={k} type="button" role="tab" aria-selected={kind === k} className={cx(styles.kindTab, kind === k && styles.kindTabActive)} onClick={() => setKind(k)}>
                                <Icon size={14} aria-hidden="true" /> {kindInfo(k).label}{counts[k] ? ` (${counts[k]})` : ''}
                            </button>
                        );
                    })}
                </div>
                <span className={ui.mutedText}>
                    {list.length ? `${plural(list.length, rto ? 'RTO video' : 'video')}${waiting ? ` · ${waiting} waiting in this browser` : ''}` : ''}
                </span>
                <div style={{ flex: 1 }} />
                <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={refresh} disabled={p.loading}><FiRefreshCw size={14} /> Refresh</button>
            </div>
            {p.error && <div className={cx(ui.notice, ui.noticeWarn)} style={{ margin: '0 16px 12px' }}>Could not load the uploaded videos: {p.error}</div>}
            {!list.length && p.loading ? (
                <div className={styles.loadMore}><Spinner size={22} /></div>
            ) : !list.length ? (
                <Empty icon={rto ? FiCornerDownLeft : FiFilm} title={rto ? 'No RTO videos yet' : 'No packing videos yet'}>
                    {rto
                        ? 'Scan a returned parcel in VMS and press “Record RTO order”. It is sent to the CDN and then plays from there.'
                        : 'Scan an order in VMS to record one. It is sent to the CDN and then plays from there.'}
                </Empty>
            ) : (
                <>
                    <div className={styles.videoList}>
                        {list.map((v) => <VideoRow key={v.key} v={v} onOpen={() => setOpenKey(v.key)} />)}
                    </div>
                    {p.loading ? (
                        <div className={styles.loadMore}><Spinner size={20} /></div>
                    ) : p.live && p.page > 0 && p.page < p.totalPages && (
                        <div className={styles.loadMore}>
                            <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => loadRemote(kind)}>Load more</button>
                        </div>
                    )}
                </>
            )}
            {open && (
                <VideoDrawer
                    v={open}
                    library={library}
                    uploader={uploader}
                    canRecordAgain={canRecordAgain}
                    highlight={highlight?.orderId === open.orderId && highlight?.kind === open.kind}
                    onRecordAgain={() => { setOpenKey(null); onRecordAgain(open); }}
                    onClose={() => setOpenKey(null)}
                    addNotification={addNotification}
                    genAlert={genAlert}
                />
            )}
        </div>
    );
}
