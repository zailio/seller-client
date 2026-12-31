import { NextResponse } from 'next/server';
import { refreshAuthCookie } from './proxy/cookie';
import { SUBDOMAIN_TO_PATH, ROLE_PATHS } from './app/_dashboard/roles';
import appConfig from './utils/config';

// One project, three dashboards, chosen by subdomain:
//   sellers.aajteq.com            → /seller   (old seller.aajteq.com → 308 here)
//   brand.aajteq.com              → /brand
//   distributor.aajteq.com        → /distributor   (brand-distributor.aajteq.com too)
// The visitor keeps seeing "/" in the address bar. Another dashboard's path on a role
// subdomain (e.g. brand.aajteq.com/seller) is sent back to that subdomain's own root.
// Without a role subdomain (localhost, previews) the paths work directly and "/" opens /seller.
// Also keeps the shared AUTH-T cookie fresh on every request.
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

// [sellers-nextjs] 2026-12-10T10:00:00.000Z GET sellers.aajteq.com/orders?x=1 ip=1.2.3.4 "Mozilla/5.0 ..."
function logRequest(req) {
    const { pathname, search } = req.nextUrl;
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || '-';
    const ua = req.headers.get('user-agent') || '-';
    console.log(`[sellers-nextjs] ${new Date().toISOString()} ${req.method} ${req.headers.get('host') || ''}${pathname}${search} ip=${ip} "${ua}"`);
}

export default function middleware(req) {
    logRequest(req);
    if (PASS_THROUGH.test(req.nextUrl.pathname)) return NextResponse.next();

    // Old address: seller.aajteq.com/* → sellers.aajteq.com/* (same path and query).
    const hostname = (req.headers.get('host') || '').split(':')[0].toLowerCase();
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
        response = NextResponse.rewrite(url);
    } else if (!base && path === '/') {
        url.pathname = '/seller';
        response = NextResponse.rewrite(url);
    } else {
        response = NextResponse.next();
    }
    return refreshAuthCookie(req, response);
}

export const config = {
    matcher: ['/:path*'],
};
