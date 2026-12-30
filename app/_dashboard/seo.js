// Per-dashboard SEO: <head> metadata and schema.org JSON-LD for the public pages of
// sellers.aajteq.com / brand.aajteq.com / distributor.aajteq.com.
// Crawlers never carry the AUTH-T cookie, so what they index is the sign-in screen.
// Every real screen address (/, /orders, /orders/confirmed …) gets its own title and a
// canonical pointing at itself; any other address is a real HTTP 404.
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { BRAND, ROLE_SEO, originFromHost, jsonLd } from '../../utils/brand';
import { ROLES } from './roles';
import { ITEMS } from './items';
import { resolveRoute, buildPath } from './route';

async function originFor(role) {
    return originFromHost((await headers()).get('host'), role);
}

// app/opengraph-image.js. Listed explicitly: a page-level openGraph object replaces the
// inherited one, image included.
const SHARE_IMAGE = { url: '/opengraph-image', width: 1200, height: 630, alt: `${BRAND.name} Seller Hub`, type: 'image/png' };

// The screen for this address, or a 404. Call it before anything streams (the page has
// no loading.js), so the response status is 404 and not a 200 "soft 404".
export function requireRoute(nav, segments) {
    const route = resolveRoute(segments, nav);
    if (!route) notFound();
    return route;
}

// 'pickup-pending' → 'Pickup pending'
const tabLabel = (sub) => {
    const text = sub.replace(/[-_]+/g, ' ').trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
};

export async function roleMetadata(role, nav, segments) {
    const route = requireRoute(nav, segments);
    const seo = ROLE_SEO[role] || ROLE_SEO.seller;
    const origin = await originFor(role);
    const isHome = route.view === nav[0] && !route.sub;

    // On a role subdomain the screen is at /orders; on localhost it is at /seller/orders.
    const prefix = origin.startsWith('http://') ? (ROLES[role] || ROLES.seller).path : '';
    const canonical = buildPath(prefix, route, nav);

    const screen = [ITEMS[route.view]?.label || tabLabel(route.view), route.sub && tabLabel(route.sub)].filter(Boolean).join(' · ');
    const title = isHome ? seo.title : `${screen} — ${seo.name}`;

    return {
        metadataBase: new URL(origin),
        title: { absolute: title },
        description: seo.description,
        keywords: seo.keywords,
        applicationName: seo.shortName,
        alternates: { canonical },
        openGraph: {
            type: 'website',
            url: canonical,
            siteName: BRAND.name,
            title,
            description: seo.description,
            locale: BRAND.locale,
            images: [SHARE_IMAGE],
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description: seo.description,
            images: [SHARE_IMAGE.url],
        },
        appleWebApp: { capable: true, title: seo.shortName, statusBarStyle: 'default' },
    };
}

// Rendered as a server component next to each dashboard. "<" is escaped so the JSON
// can never close the <script> tag early.
export async function RoleJsonLd({ role }) {
    const json = JSON.stringify(jsonLd(role, await originFor(role))).replace(/</g, '\\u003c');
    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
