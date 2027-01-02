// Server-side data for a seller's public home page. One call to GET /storefront/site (backend B6); if the API
// does not have it yet, the same data from get-store + published + list-product pages in parallel.
// Cached 60 s per store (tag `site:<sub>`, cleared on publish by /api/revalidate). Previews are never cached.
import { cache } from 'react';
import { API_ORIGIN, isSub } from './config';
import { slimProducts, categoriesOf } from './products';
import { normalizeConfig, isSiteDesign, defaultConfig } from './schema';
import { convertLegacy, isLegacyDesign } from './legacy';
import { realImage } from './links';

export const siteTag = (sub) => `site:${sub}`;
const TIMEOUT = 8000;

async function getJson(path, { tag, preview } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(`${API_ORIGIN}${path}`, {
      signal: ctrl.signal,
      headers: { accept: 'application/json', 'user-agent': 'AajTeq-SellerSites/1.0' },
      ...(preview ? { cache: 'no-store' } : { next: { revalidate: 60, tags: tag ? [tag] : [] } }),
    });
    if (res.status === 404) return { missing: true };
    if (!res.ok) throw new Error(`API ${res.status} for ${path}`);
    const body = await res.json();
    return { data: body?.data || null };
  } finally {
    clearTimeout(t);
  }
}

async function fromSiteEndpoint(sub, preview) {
  const q = `/storefront/site?id=${encodeURIComponent(sub)}${preview ? `&preview=${encodeURIComponent(preview)}` : ''}`;
  const r = await getJson(q, { tag: siteTag(sub), preview: Boolean(preview) });
  if (r.missing) return undefined; // endpoint not deployed yet
  const d = r.data;
  if (!d || d.status === false || !d.store) return null; // no such store
  return {
    store: d.store,
    config: d.config || null,
    version: d.version || 0,
    published_at: d.published_at || null,
    products: d.products || [],
    categories: d.categories || null,
    preview: Boolean(d.preview),
  };
}

async function fromLegacyEndpoints(sub) {
  const tag = siteTag(sub);
  const store = await getJson(`/storefront/get-store?id=${encodeURIComponent(sub)}`, { tag });
  const info = store.data?.storeInfo;
  if (!info?.seller_id) return null;
  const id = info.seller_id;
  const [pub, ...pages] = await Promise.all([
    getJson(`/storefront/published?id=${id}`, { tag }).catch(() => ({})),
    ...[0, 24, 48, 72].map((offset) => getJson(`/storefront/list-product?seller_id=${id}&offset=${offset}&limit=24`, { tag }).catch(() => ({}))),
  ]);
  const products = pages.flatMap((p) => (Array.isArray(p.data?.list) ? p.data.list : []));
  return {
    store: { seller_id: id, name: info.name, logo: info.has_img === false ? '' : info.img, banner: info.has_banner === false ? '' : info.banner, desc: info.desc || '', store_url: info.store_url, products_count: info.public_products ?? info.products },
    config: pub.data?.config || null,
    version: pub.data?.version || 0,
    published_at: pub.data?.publishedAt || null,
    products,
    categories: null,
    preview: false,
  };
}

/**
 * Everything the home page needs, or null when there is no such store.
 *   config     render-ready seller-site design (the published one, or the default design)
 *   published  true when the seller published a design (the page is then indexable)
 */
export async function getSite(sub, { preview = '' } = {}) {
  if (!isSub(sub)) return null;
  let raw;
  try {
    raw = await fromSiteEndpoint(sub, preview);
  } catch (e) {
    console.error('[site] /storefront/site failed', sub, e.message);
    raw = undefined;
  }
  if (raw === undefined) raw = await fromLegacyEndpoints(sub);
  if (!raw) return null;

  // Vacation mode (GET /storefront/site → data.store.vacation_mode): products stay listed but
  // nothing can be ordered. The API already sends isAvailable "inactive"; this makes sure of it.
  const vacation = raw.store?.vacation_mode === true;
  const products = slimProducts(raw.products).map((p) => (vacation ? { ...p, in_stock: false } : p));
  const categories = Array.isArray(raw.categories) && raw.categories.length ? raw.categories.filter((c) => c?.name) : categoriesOf(products);
  const s = raw.store;
  const seed = { sub, name: s.name || sub, logo: realImage(s.logo), banner: realImage(s.banner), bio: s.desc || '' };
  let config;
  let kind = 'default';
  if (isSiteDesign(raw.config)) { config = normalizeConfig(raw.config, seed); kind = 'site'; } else if (isLegacyDesign(raw.config)) { config = convertLegacy(raw.config, seed); kind = 'legacy'; } else config = defaultConfig(seed);
  return {
    sub,
    store: { seller_id: s.seller_id, name: s.name || sub, logo: seed.logo, banner: seed.banner, bio: s.desc || '', products_count: s.products_count ?? products.length, vacation_mode: vacation },
    config,
    kind,
    published: Boolean(raw.config) && !raw.preview,
    preview: Boolean(raw.preview),
    version: raw.version,
    published_at: raw.published_at,
    products,
    categories,
  };
}

/** Same as getSite, deduplicated within one request (metadata + page). */
export const loadSite = cache((sub, preview = '') => getSite(sub, { preview }));
