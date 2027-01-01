import { NextResponse } from 'next/server';
import { refreshAuthCookie } from './proxy/cookie';
import { SUBDOMAIN_TO_PATH, ROLE_PATHS } from './app/_dashboard/roles';
import appConfig from './utils/config';
import { isSitesHost } from './lib/config';

// One project, three dashboards plus the seller websites, chosen by subdomain:
//   sellers.aajteq.com            → /seller   (old seller.aajteq.com → 308 here)
//   brand.aajteq.com              → /brand
//   distributor.aajteq.com        → /distributor   (brand-distributor.aajteq.com too)
//   sites.aajteq.com              → Website Studio (/studio), /api/revalidate, and /s/<sub> for testing
//   <sub>.aajteq.com              → the seller's website, /s/<sub> (see "Seller websites" below)
// The visitor keeps seeing "/" in the address bar. Another dashboard's path on a role
// subdomain (e.g. brand.aajteq.com/seller) is sent back to that subdomain's own root.
// Without a role subdomain (localhost, previews) the paths work directly and "/" opens /seller.
// Also keeps the shared AUTH-T cookie fresh on every request (never on a public store page, which is cached).
function roleBase(host) {
    const hostname = (host || '').split(':')[0].toLowerCase();
    const sub = hostname.split('.')[0];
    return hostname.includes('.') ? SUBDOMAIN_TO_PATH[sub] || null : null;
}

// Paths the dashboard routing / cookie refresh never touches. Proxy runs on every request
// so each one is logged, but these pass straight through. The SEO files (robots.txt,
// sitemap.xml, manifest, Open Graph image) live at the app root and must not be
// rewritten to /seller/robots.txt etc. on a role subdomain.
const PASS_THROUGH = /^\/(_next|favicon\.ico|images|icons|fonts|sounds|api|robots\.txt$|sitemap\.xml$|manifest\.webmanifest$|opengraph-image|twitter-image)/;

// Seller websites (formerly the ../seller-sites project) arrive in two ways:
//   1. From the main site (../client lib/proxy/subdomain.js, SELLER_SITE_ORIGIN): <sub>.aajteq.com/<path> is
//      rewritten here with the request header  x-seller-subdomain: <sub>. We rewrite it to /s/<sub>/<path>.
//   2. Directly, for testing / previews: /s/<sub>/<path> on sites.aajteq.com or localhost.
// Either way the pages read the store from `x-site-sub` (always set here, never trusted from the client) and
// `x-site-via` ('subdomain' | 'direct'). The header only picks which PUBLIC store to render; nothing private
// ever depends on it. /studio, /api and static files are never rewritten to a store.
const SUB = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const SITES_OWN = /^\/(?:studio|api|_next|favicon\.ico|icon|assets)(?:\/|$)/;
const STORE_PATH = /^\/s\/([^/]+)/;

// [sellers-nextjs] 2026-12-10T10:00:00.000Z GET sellers.aajteq.com/orders?x=1 ip=1.2.3.4 "Mozilla/5.0 ..."
function logRequest(req) {
    const { pathname, search } = req.nextUrl;
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || '-';
    const ua = req.headers.get('user-agent') || '-';
    const store = req.headers.get('x-seller-subdomain');
    console.log(`[sellers-nextjs] ${new Date().toISOString()} ${req.method} ${req.headers.get('host') || ''}${pathname}${search}${store ? ` store=${store}` : ''} ip=${ip} "${ua}"`);
}

