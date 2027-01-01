import { cookies } from 'next/headers';
import { revalidateTag } from 'next/cache';
import { API_ORIGIN } from '@/lib/config';
import { siteTag } from '@/lib/site-data';

// POST /api/revalidate (from the Studio after publishing): clears the cached public home page of the
// SIGNED-IN seller's store, so the new design shows immediately. The store comes from the API, never the request.
export async function POST() {
  const jar = await cookies();
  const token = jar.get('AUTH-T')?.value;
  const session_id = jar.get('seller-token')?.value;
  if (!token) return Response.json({ ok: false }, { status: 401 });
  const call = (path, body) => fetch(`${API_ORIGIN}${path}`, {
    method: 'POST', cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then(async (r) => (r.ok ? (await r.json())?.data : null)).catch(() => null);
  let sub = null;
  if (session_id) {
    const d = await call('/seller/login', { session_id });
    if (d?.status) sub = d.seller?.sub_dom;
  }
  if (!sub) {
    const d = await call('/seller/storefront/studio', { session_id, lite: true });
    if (d?.status !== false) sub = d?.store?.sub_dom;
  }
  if (!sub || sub === 'no-domain') return Response.json({ ok: false }, { status: 403 });
  revalidateTag(siteTag(sub), { expire: 0 });
  return Response.json({ ok: true });
}
