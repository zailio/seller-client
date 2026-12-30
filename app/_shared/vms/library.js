// VMS packing videos kept in this browser (IndexedDB), one per order, and their upload to
// the CDN with the per-order token. The website never holds a CDN key.
//
// Same contract as the seller app (../sellers lib/vms/library.dart and
// docs/VMS_SERVER_PROMPT.txt there):
//   - POST /seller/sales/order { order_id, vms: true } → order.vms_cdn_id, vms_started,
//     vms_upload { url, token, expires_at } (a new token on every call)
//   - POST <vms_upload.url> multipart: id, duration_ms, recorded_at, video (Bearer token)
//     → { data: { video: { url, … } } }, the CDN replaces the file of the same id
//
// Several sellers can share one warehouse computer, so every video carries the account
// it was recorded on (`owner`); only that account sees and uploads it.
//
// No React and no JSX here (node --test loads it: utils/__tests__/vms.test.mjs).
import { UPLOAD } from './logic.js';

export const DEFAULT_UPLOAD_URL = 'https://cdn.aajteq.com/vms/upload';

/** A token expiring within this is renewed first. */
export const RENEW_BEFORE_MS = 2 * 60 * 1000;

/** Automatic tries per video; after that only "Upload now". */
export const MAX_ATTEMPTS = 5;

/** The CDN only takes MP4 / MOV (it sniffs the file). */
export const uploadableMime = (mime) => /^video\/(mp4|quicktime)\b/i.test(String(mime || ''));

/* ───────────── storage backends ───────────── */

/** IndexedDB: `videos` (metadata, keyPath key) + `files` (the Blob, same key). */
export function idbBackend(name = 'aajteq-vms') {
    let dbp = null;
    const open = () => {
        if (!dbp) {
            dbp = new Promise((resolve, reject) => {
                const req = indexedDB.open(name, 1);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains('videos')) db.createObjectStore('videos', { keyPath: 'key' });
                    if (!db.objectStoreNames.contains('files')) db.createObjectStore('files');
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => { dbp = null; reject(req.error); };
            });
        }
        return dbp;
    };
    const run = async (stores, mode, fn) => {
        const db = await open();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(stores, mode);
            let out;
            Promise.resolve(fn(tx, (v) => { out = v; })).catch(reject);
            tx.oncomplete = () => resolve(out);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error || new Error('Storage aborted'));
        });
    };
    return {
        all: () => run(['videos'], 'readonly', (tx, done) => {
            const req = tx.objectStore('videos').getAll();
            req.onsuccess = () => done(req.result || []);
        }),
        // both in one transaction: never a video entry without its file
        putVideo: (meta, blob) => run(['videos', 'files'], 'readwrite', (tx) => {
            tx.objectStore('files').put(blob, meta.key);
            tx.objectStore('videos').put(meta);
        }),
        putMeta: (meta) => run(['videos'], 'readwrite', (tx) => { tx.objectStore('videos').put(meta); }),
        getBlob: (key) => run(['files'], 'readonly', (tx, done) => {
            const req = tx.objectStore('files').get(key);
            req.onsuccess = () => done(req.result || null);
        }),
        hasBlob: (key) => run(['files'], 'readonly', (tx, done) => {
            const req = tx.objectStore('files').count(key);
            req.onsuccess = () => done(req.result > 0);
        }),
        remove: (key) => run(['videos', 'files'], 'readwrite', (tx) => {
            tx.objectStore('files').delete(key);
            tx.objectStore('videos').delete(key);
        }),
    };
}

/** In memory (tests, and browsers without IndexedDB — videos last until the tab closes). */
export function memoryBackend() {
    const metas = new Map();
    const files = new Map();
    return {
        all: async () => [...metas.values()].map((m) => ({ ...m })),
        putVideo: async (meta, blob) => { files.set(meta.key, blob); metas.set(meta.key, { ...meta }); },
        putMeta: async (meta) => { metas.set(meta.key, { ...meta }); },
        getBlob: async (key) => files.get(key) || null,
        hasBlob: async (key) => files.has(key),
        remove: async (key) => { files.delete(key); metas.delete(key); },
        _metas: metas,
        _files: files,
    };
}

/* ───────────── library ───────────── */

const newestFirst = (a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt));

/** What goes to disk: an upload cut off by closing the tab is sent again next time. */
const stored = (v) => ({ ...v, progress: v.state === UPLOAD.uploading ? 0 : v.progress, state: v.state === UPLOAD.uploading ? UPLOAD.waiting : v.state });

