// Designs published with the OLD dashboard editor (Storefront Studio) have no `engine` and their own schema
// (version, theme, brand, announcement, header, sections, categories, footer, seo, catalog). They are never
// rendered. What maps cleanly is carried into a new default design:
//   brand name / logo / tagline / favicon, theme colours, announcement texts, contact details, SEO.
import { defaultConfig, isSiteDesign } from './schema';
import { isHex, normalizeHex, uid } from './utils';
import { realImage } from './links';

export const isLegacyDesign = (c) => Boolean(c && typeof c === 'object' && !isSiteDesign(c) && (Array.isArray(c.sections) || c.theme || c.brand));

const text = (v, max) => String(v || '').trim().slice(0, max);
const hex = (v) => (isHex(v) ? normalizeHex(v) : null);

/** New default design + the values of an old design. `seed` = store info (name, logo, banner, bio, sub). */
export function convertLegacy(old, seed = {}) {
  const b = old?.brand || {};
  const t = old?.theme || {};
  const cfg = defaultConfig({ ...seed, name: text(b.name, 60) || seed.name, tagline: text(b.tagline, 140) || seed.tagline, logo: realImage(b.logo) || seed.logo });
  if (realImage(b.favicon)) cfg.brand.favicon = realImage(b.favicon);
  const c = cfg.theme.colors;
  const map = { primary: 'primary', accent: 'accent', background: 'background', surface: 'surface', text: 'text', muted: 'muted' };
  Object.entries(map).forEach(([from, to]) => { if (hex(t[from])) c[to] = hex(t[from]); });
  if (hex(t.primary)) c.button = hex(t.primary);
  if (['sharp', 'soft', 'round', 'pill'].includes(t.radius)) cfg.theme.radius = t.radius;
  if (typeof t.fonts === 'string') cfg.theme.fonts = t.fonts;
  cfg.theme.preset = 'custom';
  const a = old?.announcement || {};
  const items = (Array.isArray(a.items) ? a.items : []).map((i) => text(i?.text, 120)).filter(Boolean).slice(0, 5);
  if (items.length) {
    cfg.announcement = { enabled: a.enabled !== false, items: items.map((x) => ({ id: uid('an'), text: x, link: '' })), bg: hex(a.bg) || '', color: hex(a.color) || '' };
  }
  cfg.contact = { phone: text(b.phone, 20), whatsapp: text(b.whatsapp, 20), email: text(b.email, 120), address: text(b.address, 300) };
  const seo = old?.seo || {};
  cfg.seo = { title: text(seo.title, 70), description: text(seo.description, 200), image: realImage(seo.image) };
  return cfg;
}
