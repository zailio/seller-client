// The open screen lives in the URL so a refresh (or a shared link) lands on it again:
//
//   sellers.aajteq.com/                     → first menu item (dashboard / overview)
//   sellers.aajteq.com/orders               → Orders, default tab
//   sellers.aajteq.com/orders/confirmed     → Orders, Confirmed tab
//   localhost:3001/seller/orders/pickup    → same, without a role subdomain
//
// proxy.js rewrites the subdomain path onto app/<role>/[[...section]], so the server
// hands the segments to the shell as `initialPath`. Moving between screens only calls
// history.pushState: nothing reloads and Next.js keeps its router in sync.

// Screens that can be opened by URL but are not in any sidebar.
const HIDDEN_VIEWS = ['notifications'];

const clean = (value) => String(value || '').trim().toLowerCase();

// ['orders', 'pending'] → { view: 'orders', sub: 'pending' }; unknown screens → first menu item.
export function parseRoute(segments, nav) {
    const [rawView, rawSub] = Array.isArray(segments) ? segments.map(clean) : [];
    const known = nav.includes(rawView) || HIDDEN_VIEWS.includes(rawView);
    return known ? { view: rawView, sub: rawSub || '' } : { view: nav[0], sub: '' };
}

// The prefix the dashboard is mounted under in the address bar: '' on a role subdomain
// (sellers.aajteq.com/orders), '/seller' on localhost (localhost/seller/orders).
export function detectBasePath(rolePath) {
    if (typeof window === 'undefined') return '';
    const path = window.location.pathname;
    return path === rolePath || path.startsWith(`${rolePath}/`) ? rolePath : '';
}

// Segments after the base path of the current address bar.
export function currentSegments(basePath) {
    if (typeof window === 'undefined') return [];
    let path = window.location.pathname;
    if (basePath && (path === basePath || path.startsWith(`${basePath}/`))) path = path.slice(basePath.length);
    return path.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
}

export function buildPath(basePath, { view, sub }, nav) {
    const parts = [];
    if (view && !(view === nav[0] && !sub)) parts.push(view);
    if (view && sub) parts.push(sub);
    const path = `${basePath}/${parts.map(encodeURIComponent).join('/')}`;
    return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}
