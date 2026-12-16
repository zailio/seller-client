import config from './config.js';

// Keeps the seller's CDN token (from /seller/login → data.cdn) in memory and renews it
// before it expires. The token is an opaque encrypted string: it is never decoded here,
// never stored in browser storage / cookies / URLs, and never logged or put in an error.
//
//   const cdnToken = createCdnToken({ initial, auth, getSession, onRevoked, onChange });
//   await cdnToken.get()      → cdn object with ≥ 5 min left (renews first if needed), or null (feature off)
//   await cdnToken.refresh()  → renews now (one request at a time, shared by all callers)
//   cdnToken.set(cdn) / clear() / peek() / secondsLeft()
//   cdnToken.watch()          → starts renew-on-visible + a light timer (only while the tab is visible);
//                               returns a stop function

export const REFRESH_BEFORE_SECONDS = 300;
const WATCH_EVERY_MS = 60 * 1000;

const nowSeconds = () => Math.floor(Date.now() / 1000);

const isCdn = (v) => Boolean(v && typeof v === 'object' && typeof v.token === 'string' && v.token
    && typeof v.base_url === 'string' && v.base_url && Number.isFinite(Number(v.active_until)));

export class CdnTokenError extends Error {
    constructor(message, code) {
        super(message);
        this.name = 'CdnTokenError';
        this.code = code;
    }
}

export function createCdnToken({
    initial = null,
    auth,
    getSession,
    onRevoked,
    onChange,
    fetchImpl, // tests only
    serverUrl = config.SERVER_URL,
} = {}) {
    let cdn = isCdn(initial) ? initial : null;
    let pending = null;

    const doFetch = (...args) => (fetchImpl || globalThis.fetch)(...args);

    const store = (next) => {
        const changed = next !== cdn;
        cdn = next;
        if (changed) onChange?.(cdn);
        return cdn;
    };

    const secondsLeft = () => (cdn ? Number(cdn.active_until) - nowSeconds() : 0);

    // The old token is still usable for a short while after a failed renewal.
    const keepOldOrThrow = () => {
        if (cdn && secondsLeft() > 0) return cdn;
        throw new CdnTokenError('Could not renew upload access. Check your connection and try again.', 'refresh_failed');
    };

    async function runRefresh() {
        let res;
        try {
            res = await doFetch(`${serverUrl}/seller/cdn-token`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
                body: JSON.stringify({ session_id: getSession?.() }),
                cache: 'no-store',
            });
        } catch (_) {
            return keepOldOrThrow();
        }

        let json = null;
        try { json = await res.json(); } catch (_) { /* not JSON */ }
        const data = (json && typeof json.data === 'object' && json.data) || {};
        const code = data.code || data.error_code || json?.error_code;

        if (res.ok && data.status !== false && isCdn(data.cdn)) return store(data.cdn);

        if (res.status === 401 || res.status === 403 || code === 'revoked' || code === 'seller_blocked') {
            store(null);
            onRevoked?.();
            return null;
        }

        // Feature off for this seller (or switched off on the server).
        if (res.status === 503 || (res.ok && data.status !== false && !data.cdn)) return store(null);

        return keepOldOrThrow();
    }

    // Only ONE renewal at a time: every caller gets the same pending promise.
    function refresh() {
        if (!pending) {
            pending = runRefresh().finally(() => { pending = null; });
        }
        return pending;
    }

    async function get() {
        if (!cdn) return null;
        if (secondsLeft() < REFRESH_BEFORE_SECONDS) return refresh();
        return cdn;
    }

    function watch() {
        if (typeof document === 'undefined') return () => { };
        const check = () => {
            if (document.visibilityState !== 'visible') return; // never renew while hidden
            if (cdn && secondsLeft() < REFRESH_BEFORE_SECONDS) refresh().catch(() => { });
        };
        document.addEventListener('visibilitychange', check);
        const timer = setInterval(check, WATCH_EVERY_MS);
        return () => {
            document.removeEventListener('visibilitychange', check);
            clearInterval(timer);
        };
    }

    return {
        get,
        refresh,
        watch,
        set: (next) => store(isCdn(next) ? next : null),
        clear: () => store(null),
        peek: () => cdn,
        secondsLeft,
        // Used by the reels client when the CDN answers token_revoked.
        revoked: () => { store(null); onRevoked?.(); },
    };
}
