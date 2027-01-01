'use client';

// Studio -> AajTeq API. Authenticated with the seller dashboard's cookies on .aajteq.com:
//   AUTH-T        login token  -> Authorization: Bearer
//   seller-token  seller session_id (3 h; the API also accepts AUTH-T alone, backend B9)
import { API_ORIGIN } from '../../lib/config';

export function readCookie(name) {
  if (typeof document === 'undefined') return '';
  const row = document.cookie.split('; ').find((r) => r.startsWith(`${name}=`));
  return row ? decodeURIComponent(row.slice(name.length + 1)) : '';
}

export class ApiError extends Error {
  constructor(message, status = 0, body = null) { super(message); this.status = status; this.body = body; }
}

async function call(path, { body, form } = {}) {
  const token = readCookie('AUTH-T');
  const session_id = readCookie('seller-token') || undefined;
  let res;
  try {
    res = await fetch(`${API_ORIGIN}${path}`, {
      method: 'POST',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(form ? {} : { 'Content-Type': 'application/json' }) },
      body: form || JSON.stringify({ session_id, ...(body || {}) }),
    });
  } catch {
    throw new ApiError('No connection. Check your internet and try again.');
  }
  let json = null;
  try { json = await res.json(); } catch { /* not json */ }
  const data = json?.data ?? json;
  if (res.status === 409 || data?.conflict) throw new ApiError(data?.message || 'This design was changed in another window.', 409, data);
  if (res.status === 429) throw new ApiError('Saving too often. Wait a moment.', 429, data);
  if (!res.ok || json?.status === false || data?.status === false) throw new ApiError(data?.message || 'Something went wrong. Try again.', res.status, data);
  return data;
}

export const studioApi = {
  open: () => call('/seller/storefront/studio'),
  save: (config, revision, force = false) => call('/seller/storefront/save', { body: { config, revision, force } }),
  publish: () => call('/seller/storefront/publish'),
  versions: () => call('/seller/storefront/versions'),
  restore: (version, publish) => call('/seller/storefront/versions/restore', { body: { version, publish } }),
  async upload(file, kind = 'banner') {
    const form = new FormData();
    form.append('file', file);
    form.append('kind', kind);
    const token = readCookie('AUTH-T');
    let res;
    try {
      res = await fetch(`${API_ORIGIN}/api/get_url`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
    } catch {
      throw new ApiError('No connection. Check your internet and try again.');
    }
    const json = await res.json().catch(() => null);
    if (json?.placeholder) throw new ApiError('The image server is not working right now. Try again in a few minutes.');
    if (!res.ok || !json?.url || !/^https:\/\//.test(json.url)) throw new ApiError(json?.message && json.message !== 'error' ? json.message : 'Image upload failed. Try another image.');
    return json.url;
  },
  /** Clears this site's cached public page so the new design shows immediately. */
  async refreshPublic() {
    try { await fetch('/api/revalidate', { method: 'POST', credentials: 'same-origin' }); } catch { /* the page refreshes within 60 s anyway */ }
  },
};