export function createVmsLibrary({ backend, channelName = 'aajteq-vms' } = {}) {
    let all = [];
    let owner = '';
    let snapshot = [];
    let loading = null;
    const listeners = new Set();
    let writes = Promise.resolve();

    // other tabs of this browser re-read the store when one of them changes it
    let channel = null;
    try {
        if (typeof BroadcastChannel !== 'undefined') {
            channel = new BroadcastChannel(channelName);
            channel.onmessage = () => { lib.load({ force: true }); };
            channel.unref?.(); // Node (tests) only: an open channel must not keep it running
        }
    } catch (_) { channel = null; }

    const emit = () => {
        snapshot = all.filter((v) => v.owner === owner).sort(newestFirst);
        listeners.forEach((fn) => fn());
    };

    // writes run one at a time, in order
    const queue = (fn) => {
        const p = writes.then(fn);
        writes = p.catch((e) => { console.error('VMS storage write failed', e); });
        return p;
    };
    const announce = () => { try { channel?.postMessage('changed'); } catch (_) { /* closed */ } };

    const lib = {
        /** The account whose videos are shown and uploaded. */
        setOwner(next) {
            const v = String(next || '');
            if (v === owner) return;
            owner = v;
            emit();
        },
        get owner() { return owner; },

        load({ force = false } = {}) {
            if (loading && !force) return loading;
            loading = (async () => {
                try {
                    const list = await backend.all();
                    // an entry whose file is gone (storage cleared by the browser) is dropped
                    const kept = [];
                    for (const v of list) {
                        if (await backend.hasBlob(v.key)) kept.push(v);
                        else queue(() => backend.remove(v.key));
                    }
                    // keep live upload progress of this tab
                    const live = new Map(all.filter((v) => v.state === UPLOAD.uploading).map((v) => [v.key, v]));
                    all = kept.map((v) => live.get(v.key) || v);
                } catch (e) {
                    console.error('VMS storage read failed', e);
                    all = [];
                }
                emit();
            })();
            return loading;
        },

        subscribe(fn) {
            listeners.add(fn);
            return () => listeners.delete(fn);
        },
        /** The owner's videos, newest first (same array until something changes). */
        list: () => snapshot,

        byOrder(orderId) {
            const id = String(orderId ?? '');
            return snapshot.find((v) => v.orderId === id) || null;
        },
        byKey: (key) => all.find((v) => v.key === key) || null,

        /** Saves a new video; an earlier video of the same order (same account) is replaced. */
        async save(meta, blob) {
            await lib.load();
            const v = { ...meta, owner: meta.owner ?? owner };
            const old = all.filter((e) => e.owner === v.owner && e.orderId === v.orderId && e.key !== v.key);
            await queue(async () => {
                await backend.putVideo(stored(v), blob);
                for (const o of old) await backend.remove(o.key);
            });
            all = [...all.filter((e) => !old.includes(e) && e.key !== v.key), v];
            emit();
            announce();
            return v;
        },

        /**
         * Changes the entry `key` (only if it still exists: a newer recording of the order
         * replaced it → nothing happens). persist false: memory only (upload progress).
         */
        async update(key, change, { persist = true } = {}) {
            let next = null;
            all = all.map((e) => {
                if (e.key !== key) return e;
                next = change(e);
                return next;
            });
            if (!next) return null;
            emit();
            if (persist) {
                const snap = stored(next);
                await queue(() => backend.putMeta(snap));
                announce();
            }
            return next;
        },

        /** Deletes the browser copy (the CDN copy stays). */
        async remove(v) {
            all = all.filter((e) => e.key !== v.key);
            emit();
            await queue(() => backend.remove(v.key));
            announce();
        },

        blob: (key) => backend.getBlob(key),
    };
    return lib;
}

/* ───────────── uploads ───────────── */

/** multipart POST with progress; resolves { status, body } (status 0: network / timeout). */
export function xhrSend({ url, token, fields, blob, filename, onProgress, timeoutMs = 15 * 60 * 1000 }) {
    return new Promise((resolve) => {
        const fd = new FormData();
        Object.entries(fields).forEach(([k, val]) => fd.append(k, val));
        fd.append('video', blob, filename);
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.timeout = timeoutMs;
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); };
        xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
        xhr.onerror = () => resolve({ status: 0, body: '', network: true });
        xhr.ontimeout = () => resolve({ status: 0, body: '', timeout: true });
        xhr.send(fd);
    });
}

