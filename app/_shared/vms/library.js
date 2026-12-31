// VMS videos kept in this browser (IndexedDB) — one packing video and one RTO video per
// order — and their upload to the CDN with the per-order token. The website never holds
// a CDN key. Once the CDN serves a video, the browser copy is deleted and it plays from
// the CDN url; uploaded videos of every device come from POST /seller/vms/list.
//
// Same contract as the seller app (../sellers lib/vms/library.dart and
// docs/VMS_SERVER_PROMPT.txt there):
//   - POST /seller/sales/order { order_id, vms: true } → order.vms_cdn_id, vms_started,
//     vms_upload { url, token, expires_at } (a new token on every call)
//   - RTO: { order_id, rto: true } → rto_cdn_id, rto_started, rto_upload (cdn.aajteq.com/rto_vms)
//     (docs/VMS_RTO_SERVER_PROMPT.txt there)
//   - POST <upload.url> multipart: id, kind, duration_ms, recorded_at, video (Bearer token)
//     → { data: { video: { url, processing, … } } }, the CDN replaces the file of the same id
//   - POST /seller/vms/list { page, page_size, kind? } → { videos, total_pages }
//
// Several sellers can share one warehouse computer, so every video carries the account
// it was recorded on (`owner`); only that account sees and uploads it.
//
// No React and no JSX here (node --test loads it: utils/__tests__/vms.test.mjs).
import { KIND_PACKING, KIND_RTO, UPLOAD, kindInfo, kindOf } from './logic.js';

export const DEFAULT_UPLOAD_URL = kindInfo(KIND_PACKING).uploadUrl;
export const DEFAULT_RTO_UPLOAD_URL = kindInfo(KIND_RTO).uploadUrl;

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
        // the CDN has it: drop the file, keep the entry (it plays from the url)
        dropBlob: (meta) => run(['videos', 'files'], 'readwrite', (tx) => {
            tx.objectStore('files').delete(meta.key);
            tx.objectStore('videos').put(meta);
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
        dropBlob: async (meta) => { files.delete(meta.key); metas.set(meta.key, { ...meta }); },
        _metas: metas,
        _files: files,
    };
}

/* ───────────── library ───────────── */

const newestFirst = (a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt));

/** Entries saved before RTO videos existed are packing videos; before CDN playback, local. */
const normal = (v) => ({ ...v, kind: kindOf(v.kind), local: v.local !== false });

/** Uploaded and played from the CDN (no file in this browser). */
export const playsFromCdn = (v) => v.local === false && Boolean(v.url);

