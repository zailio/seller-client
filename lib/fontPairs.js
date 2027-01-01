// Font pairs and radius scale for seller websites (ported from ../client app/dropship-store/_lib/fontPairs.js).
// Only the chosen pair is loaded, from Google Fonts with display=swap.

export const FONT_PAIRS = [
  { id: 'modern', name: 'Modern', heading: 'Inter', body: 'Inter', gf: ['Inter:wght@400;500;600;700;800'] },
  { id: 'elegant', name: 'Elegant', heading: 'Playfair Display', body: 'Inter', gf: ['Playfair+Display:wght@500;600;700', 'Inter:wght@400;500;600'] },
  { id: 'friendly', name: 'Friendly', heading: 'Poppins', body: 'Poppins', gf: ['Poppins:wght@400;500;600;700'] },
  { id: 'editorial', name: 'Editorial', heading: 'DM Serif Display', body: 'DM Sans', gf: ['DM+Serif+Display', 'DM+Sans:wght@400;500;700'] },
  { id: 'tech', name: 'Tech', heading: 'Space Grotesk', body: 'Inter', gf: ['Space+Grotesk:wght@500;600;700', 'Inter:wght@400;500;600'] },
  { id: 'boutique', name: 'Boutique', heading: 'Cormorant Garamond', body: 'Jost', gf: ['Cormorant+Garamond:wght@500;600;700', 'Jost:wght@400;500;600'] },
  { id: 'bold', name: 'Bold', heading: 'Sora', body: 'Manrope', gf: ['Sora:wght@600;700;800', 'Manrope:wght@400;500;600;700'] },
  { id: 'classic', name: 'Classic', heading: 'Merriweather', body: 'Source Sans 3', gf: ['Merriweather:wght@400;700', 'Source+Sans+3:wght@400;600;700'] },
];

export const RADII = {
  sharp: { label: 'Sharp', sm: '2px', md: '3px', lg: '4px', btn: '2px' },
  soft: { label: 'Soft', sm: '8px', md: '12px', lg: '18px', btn: '10px' },
  round: { label: 'Round', sm: '12px', md: '18px', lg: '26px', btn: '14px' },
  pill: { label: 'Pill', sm: '12px', md: '18px', lg: '26px', btn: '999px' },
};

const SYSTEM = `system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif`;
const SERIF = `Georgia, 'Times New Roman', serif`;
const SERIF_FONTS = ['Playfair Display', 'DM Serif Display', 'Cormorant Garamond', 'Merriweather'];

export const fontStack = (name) => `'${name}', ${SERIF_FONTS.includes(name) ? SERIF : SYSTEM}`;
export const getFontPair = (id) => FONT_PAIRS.find((f) => f.id === id) || FONT_PAIRS[0];

export function fontHref(theme) {
  const pair = getFontPair(theme?.fonts);
  return `https://fonts.googleapis.com/css2?${pair.gf.map((f) => `family=${f}`).join('&')}&display=swap`;
}
