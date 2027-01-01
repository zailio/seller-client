// Addresses of the rest of AajTeq. Public by design (they appear in every page's links).
const trim = (v) => String(v || '').replace(/\/+$/, '');

export const MAIN_ORIGIN = trim(process.env.NEXT_PUBLIC_MAIN_ORIGIN || 'https://aajteq.com');
export const API_ORIGIN = trim(process.env.NEXT_PUBLIC_API_ORIGIN || 'https://api.aajteq.com');
export const DASHBOARD_URL = trim(process.env.NEXT_PUBLIC_DASHBOARD_URL || 'https://sellers.aajteq.com');
/** Seller sites live at <sub>.<SITE_DOMAIN>. */
export const SITE_DOMAIN = process.env.NEXT_PUBLIC_SITE_DOMAIN || 'aajteq.com';

export const siteUrl = (sub) => `https://${sub}.${SITE_DOMAIN}`;
export const productUrl = (id) => `${MAIN_ORIGIN}/product/${encodeURIComponent(id)}`;
export const storeInfoUrl = (sub) => `${MAIN_ORIGIN}/store-info/${encodeURIComponent(sub)}`;
/** Category cards: always the store's own listing on aajteq.com, filtered by category. */
export const categoryUrl = (sub, name) => `${storeInfoUrl(sub)}?category=${encodeURIComponent(name)}`;
export const searchUrl = (q) => `${MAIN_ORIGIN}/search?q=${encodeURIComponent(q)}`;

/** Subdomains are lowercase letters, digits and hyphens. */
export const isSub = (v) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(String(v || ''));

/** The host that serves the Website Studio (/studio) and this project's seller-website pages directly. */
export const SITES_HOST = (process.env.NEXT_PUBLIC_SITES_HOST || `sites.${SITE_DOMAIN}`).toLowerCase();
export const isSitesHost = (host) => String(host || '').split(':')[0].toLowerCase() === SITES_HOST;
