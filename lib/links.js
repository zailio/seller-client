// Link safety for seller websites. Everything a seller types as a link passes through here (client AND
// renderer; the API sanitises again on save).
//
// Allowed: https:, http:, relative /paths, #anchors, tel:, mailto:, wa.me. Everything else is dropped.
// The website has a single page (the home page), so:
//   "/"            -> the home page of this website
//   "#faq"         -> a section on this page
//   "/offers" etc. -> that page on aajteq.com (same tab)
//   https://…      -> aajteq.com (same tab) or another site (new tab)
import { MAIN_ORIGIN } from './config';

const DANGEROUS = /^\s*(javascript|vbscript|data|file|blob):/i;
const AAJTEQ_HOST = /(^|\.)aajteq\.com$/i;

/**
 * Returns { href, newTab, kind } or null.
 *   kind: 'home' | 'anchor' | 'aajteq' | 'external' | 'contact'
 */
export function resolveLink(value, { home = '/' } = {}) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 1000 || DANGEROUS.test(raw) || raw.startsWith('//') || /[\u0000-\u001f\s]/.test(raw)) return null;
  if (raw === '/' || raw === '/home') return { href: home, newTab: false, kind: 'home' };
  if (raw.startsWith('#')) return /^#[\w-]{1,80}$/.test(raw) ? { href: raw, newTab: false, kind: 'anchor' } : null;
  if (raw.startsWith('/')) return { href: `${MAIN_ORIGIN}${raw}`, newTab: false, kind: 'aajteq' };
  if (/^(mailto:|tel:)/i.test(raw)) return { href: raw, newTab: false, kind: 'contact' };
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      const ours = AAJTEQ_HOST.test(u.hostname);
      return { href: u.toString(), newTab: !ours, kind: ours ? 'aajteq' : 'external' };
    } catch {
      return null;
    }
  }
  // bare text ("category/shoes") = a path on aajteq.com
  if (/^[\w\-./?=&%]+$/.test(raw)) return { href: `${MAIN_ORIGIN}/${raw.replace(/^\/+/, '')}`, newTab: false, kind: 'aajteq' };
  return null;
}

/** Only https images (uploaded to the AajTeq image server, or any https image the seller pasted). */
export function safeImage(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 1000) return '';
  if (/^https:\/\//i.test(raw) && !/[\s"'<>\\]/.test(raw)) return raw;
  return '';
}

/** The API's "no picture" fallback is never a real logo / banner. */
export const realImage = (value) => (/\/api\/fallback\//.test(String(value || '')) ? '' : safeImage(value));

export function whatsappUrl(number, message = '') {
  let digits = String(number || '').replace(/\D/g, '');
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 11 || digits.length > 13) return null;
  return `https://wa.me/${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

export const validWhatsapp = (number) => Boolean(whatsappUrl(number));

export function telUrl(number) {
  const digits = String(number || '').replace(/[^\d+]/g, '');
  return digits.length >= 10 ? `tel:${digits}` : null;
}

export const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || ''));

/** YouTube watch / share / shorts URL -> privacy-enhanced embed URL (only YouTube is embedded). */
export function youtubeEmbed(url) {
  const raw = String(url || '').trim();
  const m = raw.match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/i);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : null;
}
