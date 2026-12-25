// Per-dashboard SEO: <head> metadata and schema.org JSON-LD for the public sign-in page
// of sellers.aajteq.com / brand.aajteq.com / distributor.aajteq.com.
// Crawlers never carry the AUTH-T cookie, so what they index is the sign-in screen.
import { headers } from 'next/headers';
import { BRAND, ROLE_SEO, originFromHost, jsonLd } from '../../utils/brand';

async function originFor(role) {
    return originFromHost((await headers()).get('host'), role);
}

// app/opengraph-image.js. Listed explicitly: a page-level openGraph object replaces the
// inherited one, image included.
const SHARE_IMAGE = { url: '/opengraph-image', width: 1200, height: 630, alt: `${BRAND.name} Seller Hub`, type: 'image/png' };

export async function roleMetadata(role) {
    const seo = ROLE_SEO[role] || ROLE_SEO.seller;
    const origin = await originFor(role);
    return {
        metadataBase: new URL(origin),
        title: { absolute: seo.title },
        description: seo.description,
        keywords: seo.keywords,
        applicationName: seo.shortName,
        alternates: { canonical: '/' },
        openGraph: {
            type: 'website',
            url: '/',
            siteName: BRAND.name,
            title: seo.title,
            description: seo.description,
            locale: BRAND.locale,
            images: [SHARE_IMAGE],
        },
        twitter: {
            card: 'summary_large_image',
            title: seo.title,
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
