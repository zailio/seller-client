// Theme -> CSS custom properties on the site root. Every colour passes normalizeHex, so a design can never
// inject CSS. Text colours are auto-fixed when their contrast is below 4.5:1.
import { FONT_PAIRS, RADII, fontStack, getFontPair, fontHref } from './fontPairs';
import { normalizeHex, readableOn, contrastRatio } from './utils';

export { FONT_PAIRS, RADII, fontHref };

export const SPACING = { compact: { y: '32px', gap: '12px' }, comfortable: { y: '56px', gap: '18px' }, spacious: { y: '88px', gap: '26px' } };
const SHADOWS = { none: 'none', soft: '0 6px 24px rgba(15, 23, 42, 0.08)', strong: '0 14px 40px rgba(15, 23, 42, 0.18)' };
const BUTTON_RADII = { sharp: '2px', soft: '10px', pill: '999px' };
const RATIOS = ['1/1', '4/5', '3/4', '16/9'];

export const safeColor = (value, fallback) => normalizeHex(value, fallback);

/** Text colour that stays readable on `bg` (keeps `preferred` when its contrast is at least 4.5:1). */
export function readableText(bg, preferred) {
  const b = normalizeHex(bg, '#ffffff');
  if (preferred) {
    const p = normalizeHex(preferred, '');
    if (p && contrastRatio(p, b) >= 4.5) return p;
  }
  return readableOn(b);
}

export function themeVars(theme = {}) {
  const c = theme.colors || {};
  const pair = getFontPair(theme.fonts);
  const r = RADII[theme.radius] || RADII.soft;
  const s = SPACING[theme.spacing] || SPACING.comfortable;
  const bg = safeColor(c.background, '#ffffff');
  const surface = safeColor(c.surface, '#f6f7f9');
  const text = readableText(bg, c.text);
  const primary = safeColor(c.primary, '#111827');
  const button = safeColor(c.button, primary);
  const container = Math.min(1600, Math.max(900, Number(theme.container) || 1200));
  return {
    '--st-bg': bg,
    '--st-surface': surface,
    '--st-text': text,
    '--st-muted': safeColor(c.muted, '#6b7280'),
    '--st-primary': primary,
    '--st-on-primary': readableOn(primary),
    '--st-secondary': safeColor(c.secondary, '#374151'),
    '--st-accent': safeColor(c.accent, '#f59e0b'),
    '--st-on-accent': readableOn(safeColor(c.accent, '#f59e0b')),
    '--st-button': button,
    '--st-button-text': readableText(button, c.buttonText),
    '--st-border': `color-mix(in srgb, ${text} 12%, ${bg})`,
    '--st-border-strong': `color-mix(in srgb, ${text} 24%, ${bg})`,
    '--st-soft': `color-mix(in srgb, ${primary} 10%, ${bg})`,
    '--st-font-heading': fontStack(pair.heading),
    '--st-font-body': fontStack(pair.body),
    '--st-r-sm': r.sm,
    '--st-r-md': r.md,
    '--st-r-lg': r.lg,
    '--st-r-btn': BUTTON_RADII[theme.buttonRadius] || r.btn,
    '--st-section-y': s.y,
    '--st-gap': s.gap,
    '--st-shadow': SHADOWS[theme.shadow] || 'none',
    '--st-container': `${container}px`,
    '--st-ratio': RATIOS.includes(theme.imageRatio) ? theme.imageRatio : '1/1',
    '--st-cols': String(Math.min(6, Math.max(2, Number(theme.columnsDesktop) || 4))),
    '--st-cols-mobile': String(Math.min(3, Math.max(1, Number(theme.columnsMobile) || 2))),
  };
}
