import config from './config';

// One call to a /seller route.
// Response shape (backend guide):
//   200  { status: true,  data: { status: true,  message: 'success', ... } }
//   4xx  { status: true,  data: { status: false, message: '<show this>', ... } }
//   5xx  { status: false, data: { status: false, message: '...' } }
// Never throws. Resolves { ok, httpStatus, data } where `data` is always an object
// and `data.message` is always a string that can be shown to the seller when !ok.
export async function sellerPost(path, body, auth, { method = 'POST', signal } = {}) {
    let res;
    try {
        const isGet = method === 'GET';
        const url = new URL(config.SERVER_URL + path);
        if (isGet && body) Object.entries(body).forEach(([k, v]) => v != null && url.searchParams.set(k, v));
        res = await fetch(url.toString(), {
            method,
            signal,
            headers: {
                ...(isGet ? {} : { 'Content-Type': 'application/json' }),
                Authorization: `Bearer ${auth}`,
            },
            body: isGet ? undefined : JSON.stringify(body || {}),
        });
    } catch (e) {
        if (e?.name === 'AbortError') throw e;
        return { ok: false, httpStatus: 0, data: { status: false, message: 'Network error. Check your connection and try again.' } };
    }

    let json = null;
    try { json = await res.json(); } catch (_) { /* not JSON */ }

    const data = json && json.data && typeof json.data === 'object'
        ? { ...json.data }
        : { status: false, message: (json && typeof json.message === 'string' && json.message) || '' };

    const ok = res.ok && data.status === true;
    if (!ok && (typeof data.message !== 'string' || !data.message || data.message === 'success')) {
        data.message = res.status >= 500
            ? 'Server error. Please try again in a moment.'
            : `Request failed (${res.status}).`;
    }
    return { ok, httpStatus: res.status, data };
}

// Rupee amounts from the API are numbers with up to 2 decimals.
export const rupees = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '₹0';
    return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
