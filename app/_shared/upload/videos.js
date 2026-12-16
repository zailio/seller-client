'use client';

// Product videos (reels) while adding / editing a product.
// 1. Each file is uploaded as a draft: POST /seller/reels/upload (no product_id).
//    The CDN converts it to MP4 before answering, so this can take a minute.
// 2. The drafts are saved with the product: `videos: [{ id, lang, caption }]`
//    (+ `remove_video_ids` on update). Category / sub-category come from the product.
// Drafts not saved with a product within 24 h are deleted by the server.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ImSpinner2 } from 'react-icons/im';
import { IoCloseCircle } from 'react-icons/io5';
import styles from './css/videos.module.css';
import config from '../../../utils/config';
import { sellerPost } from '../../../utils/sellerApi';

export const MAX_PRODUCT_VIDEOS = 5;
const MAX_VIDEO_BYTES = 95 * 1024 * 1024;
const MAX_CAPTION = 2200;
const UPLOAD_TIMEOUT_MS = 15 * 60 * 1000; // conversion on the CDN can be slow
const VIDEO_EXT = /\.(mp4|mov|m4v|webm)$/i;
const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/webm'];

export const VIDEO_LANGS = [
    { value: 'en', label: 'English' },
    { value: 'en-IN', label: 'English (India)' },
    { value: 'hi', label: 'Hindi' },
    { value: 'ml', label: 'Malayalam' },
    { value: 'ta', label: 'Tamil' },
    { value: 'te', label: 'Telugu' },
    { value: 'kn', label: 'Kannada' },
    { value: 'bn', label: 'Bengali' },
    { value: 'mr', label: 'Marathi' },
    { value: 'gu', label: 'Gujarati' },
    { value: 'pa', label: 'Punjabi' },
    { value: 'or', label: 'Odia' },
    { value: 'ur', label: 'Urdu' },
];

const MB = (b) => `${(b / 1024 / 1024).toFixed(1)} MB`;

// Normalises a reel from the API (upload answer, reels list, product data).
export const toVideoItem = (reel, saved) => ({
    id: reel.id,
    lang: reel.lang || '',
    caption: reel.caption || '',
    url: reel.video?.url || reel.url || '',
    status: reel.status || (saved ? 'active' : 'draft'),
    saved: Boolean(saved),
});

const pickReels = (d) => (Array.isArray(d?.data) ? d.data : Array.isArray(d?.data?.data) ? d.data.data : Array.isArray(d?.reels) ? d.reels : []);

// Loads the videos already attached to a saved product (edit mode).
export async function loadProductVideos({ auth, session, productId }) {
    if (!productId) return [];
    const r = await sellerPost('/seller/reels/list', { session_id: session, product_id: productId }, auth, { method: 'GET' });
    if (!r.ok) return [];
    return pickReels(r.data)
        .filter((reel) => reel.product_id == null || String(reel.product_id) === String(productId))
        .filter((reel) => reel.status !== 'draft')
        .map((reel) => toVideoItem(reel, true));
}

// One draft upload with progress. Resolves { ok, reel?, message? }; never rejects.
function uploadDraft({ auth, session, file, onProgress, register }) {
    return new Promise((resolve) => {
        const form = new FormData();
        form.append('session_id', session);
        form.append('video', file, file.name);

        const xhr = new XMLHttpRequest();
        register?.(xhr);
        xhr.timeout = UPLOAD_TIMEOUT_MS;
        xhr.upload.onprogress = (e) => {
            if (e.lengthComputable) onProgress(Math.min(100, Math.round((e.loaded / e.total) * 100)));
        };
        xhr.upload.onload = () => onProgress(100);
        xhr.onload = () => {
            let json = null;
            try { json = JSON.parse(xhr.responseText); } catch (_) { /* not JSON */ }
            const d = json?.data;
            if (xhr.status === 200 && d?.status && d?.data?.id) return resolve({ ok: true, reel: d.data });
            const fallback = {
                413: 'This video is too large (max 95 MB).',
                422: 'This is not a supported video (mp4, mov, m4v or webm).',
                503: 'Video uploads are not available right now.',
            }[xhr.status] || `Upload failed (${xhr.status}).`;
            resolve({ ok: false, message: (d && typeof d.message === 'string' && d.message !== 'success' && d.message) || fallback });
        };
        xhr.onerror = () => resolve({ ok: false, message: 'Network error while uploading.' });
        xhr.ontimeout = () => resolve({ ok: false, message: 'The upload took too long. Please try again.' });
        xhr.onabort = () => resolve({ ok: false, aborted: true, message: 'Upload cancelled.' });
        xhr.open('POST', `${config.SERVER_URL}/seller/reels/upload`);
        xhr.setRequestHeader('Authorization', `Bearer ${auth}`);
        xhr.send(form);
    });
}