export function createUploader({ library, send = xhrSend, now = () => Date.now(), locks = null } = {}) {
    let post = null;
    let running = false;
    const lockApi = locks ?? (typeof navigator !== 'undefined' ? navigator.locks : null);

    const fail = (v, message) => library.update(v.key, (e) => ({
        ...e, state: UPLOAD.failed, error: message, attempts: (e.attempts || 0) + 1, progress: 0,
    }));
    const unavailable = (v, message) => library.update(v.key, (e) => ({ ...e, state: UPLOAD.unavailable, error: message }));

    async function freshTicket(v) {
        const t = v.ticket;
        const expires = t?.expires_at ? Date.parse(t.expires_at) : NaN;
        if (t && typeof t.token === 'string' && (Number.isNaN(expires) || expires > now() + RENEW_BEFORE_MS)) return t;
        if (!post) return null;
        // same request as the first scan: the same vms_cdn_id and a new token for it
        const r = await post('/seller/sales/order', { order_id: v.orderId, vms: true });
        if (!r.ok) throw new Error(r.data?.message || 'Could not get upload access.');
        const o = r.data?.order && typeof r.data.order === 'object' ? r.data.order : {};
        const ticket = o.vms_upload;
        if (!ticket || typeof ticket.token !== 'string') return null;
        const fresh = { ...ticket };
        await library.update(v.key, (e) => ({ ...e, ticket: fresh, cdnId: o.vms_cdn_id ? String(o.vms_cdn_id) : e.cdnId }));
        return fresh;
    }

    const up = {
        /** The account's API (sellerPost-like) used to renew upload tokens. */
        attach(fn) { post = fn; },

        canUpload: (v) => Boolean(v?.cdnId) && uploadableMime(v?.mime),

        /** Sends every waiting / failed video of the owner, one at a time, oldest first. */
        async uploadPending() {
            if (running) return;
            running = true;
            const work = async () => {
                await library.load();
                const tried = new Set(); // each video once per run (a failure waits for the next run)
                for (;;) {
                    const next = [...library.list()].reverse().find((v) => !tried.has(v.key)
                        && (v.state === UPLOAD.waiting || (v.state === UPLOAD.failed && (v.attempts || 0) < MAX_ATTEMPTS)));
                    if (!next) break;
                    tried.add(next.key);
                    await up.upload(next);
                }
            };
            try {
                // one tab of this browser uploads at a time
                if (lockApi?.request) await lockApi.request('aajteq-vms-upload', { ifAvailable: true }, (lock) => (lock ? work() : null));
                else await work();
            } finally {
                running = false;
            }
        },

        /** By hand (also after MAX_ATTEMPTS failures). */
        async retry(v) {
            await library.update(v.key, (e) => ({ ...e, state: UPLOAD.waiting, attempts: 0 }));
            await up.uploadPending();
        },

        /** Sends one video. Never throws. */
        async upload(v, { renewed = false } = {}) {
            if (!v.cdnId) return unavailable(v, 'Upload is not switched on for this order yet.');
            if (!uploadableMime(v.mime)) {
                return unavailable(v, 'This browser recorded WebM, which the CDN does not take. Record in Chrome, Edge or Safari to upload.');
            }
            let ticket;
            try {
                ticket = await freshTicket(v);
            } catch (e) {
                return fail(v, e.message);
            }
            if (!ticket) return unavailable(v, 'The server gave no upload access yet.');
            const blob = await library.blob(v.key).catch(() => null);
            if (!blob) return fail(v, 'The video file is missing in this browser.');

            await library.update(v.key, (e) => ({ ...e, state: UPLOAD.uploading, progress: 0, error: null }));
            let lastShown = 0;
            const res = await send({
                url: String(ticket.url || DEFAULT_UPLOAD_URL),
                token: ticket.token,
                fields: {
                    id: v.cdnId,
                    duration_ms: String(v.durationMs),
                    recorded_at: new Date(v.recordedAt).toISOString(),
                },
                blob,
                filename: v.cdnId,
                onProgress: (p) => {
                    if (p - lastShown >= 0.02 || p >= 1) {
                        lastShown = p;
                        library.update(v.key, (e) => ({ ...e, progress: Math.min(1, Math.max(0, p)) }), { persist: false });
                    }
                },
            }).catch(() => ({ status: 0, body: '', network: true }));

            if (res.timeout) return fail(v, 'Upload timed out. It will try again.');
            if (!res.status) return fail(v, 'Network problem. It will try again.');
            let top = null;
            try { top = JSON.parse(res.body); } catch (_) { /* not JSON */ }
            const data = top?.data && typeof top.data === 'object' ? top.data : null;
            if (res.status >= 200 && res.status < 300 && data?.status !== false) {
                const video = data?.video && typeof data.video === 'object' ? data.video : {};
                return library.update(v.key, (e) => ({
                    ...e, state: UPLOAD.done, progress: 1, error: null,
                    url: String(video.url || `https://cdn.aajteq.com/vms/${v.cdnId}`),
                }));
            }
            // the CDN's send_error puts the code at the top (error_code)
            const code = String(top?.error_code ?? data?.code ?? '');
            if (res.status === 401 && !renewed && (code === 'token_expired' || code === 'token_invalid')) {
                // renew the token once and send again
                const current = await library.update(v.key, (e) => ({ ...e, ticket: null }));
                if (current) await up.upload(current, { renewed: true });
                return library.byKey(v.key);
            }
            return fail(v, String(data?.message || top?.message || `Upload failed (${res.status}).`));
        },
    };
    return up;
}

/* ───────────── the browser's shared instances ───────────── */

let shared = null;

/** One library + uploader per tab (IndexedDB when the browser has it). */
export function vmsStore() {
    if (!shared) {
        const backend = typeof indexedDB !== 'undefined' ? idbBackend() : memoryBackend();
        const library = createVmsLibrary({ backend });
        shared = { library, uploader: createUploader({ library }) };
    }
    return shared;
}
