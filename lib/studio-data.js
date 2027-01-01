// Server side of the Website Studio: verifies the seller dashboard's cookies and loads everything in one call
// (POST /seller/storefront/studio, backend B8). Older APIs: /seller/login + /seller/storefront/get + public products.
import { API_ORIGIN } from './config';
import { slimProducts, categoriesOf } from './products';
import { realImage } from './links';

async function post(path, token, body) {
  const res = await fetch(`${API_ORIGIN}${path}`, {
    method: 'POST',
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', accept: 'application/json', 'user-agent': 'AajTeq-SellerSites/1.0' },
    body: JSON.stringify(body || {}),
  });
  if (res.status === 404) return { missing: true };
  const json = await res.json().catch(() => null);
  return { ok: res.ok, data: json?.data ?? null };
}

const result = (d, products) => {
  const slim = slimProducts(products);
  return {
    ok: true,
    initial: {
      draft: d.draft || null,
      revision: Number(d.revision) || 0,
      published: Boolean(d.published),
      published_engine: d.published_engine || null,
      version: d.version || 0,
      preview_token: d.preview_token || null,
      store: {
        seller_id: d.store.seller_id,
        sub_dom: d.store.sub_dom,
        name: d.store.name || d.store.sub_dom,
        logo: realImage(d.store.logo),
        banner: realImage(d.store.banner),
        bio: d.store.bio || '',
      },
      products: slim,
      categories: Array.isArray(d.categories) && d.categories.length ? d.categories.filter((c) => c?.name) : categoriesOf(slim),
    },
  };
};

/** -> { ok: true, initial } | { ok: false, reason: 'signin' | 'no-domain' | 'error' } */
export async function loadStudio(cookieStore) {
  const token = cookieStore.get('AUTH-T')?.value;
  const session_id = cookieStore.get('seller-token')?.value || undefined;
  if (!token) return { ok: false, reason: 'signin' };
  try {
    const r = await post('/seller/storefront/studio', token, { session_id });
    if (!r.missing) {
      const d = r.data;
      if (!d || d.status === false || !d.store) return { ok: false, reason: 'signin' };
      if (!d.store.sub_dom || d.store.sub_dom === 'no-domain') return { ok: false, reason: 'no-domain' };
      return result(d, d.products);
    }
    // older API: needs the 3-hour seller session
    if (!session_id) return { ok: false, reason: 'signin' };
    const login = await post('/seller/login', token, { session_id });
    const ld = login.data;
    if (!ld || ld.status === false) return { ok: false, reason: 'signin' };
    const subDom = ld.seller?.sub_dom;
    if (!subDom || subDom === 'no-domain') return { ok: false, reason: 'no-domain' };
    const [got, storeRes] = await Promise.all([
      post('/seller/storefront/get', token, { session_id }),
      fetch(`${API_ORIGIN}/storefront/get-store?id=${encodeURIComponent(subDom)}`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null),
    ]);
    const info = storeRes?.data?.storeInfo || {};
    const sellerId = ld.seller?.seller_id || info.seller_id;
    const pages = sellerId ? await Promise.all([0, 24, 48, 72].map((o) => fetch(`${API_ORIGIN}/storefront/list-product?seller_id=${sellerId}&offset=${o}&limit=24`, { cache: 'no-store' }).then((x) => x.json()).catch(() => null))) : [];
    return result({
      draft: got.data?.draft || null,
      revision: got.data?.revision || 0,
      published: Boolean(got.data?.published),
      published_engine: got.data?.published?.engine || null,
      version: got.data?.version || 0,
      preview_token: got.data?.preview_token || null,
      store: { seller_id: sellerId, sub_dom: subDom, name: ld.store?.name, logo: ld.store?.img, banner: ld.store?.banner, bio: info.desc || '' },
    }, pages.flatMap((p) => p?.data?.list || []));
  } catch (e) {
    console.error('[studio] load failed', e.message);
    return { ok: false, reason: 'error' };
  }
}