/** One uploaded video from the server (`/seller/vms/list` row, or the order lookup's vms_url / rto_url). */
export function fromRemote(r, owner = '') {
    const kind = kindOf(r.kind);
    const k = kindInfo(kind);
    const cdnId = String(r.cdn_id ?? r[`${k.prefix}_cdn_id`] ?? '').trim();
    const iso = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
    const product = r.product && typeof r.product === 'object' ? r.product : {};
    const customer = r.customer && typeof r.customer === 'object' ? r.customer : {};
    const orderId = String(r.order_id ?? '').replace(/\D/g, '');
    return {
        key: `cdn:${owner}:${kind}:${orderId}`,
        owner,
        kind,
        orderId,
        awb: r.tracking_id || r.awb ? String(r.tracking_id ?? r.awb) : null,
        cdnId: cdnId || null,
        serverStart: iso(r[`${k.prefix}_started`] ?? r.vms_started ?? r.started_at),
        recordedAt: iso(r.recorded_at) || iso(r.uploaded_at) || new Date().toISOString(),
        durationMs: Number(r.duration_ms) || 0,
        size: Number(r.size) || 0,
        mime: 'video/mp4',
        fileName: cdnId || `${k.file}_${orderId}.mp4`,
        productTitle: product.title != null ? String(product.title) : null,
        customerName: customer.name != null ? String(customer.name) : null,
        ticket: null,
        state: UPLOAD.done,
        progress: 1,
        attempts: 0,
        url: String(r.url || (cdnId ? `https://cdn.aajteq.com/${k.folder}/${cdnId}` : '')),
        error: null,
        local: false,
        cdnReady: true,
        uploadedAt: iso(r.uploaded_at),
    };
}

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
                    const list = (await backend.all()).map(normal);
                    // uploaded videos have no file here (they play from the CDN); a
                    // not-yet-uploaded entry whose file is gone (storage cleared) is dropped
                    const kept = [];
                    for (const v of list) {
                        if (playsFromCdn(v) || await backend.hasBlob(v.key)) kept.push(v);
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
        /** The owner's videos (packing and RTO), newest first (same array until something changes). */
        list: () => snapshot,

        /** The owner's video of `kind` for the order, or null. */
        byOrder(orderId, kind = KIND_PACKING) {
            const id = String(orderId ?? '');
            const k = kindOf(kind);
            return snapshot.find((v) => v.orderId === id && v.kind === k) || null;
        },
        /** The owner's videos of one kind (a Recordings tab), newest first. */
        of: (kind) => snapshot.filter((v) => v.kind === kindOf(kind)),
        byKey: (key) => all.find((v) => v.key === key) || null,

        /** Saves a new video; an earlier video of the same order and kind (same account) is replaced. */
        async save(meta, blob) {
            await lib.load();
            const v = normal({ ...meta, owner: meta.owner ?? owner, local: true });
            const old = all.filter((e) => e.owner === v.owner && e.orderId === v.orderId && e.kind === v.kind && e.key !== v.key);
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

        /**
         * Merges uploaded videos from the server (fromRemote rows): they replace what this
         * browser knows about those orders — except a newer re-recording still waiting
         * here, and a video whose browser copy is kept until the CDN confirms it.
         */
        async mergeRemote(remote) {
            await lib.load();
            const add = [];
            const drop = [];
            for (const r0 of remote) {
                const r = normal({ ...r0, owner: r0.owner || owner, key: `cdn:${r0.owner || owner}:${kindOf(r0.kind)}:${r0.orderId}` });
                if (!r.orderId || !r.url) continue;
                const mine = all.find((e) => e.owner === r.owner && e.orderId === r.orderId && e.kind === r.kind);
                if (mine && (mine.state !== UPLOAD.done || mine.local)) continue;
                if (mine && mine.url === r.url && mine.durationMs === r.durationMs && mine.size === r.size) continue; // nothing new
                if (mine) drop.push(mine);
                add.push(r);
            }
            if (!add.length) return 0;
            all = [...all.filter((e) => !drop.includes(e)), ...add];
            emit();
            await queue(async () => {
                for (const d of drop) if (!add.some((x) => x.key === d.key)) await backend.remove(d.key);
                for (const a of add) await backend.putMeta(stored(a));
            });
            announce();
            return add.length;
        },

        /** The CDN serves the video: delete the browser copy, keep the entry (it plays from the url). */
        async dropLocal(key) {
            const e = all.find((x) => x.key === key);
            if (!e || !e.url) return null;
            const next = { ...e, local: false, cdnReady: true };
            all = all.map((x) => (x.key === key ? next : x));
            emit();
            await queue(() => backend.dropBlob(stored(next)));
            announce();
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

/** Whether the CDN serves the video yet (HEAD 200). A CORS / network error counts as "not yet". */
export async function headOk(url) {
    try {
        const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
        return res.status === 200;
    } catch (_) {
        return false;
    }
}

export function createUploader({ library, send = xhrSend, now = () => Date.now(), locks = null, head = headOk } = {}) {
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
        // same request as the first scan: the same vms_cdn_id (RTO: rto_cdn_id) and a new token for it
        const k = kindInfo(v.kind);
        const r = await post('/seller/sales/order', { order_id: v.orderId, [k.flag]: true });
        if (!r.ok) throw new Error(r.data?.message || 'Could not get upload access.');
        const o = r.data?.order && typeof r.data.order === 'object' ? r.data.order : {};
        const ticket = o[`${k.prefix}_upload`];
        if (!ticket || typeof ticket.token !== 'string') return null;
        const fresh = { ...ticket };
        const id = o[`${k.prefix}_cdn_id`];
        await library.update(v.key, (e) => ({ ...e, ticket: fresh, cdnId: id ? String(id) : e.cdnId }));
        return fresh;
    }

    /** Uploaded while the CDN was still processing: once the CDN serves it, the browser copy goes. */
    async function confirmProcessed() {
        const waiting = library.list().filter((v) => v.state === UPLOAD.done && v.local !== false && v.url);
        for (const v of waiting) {
            if (v.cdnReady || await head(v.url)) await library.dropLocal(v.key);
        }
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
                await confirmProcessed();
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
            const k = kindInfo(v.kind);
            const res = await send({
                url: String(ticket.url || k.uploadUrl),
                token: ticket.token,
                fields: {
                    id: v.cdnId,
                    kind: kindOf(v.kind),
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
                // 202 "processing": the CDN copy is not ready yet — keep the browser copy
                // until it is (checked on the next run)
                const ready = video.processing !== true && res.status !== 202;
                const done = await library.update(v.key, (e) => ({
                    ...e, state: UPLOAD.done, progress: 1, error: null, cdnReady: ready,
                    uploadedAt: new Date(now()).toISOString(),
                    url: String(video.url || `https://cdn.aajteq.com/${k.folder}/${v.cdnId}`),
                }));
                if (ready && done) return (await library.dropLocal(v.key)) || done;
                return done;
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

/* ───────────── uploaded videos from the server ───────────── */

/**
 * One page of uploaded videos (POST /seller/vms/list); null when the server has no list
 * yet (older server: Recordings shows what this browser knows). Rows whose kind does not
 * match the tab are dropped (an older server ignores `kind`: its rows never land in RTO).
 * Throws Error(message) on other failures.
 */
export async function remotePage(post, page, { kind = KIND_PACKING, pageSize = 20, owner = '' } = {}) {
    const k = kindOf(kind);
    const r = await post('/seller/vms/list', { page, page_size: pageSize, ...(k === KIND_RTO ? { kind: KIND_RTO } : {}) });
    if (!r.ok) {
        if (r.httpStatus === 404) return null;
        throw new Error(r.data?.message || 'Could not load the uploaded videos.');
    }
    const rows = Array.isArray(r.data?.videos) ? r.data.videos : [];
    return {
        videos: rows
            .filter((x) => x && typeof x === 'object' && String(x.order_id ?? '') && kindOf(x.kind) === k)
            .map((x) => fromRemote(x, owner)),
        page,
        totalPages: Number(r.data?.total_pages) || 1,
    };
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
