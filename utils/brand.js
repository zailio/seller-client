// AajTeq brand + SEO constants. The single place the product name, domain and
// search copy live: layout metadata, JSON-LD, robots, sitemap, manifest and the
// Open Graph image all read from here.
import config from './config';

export const BRAND = Object.freeze({
    name: 'AajTeq',
    legalName: 'AajTeq',
    domain: config.domain, // aajteq.com (NEXT_PUBLIC_COOKIE_DOMAIN)
    siteUrl: config.client_url, // the customer marketplace
    themeColor: '#0f172a',
    accent: '#4f46e5',
    locale: 'en_IN',
    lang: 'en-IN',
});

// Search copy per dashboard. Keys match ROLES in app/_dashboard/roles.js.
export const ROLE_SEO = Object.freeze({
    seller: {
        subdomain: 'sellers',
        name: 'AajTeq Seller Hub',
        title: 'AajTeq Seller Hub — Sell Online on AajTeq',
        shortName: 'AajTeq Seller',
        description:
            'Sell online on AajTeq. List products, manage orders and inventory, ship with Delhivery pickups, run coupons and festival offers, track payouts and design your own storefront — all from the AajTeq Seller Hub.',
        keywords: [
            'AajTeq seller', 'AajTeq Seller Hub', 'sell on AajTeq', 'AajTeq seller login', 'AajTeq seller registration',
            'sell online India', 'online seller dashboard', 'ecommerce seller panel', 'start online store',
            'seller inventory management', 'order management', 'Delhivery shipping for sellers',
            'seller payouts', 'storefront builder', 'marketplace seller',
        ],
    },
    brand: {
        subdomain: 'brand',
        name: 'AajTeq Brand Portal',
        title: 'AajTeq Brand Portal — Grow Your Brand on AajTeq',
        shortName: 'AajTeq Brand',
        description:
            'The AajTeq Brand Portal: manage your catalogue, distributors and brand sales across the AajTeq marketplace from one secure dashboard.',
        keywords: [
            'AajTeq brand', 'AajTeq Brand Portal', 'AajTeq brand login', 'brand registry India',
            'D2C brand dashboard', 'distributor management', 'brand sales analytics', 'sell brand online',
        ],
    },
    brand_distributor: {
        subdomain: 'distributor',
        name: 'AajTeq Distributor Portal',
        title: 'AajTeq Distributor Portal — Distribute Brands on AajTeq',
        shortName: 'AajTeq Distributor',
        description:
            'The AajTeq Distributor Portal: work with your brands, manage stock, orders and payouts across the AajTeq marketplace.',
        keywords: [
            'AajTeq distributor', 'AajTeq Distributor Portal', 'AajTeq distributor login', 'brand distributor dashboard',
            'B2B distribution India', 'distributor order management', 'wholesale distribution platform',
        ],
    },
});

// Picks the dashboard from a Host header (sellers.aajteq.com → seller). Anything else → seller.
export function roleFromHost(host) {
    const sub = String(host || '').split(':')[0].toLowerCase().split('.')[0];
    if (sub === 'brand') return 'brand';
    if (sub === 'distributor' || sub === 'brand-distributor') return 'brand_distributor';
    return 'seller';
}

// Canonical origin for a dashboard. Built from the role, never echoed from the Host
// header, so a forged Host can't move canonical / OG URLs off-site, and the
// brand-distributor.* alias canonicalises to distributor.aajteq.com.
// Local development keeps its own http://localhost:port origin.
export function originFromHost(host, role = roleFromHost(host)) {
    const raw = String(host || '').toLowerCase();
    if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(raw)) return `http://${raw}`;
    return `https://${(ROLE_SEO[role] || ROLE_SEO.seller).subdomain}.${BRAND.domain}`;
}

// schema.org structured data for a dashboard's public (sign-in) page.
export function jsonLd(role, origin) {
    const seo = ROLE_SEO[role] || ROLE_SEO.seller;
    const org = {
        '@type': 'Organization',
        '@id': `${BRAND.siteUrl}/#organization`,
        name: BRAND.name,
        legalName: BRAND.legalName,
        url: BRAND.siteUrl,
        logo: `${origin}/icons/apple-touch-icon.png`,
    };
    return {
        '@context': 'https://schema.org',
        '@graph': [
            org,
            {
                '@type': 'WebSite',
                '@id': `${origin}/#website`,
                url: `${origin}/`,
                name: seo.title,
                inLanguage: BRAND.lang,
                publisher: { '@id': org['@id'] },
            },
            {
                '@type': 'WebApplication',
                '@id': `${origin}/#app`,
                name: seo.shortName,
                url: `${origin}/`,
                description: seo.description,
                applicationCategory: 'BusinessApplication',
                operatingSystem: 'Web',
                browserRequirements: 'Requires JavaScript',
                inLanguage: BRAND.lang,
                isAccessibleForFree: true,
                offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
                provider: { '@id': org['@id'] },
            },
        ],
    };
}