// Seller websites + the Website Studio. Returns a response, or null when the request is not for them.
function sitesRoute(req, headers, onSitesHost) {
    const url = req.nextUrl;
    const path = url.pathname;
    const fromHeader = String(req.headers.get('x-seller-subdomain') || '').trim().toLowerCase();
    let res = null;

    if (fromHeader && SUB.test(fromHeader) && !SITES_OWN.test(path) && !path.startsWith('/s/')) {
        headers.set('x-site-sub', fromHeader);
        headers.set('x-site-via', 'subdomain');
        const target = url.clone();
        target.pathname = `/s/${fromHeader}${path === '/' ? '' : path}`;
        res = NextResponse.rewrite(target, { request: { headers } });
    } else if (STORE_PATH.test(path) && (onSitesHost || fromHeader || !roleBase(req.headers.get('host')))) {
        const sub = path.match(STORE_PATH)[1];
        if (SUB.test(sub)) {
            headers.set('x-site-sub', sub);
            headers.set('x-site-via', fromHeader ? 'subdomain' : 'direct');
        }
        res = NextResponse.next({ request: { headers } });
    } else if (onSitesHost) {
        if (PASS_THROUGH.test(path) || path === '/studio' || path.startsWith('/studio/') || path === '/s') {
            res = NextResponse.next({ request: { headers } });
        } else if (path === '/') {
            const target = url.clone();
            target.pathname = '/s'; // this host's own landing page
            res = NextResponse.rewrite(target, { request: { headers } });
        } else if (ROLE_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) {
            // the dashboards are not served on sites.aajteq.com
            return NextResponse.redirect(`https://sellers.${appConfig.domain}/`, 307);
        } else {
            res = NextResponse.next({ request: { headers } }); // → 404 (app/not-found.js)
        }
    } else if (path === '/studio' || path.startsWith('/studio/')) {
        if (roleBase(req.headers.get('host'))) {
            // sellers.aajteq.com/studio etc. → the Studio's own host, which reads the same .aajteq.com cookies
            return NextResponse.redirect(`https://sites.${appConfig.domain}${path}${url.search}`, 307);
        }
        res = NextResponse.next({ request: { headers } }); // localhost / previews
    }
    if (!res) return null;

    // the draft preview and the Studio are for the seller only: never cached by a CDN or the browser
    if (url.searchParams.has('preview') || path.startsWith('/studio')) res.headers.set('Cache-Control', 'private, no-store');
    if (path.startsWith('/studio')) res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    // keep the Studio's sign-in fresh; public store pages never set cookies (they are cached)
    return headers.has('x-site-sub') ? res : refreshAuthCookie(req, res);
}

export default function middleware(req) {
    logRequest(req);

    // x-site-* are set only here; never accept them from the outside
    const headers = new Headers(req.headers);
    headers.delete('x-site-sub');
    headers.delete('x-site-via');

    const hostname = (req.headers.get('host') || '').split(':')[0].toLowerCase();
    const site = sitesRoute(req, headers, isSitesHost(hostname));
    if (site) return site;

    if (PASS_THROUGH.test(req.nextUrl.pathname)) return NextResponse.next({ request: { headers } });

    // Old address: seller.aajteq.com/* → sellers.aajteq.com/* (same path and query).
    if (hostname === `seller.${appConfig.domain}`) {
        const { pathname, search } = req.nextUrl;
        return NextResponse.redirect(`https://sellers.${appConfig.domain}${pathname}${search}`, 308);
    }

    const url = req.nextUrl.clone();
    const base = roleBase(req.headers.get('host'));
    const path = url.pathname;
    const otherDashboard = ROLE_PATHS.find((p) => p !== base && (path === p || path.startsWith(`${p}/`)));

    let response;
    if (base && otherDashboard) {
        url.pathname = '/';
        response = NextResponse.redirect(url);
    } else if (base && !(path === base || path.startsWith(`${base}/`))) {
        url.pathname = path === '/' ? base : `${base}${path}`;
        response = NextResponse.rewrite(url, { request: { headers } });
    } else if (!base && path === '/') {
        url.pathname = '/seller';
        response = NextResponse.rewrite(url, { request: { headers } });
    } else {
        response = NextResponse.next({ request: { headers } });
    }
    return refreshAuthCookie(req, response);
}

export const config = {
    matcher: ['/:path*'],
};
