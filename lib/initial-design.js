// First design of a Studio session (shared by the server page and the Studio).
import { normalizeConfig, defaultConfig, isSiteDesign } from './schema';
import { convertLegacy, isLegacyDesign } from './legacy';

export function initialDesign(d) {
  const s = d.store;
  const seed = { sub: s.sub_dom, name: s.name, logo: s.logo, banner: s.banner, bio: s.bio };
  if (isSiteDesign(d.draft)) return { config: normalizeConfig(d.draft, seed), dirty: false, legacy: false };
  if (isLegacyDesign(d.draft)) return { config: convertLegacy(d.draft, seed), dirty: true, legacy: true };
  return { config: defaultConfig(seed), dirty: true, legacy: false };
}