export default function ProductVideos({
    auth,
    session,
    videos,             // [{ id, lang, caption, url, status, saved }]
    setVideos,
    removeVideoIds,     // ids of saved videos to delete on save
    setRemoveVideoIds,
    onBusyChange,       // (bool) while any upload is running
    addNotification,
    isEdit,
}) {
    const [uploads, setUploads] = useState([]); // { key, name, size, progress, error }
    const [drafts, setDrafts] = useState(null);
    const [draftsLoading, setDraftsLoading] = useState(false);
    const [defaultLang, setDefaultLang] = useState('');
    const removedItems = useRef({}); // saved videos marked for deletion, to undo
    const xhrs = useRef({});
    const fileRef = useRef(null);

    const running = uploads.some((u) => !u.error);
    useEffect(() => { onBusyChange?.(running); }, [running, onBusyChange]);
    useEffect(() => () => { Object.values(xhrs.current).forEach((x) => x?.abort()); }, []);

    const total = videos.length + uploads.filter((u) => !u.error).length;
    const left = Math.max(0, MAX_PRODUCT_VIDEOS - total);

    const patchUpload = (key, patch) => setUploads((list) => list.map((u) => (u.key === key ? { ...u, ...patch } : u)));

    const onFiles = async (e) => {
        const files = Array.from(e.target.files || []);
        e.target.value = '';
        if (!files.length) return;

        const accepted = [];
        for (const f of files) {
            if (!VIDEO_EXT.test(f.name) && !VIDEO_TYPES.includes(f.type)) {
                addNotification?.({ h2: 'Not a video', desc: `${f.name}: use mp4, mov, m4v or webm.`, tag: 'error' });
            } else if (f.size > MAX_VIDEO_BYTES) {
                addNotification?.({ h2: 'Video too large', desc: `${f.name} is ${MB(f.size)}. The limit is 95 MB.`, tag: 'error' });
            } else accepted.push(f);
        }
        if (accepted.length > left) {
            addNotification?.({ h2: 'Video limit', desc: `A product can have at most ${MAX_PRODUCT_VIDEOS} videos.`, tag: 'error' });
            accepted.length = left;
        }

        await Promise.all(accepted.map(async (file) => {
            const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            setUploads((list) => [...list, { key, name: file.name, size: file.size, progress: 0, error: '' }]);
            const res = await uploadDraft({
                auth, session, file,
                onProgress: (p) => patchUpload(key, { progress: p }),
                register: (x) => { xhrs.current[key] = x; },
            });
            delete xhrs.current[key];
            if (res.ok) {
                setUploads((list) => list.filter((u) => u.key !== key));
                setVideos((list) => [...list, { ...toVideoItem(res.reel, false), lang: defaultLang }]);
            } else if (res.aborted) {
                setUploads((list) => list.filter((u) => u.key !== key));
            } else {
                patchUpload(key, { error: res.message });
            }
        }));
    };

    const cancelUpload = (key) => {
        if (xhrs.current[key]) xhrs.current[key].abort();
        else setUploads((list) => list.filter((u) => u.key !== key));
    };

    const update = (id, patch) => setVideos((list) => list.map((v) => (v.id === id ? { ...v, ...patch } : v)));

    const remove = (v) => {
        setVideos((list) => list.filter((x) => x.id !== v.id));
        // Saved videos are deleted (also from the CDN) when the product is saved.
        // Drafts are simply not attached; the server clears them after 24 h.
        if (v.saved) {
            removedItems.current[v.id] = v;
            setRemoveVideoIds((ids) => (ids.includes(v.id) ? ids : [...ids, v.id]));
        }
    };

    const undoRemove = (id) => {
        setRemoveVideoIds((ids) => ids.filter((x) => x !== id));
        const item = removedItems.current[id];
        if (item) setVideos((list) => (list.some((x) => x.id === id) ? list : [...list, item]));
    };

    const loadDrafts = useCallback(async () => {
        setDraftsLoading(true);
        const r = await sellerPost('/seller/reels/list', { session_id: session, status: 'draft' }, auth, { method: 'GET' });
        setDraftsLoading(false);
        if (!r.ok) {
            addNotification?.({ h2: 'Drafts', desc: r.data.message, tag: 'error' });
            return;
        }
        setDrafts(pickReels(r.data).filter((d) => d.status === 'draft' || d.status == null).map((d) => toVideoItem(d, false)));
    }, [auth, session, addNotification]);

    const attachDraft = (d) => {
        if (videos.some((v) => v.id === d.id)) return;
        if (left <= 0) {
            addNotification?.({ h2: 'Video limit', desc: `A product can have at most ${MAX_PRODUCT_VIDEOS} videos.`, tag: 'error' });
            return;
        }
        setVideos((list) => [...list, { ...d, lang: d.lang || defaultLang }]);
    };

    return (
        <div className={styles.section}>
            <div className={styles.head}>
                <h2>Product videos</h2>
                <span className={styles.count}>{total}/{MAX_PRODUCT_VIDEOS}</span>
            </div>
            <p className={styles.help}>
                Short videos (reels) shown on the product page and in the feed once the product is approved.
                mp4, mov, m4v or webm, up to 95 MB each. Choose the language spoken in each video.
                {isEdit ? ' Changes are saved when you update the product.' : ' They are attached when you upload the product.'}
            </p>

            <div className={styles.toolbar}>
                <label className={styles.inline}>
                    <span>Default language for new videos</span>
                    <select value={defaultLang} onChange={(e) => setDefaultLang(e.target.value)}>
                        <option value="">Choose…</option>
                        {VIDEO_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label} ({l.value})</option>)}
                    </select>
                </label>
                <input ref={fileRef} type="file" accept="video/mp4,video/quicktime,video/x-m4v,video/webm,.mp4,.mov,.m4v,.webm" multiple hidden onChange={onFiles} />
                <button type="button" className={styles.btnPrimary} onClick={() => fileRef.current?.click()} disabled={left <= 0}>
                    + Add video
                </button>
                <button type="button" className={styles.btnGhost} onClick={loadDrafts} disabled={draftsLoading}>
                    {draftsLoading ? <ImSpinner2 className={styles.spin} /> : null} Use an uploaded draft
                </button>
            </div>

            {uploads.length > 0 && (
                <ul className={styles.uploads}>
                    {uploads.map((u) => (
                        <li key={u.key} className={u.error ? styles.uploadErr : ''}>
                            <div className={styles.uploadTop}>
                                <span className={styles.fileName}>{u.name} · {MB(u.size)}</span>
                                <button type="button" className={styles.linkBtn} onClick={() => cancelUpload(u.key)}>{u.error ? 'Dismiss' : 'Cancel'}</button>
                            </div>
                            {u.error ? (
                                <span className={styles.errText}>{u.error}</span>
                            ) : (
                                <>
                                    <div className={styles.bar}><div style={{ width: `${u.progress}%` }} /></div>
                                    <span className={styles.muted}>
                                        {u.progress < 100 ? `Uploading ${u.progress}%` : <><ImSpinner2 className={styles.spin} /> Converting to MP4… this can take a minute. Keep this page open.</>}
                                    </span>
                                </>
                            )}
                        </li>
                    ))}
                </ul>
            )}

            {drafts && (
                <div className={styles.drafts}>
                    <div className={styles.uploadTop}>
                        <strong>Your drafts</strong>
                        <button type="button" className={styles.linkBtn} onClick={() => setDrafts(null)}>Close</button>
                    </div>
                    {!drafts.length ? (
                        <p className={styles.muted}>No drafts. Drafts not saved with a product are deleted after 24 hours.</p>
                    ) : (
                        <div className={styles.draftGrid}>
                            {drafts.map((d) => {
                                const used = videos.some((v) => v.id === d.id);
                                return (
                                    <button type="button" key={d.id} className={styles.draftItem} onClick={() => attachDraft(d)} disabled={used}>
                                        {d.url ? <video src={d.url} muted preload="metadata" playsInline /> : <span className={styles.noPreview}>#{d.id}</span>}
                                        <span>{used ? 'Added' : 'Add'}</span>
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            )}

            {videos.length > 0 && (
                <div className={styles.grid}>
                    {videos.map((v, i) => (
                        <div key={v.id} className={styles.card}>
                            <div className={styles.player}>
                                {v.url ? <video src={v.url} controls preload="metadata" playsInline /> : <span className={styles.noPreview}>Video #{v.id}</span>}
                                <button type="button" className={styles.remove} onClick={() => remove(v)} aria-label={`Remove video ${i + 1}`}>
                                    <IoCloseCircle size={26} />
                                </button>
                                <span className={styles.badge}>{v.saved ? (v.status === 'hidden' ? 'Hidden' : 'Saved') : 'New'}</span>
                            </div>
                            <label className={styles.field}>
                                <span>Language <em>*</em></span>
                                <select
                                    value={v.lang}
                                    onChange={(e) => update(v.id, { lang: e.target.value })}
                                    className={!v.lang ? styles.invalid : ''}
                                >
                                    <option value="">Choose language…</option>
                                    {VIDEO_LANGS.map((l) => <option key={l.value} value={l.value}>{l.label} ({l.value})</option>)}
                                    {v.lang && !VIDEO_LANGS.some((l) => l.value === v.lang) && <option value={v.lang}>{v.lang}</option>}
                                </select>
                            </label>
                            <label className={styles.field}>
                                <span>Caption <small>(optional)</small></span>
                                <textarea
                                    rows={2}
                                    maxLength={MAX_CAPTION}
                                    value={v.caption}
                                    onChange={(e) => update(v.id, { caption: e.target.value })}
                                    placeholder="e.g. Unboxing"
                                />
                                {v.caption.length > MAX_CAPTION - 200 && <small>{v.caption.length}/{MAX_CAPTION}</small>}
                            </label>
                        </div>
                    ))}
                </div>
            )}

            {removeVideoIds.length > 0 && (
                <p className={styles.removed}>
                    {removeVideoIds.length} saved video{removeVideoIds.length === 1 ? '' : 's'} will be deleted when you update the product.{' '}
                    {removeVideoIds.map((id) => (
                        <button type="button" key={id} className={styles.linkBtn} onClick={() => undoRemove(id)}>Keep #{id}</button>
                    ))}
                </p>
            )}
        </div>
    );
}
