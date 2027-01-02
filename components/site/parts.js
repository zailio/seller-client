// Shared building blocks of the website renderer. No hooks, no event handlers: these render as Server Components
// on the public site and as part of the client tree in the Studio preview.
//
// `rc` (render context) is passed explicitly instead of React context so the same code runs in both places:
//   { config, products, categories, sub, home, mode: 'public' | 'studio', edit, device }
import {
  FiTruck, FiShield, FiRefreshCw, FiStar, FiHeart, FiGift, FiClock, FiHeadphones, FiAward, FiTag, FiPhone, FiMail, FiMapPin,
  FiCheckCircle, FiPackage, FiSmile, FiZap, FiInstagram, FiFacebook, FiYoutube, FiTwitter, FiLinkedin, FiGlobe, FiSend,
} from 'react-icons/fi';
import { FaWhatsapp, FaPinterest, FaRupeeSign } from 'react-icons/fa';
import { resolveLink, safeImage } from '../../lib/links';
import { productUrl } from '../../lib/config';
import { inr, percentOff } from '../../lib/products';
import { SPACING_LIMITS } from '../../lib/schema';
import { targetAttrs, fieldAttrs, SelectionChip } from './edit';
import { PaddingBands, MarginBands } from './spacing';
import Rail from './Rail';
import s from './site.module.css';

export const cx = (...c) => c.filter(Boolean).join(' ');
export const hex = (v) => (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(v || '')) ? v : undefined);
export const clamp = (v, lo, hi, d) => { const n = Number(v); return v !== '' && v !== null && v !== undefined && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export const ICONS = {
  truck: FiTruck, shield: FiShield, refresh: FiRefreshCw, star: FiStar, heart: FiHeart, gift: FiGift, clock: FiClock,
  headset: FiHeadphones, award: FiAward, tag: FiTag, phone: FiPhone, mail: FiMail, map: FiMapPin, check: FiCheckCircle,
  package: FiPackage, smile: FiSmile, zap: FiZap, cash: FaRupeeSign, whatsapp: FaWhatsapp,
};
export const ICON_NAMES = Object.keys(ICONS);
export function Icon({ name, size = 20 }) {
  const C = ICONS[name] || FiStar;
  return <C size={size} aria-hidden="true" />;
}
export const SOCIAL_ICONS = {
  instagram: FiInstagram, facebook: FiFacebook, youtube: FiYoutube, x: FiTwitter, linkedin: FiLinkedin, website: FiGlobe,
  telegram: FiSend, pinterest: FaPinterest, whatsapp: FaWhatsapp,
};
export { FaWhatsapp, FiPhone, FiMail, FiMapPin };

/**
 * A link typed by the seller. Unsafe links render as plain text. In the Studio's "Try it" mode everything except
 * #anchors opens in a new tab, so the Studio itself never navigates away.
 */
export function SiteLink({ rc, href, children, className, ...rest }) {
  const link = resolveLink(href, { home: rc?.home || '/' });
  if (!link) return <span className={className} {...rest}>{children}</span>;
  const newTab = link.newTab || (rc?.mode === 'studio' && link.kind !== 'anchor');
  return (
    <a href={link.href} className={className} {...(newTab ? { target: '_blank', rel: link.kind === 'external' ? 'noopener noreferrer nofollow' : 'noopener' } : {})} {...rest}>
      {children}
    </a>
  );
}

export function Img({ src, alt = '', className, eager = false, sizes }) {
  const url = safeImage(src);
  if (!url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} loading={eager ? 'eager' : 'lazy'} decoding={eager ? 'sync' : 'async'} sizes={sizes} {...(eager ? { fetchPriority: 'high' } : {})} />;
}

export function Price({ price, mrp, showOff = true }) {
  const off = percentOff(price, mrp);
  return (
    <div className={s.priceRow}>
      <span className={s.price}>{inr(price)}</span>
      {off > 0 && <span className={s.mrp}><span className={s.srOnly}>MRP </span>{inr(mrp)}</span>}
      {showOff && off > 0 && <span className={s.off}>{off}% off</span>}
    </div>
  );
}

/** The whole card is one link to the product on aajteq.com (same tab). No add-to-cart, no wishlist. */
export function ProductCard({ rc, product, eager = false, list = false }) {
  const theme = rc.config.theme;
  const style = list ? 'standard' : theme.productCard;
  const newTab = rc.mode === 'studio';
  return (
    <a
      href={productUrl(product.id)}
      className={cx(s.card, theme.cardStyle === 'bordered' && s.cardBordered, theme.cardStyle === 'shadow' && s.cardShadow, style === 'overlay' && s.cardOverlay, style === 'minimal' && s.cardMinimal, list && s.cardList)}
      {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}
      {...fieldAttrs(rc)('products')}
    >
      <div className={s.cardMedia}>
        {rc.vacation ? <span className={s.soldOut}>Unavailable</span> : !product.in_stock && <span className={s.soldOut}>Sold out</span>}
        <Img src={product.image} alt={product.title} eager={eager} />
      </div>
      <div className={s.cardBody}>
        <span className={s.cardTitle}>{product.title}</span>
        <Price price={product.price} mrp={product.mrp} showOff={style !== 'minimal'} />
        {theme.showCardButton !== false && <span className={cx(s.btn, s.btnOutline, s.btnSm, s.cardBtn, s.viewBtn)} aria-hidden="true">View product</span>}
      </div>
    </a>
  );
}

const clampCols = (v, lo, hi) => { const n = Number(v); return n ? String(Math.min(hi, Math.max(lo, Math.round(n)))) : undefined; };

/** Column overrides as CSS variables (0 / empty = theme setting). */
export const colVars = (columns, columnsMobile) => ({
  ...(clampCols(columns, 1, 6) ? { '--st-cols': clampCols(columns, 1, 6) } : {}),
  ...(clampCols(columnsMobile, 1, 3) ? { '--st-cols-mobile': clampCols(columnsMobile, 1, 3) } : {}),
});

export function ProductGrid({ rc, products, layout = 'grid', eagerFirst = 0, columns, columnsMobile, label = 'Products' }) {
  if (!products.length) return null;
  const vars = colVars(columns, columnsMobile);
  const cards = products.map((p, i) => <ProductCard key={p.id} rc={rc} product={p} eager={i < eagerFirst} list={layout === 'list'} />);
  if (layout === 'carousel') return <Rail className={s.carousel} style={vars} label={label}>{cards}</Rail>;
  if (layout === 'scroll') return <Rail className={s.scrollRow} style={vars} label={label} arrows={false}>{cards}</Rail>;
  if (layout === 'list') return <div className={s.plist} style={vars}>{cards}</div>;
  return <div className={s.grid} style={vars}>{cards}</div>;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const PAD = { none: '0px', sm: '28px', md: undefined, lg: '96px' };
const num = (v, lo, hi) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.min(hi, Math.max(lo, Number(v))));
const H_SCALE = { sm: 0.82, md: 1, lg: 1.2, xl: 1.45 };
const H_WEIGHT = { normal: 500, bold: 700, heavy: 800 };
const T_SCALE = { sm: 0.92, md: 1, lg: 1.1 };
const SHADOW = { soft: '0 6px 24px rgba(15,23,42,.08)', strong: '0 14px 40px rgba(15,23,42,.18)' };

/** Margins of a section (px, 0 when unset), clamped like the renderer. */
export function sectionMargins(a = {}) {
  return {
    top: num(a.margin_top, 0, SPACING_LIMITS.margin) || 0,
    bottom: num(a.margin_bottom, 0, SPACING_LIMITS.margin) || 0,
    left: num(a.margin_left, 0, SPACING_LIMITS.margin) || 0,
    right: num(a.margin_right, 0, SPACING_LIMITS.margin) || 0,
  };
}

/**
 * Inline style + classes for a section's appearance (colours only as validated hex, numbers clamped).
 * `spacingMode`: margins are left out, because SectionShell then draws them as padding of a wrapper.
 */
export function appearanceStyle(a = {}, { pad, spacingMode = false } = {}) {
  const preset = PAD[pad ?? a.padding];
  const pt = num(a.pad_top, 0, SPACING_LIMITS.pad);
  const pb = num(a.pad_bottom, 0, SPACING_LIMITS.pad);
  const pl = num(a.pad_left, 0, SPACING_LIMITS.pad);
  const pr = num(a.pad_right, 0, SPACING_LIMITS.pad);
  const m = sectionMargins(a);
  const radius = num(a.radius, 0, 48) || 0;
  const boxed = radius > 0 || (a.border && a.border !== 'none') || (a.shadow && a.shadow !== 'none');
  const maxW = Number(a.max_width) > 0 ? num(a.max_width, 320, 1600) : null;
  const style = {
    ...(HEX.test(a.bg || '') ? { '--sec-bg': a.bg } : {}),
    ...(HEX.test(a.color || '') ? { '--sec-color': a.color } : {}),
    ...(pt !== null ? { '--sec-pt': `${pt}px` } : preset ? { '--sec-pt': preset } : {}),
    ...(pb !== null ? { '--sec-pb': `${pb}px` } : preset ? { '--sec-pb': preset } : {}),
    ...(pl ? { '--sec-pl': `${pl}px` } : {}),
    ...(pr ? { '--sec-pr': `${pr}px` } : {}),
    ...(!spacingMode && m.top ? { marginTop: m.top } : {}),
    ...(!spacingMode && m.bottom ? { marginBottom: m.bottom } : {}),
    ...(!spacingMode && m.left ? { marginLeft: m.left } : {}),
    ...(!spacingMode && m.right ? { marginRight: m.right } : {}),
    ...(maxW ? { '--st-container': `${maxW}px` } : a.width === 'narrow' ? { '--st-container': '800px' } : {}),
    ...(H_SCALE[a.heading_size] && a.heading_size !== 'md' ? { '--sec-h-scale': H_SCALE[a.heading_size] } : {}),
    ...(H_WEIGHT[a.heading_weight] ? { '--sec-h-weight': H_WEIGHT[a.heading_weight] } : {}),
    ...(T_SCALE[a.text_size] && a.text_size !== 'md' ? { '--sec-t-scale': T_SCALE[a.text_size] } : {}),
    ...(boxed ? {
      borderRadius: radius,
      ...(m.left || m.right ? { width: 'auto' } : {}),
      ...(a.border && a.border !== 'none' ? { border: `${a.border === 'thick' ? 2 : 1}px solid ${HEX.test(a.border_color || '') ? a.border_color : 'var(--st-border-strong)'}` } : {}),
      ...(SHADOW[a.shadow] ? { boxShadow: SHADOW[a.shadow] } : {}),
    } : {}),
  };
  const className = cx(
    a.align === 'center' && s.alignCenter, a.align === 'right' && s.alignRight,
    a.hide_mobile && s.hideMobile, a.hide_tablet && s.hideTablet, a.hide_desktop && s.hideDesktop,
    boxed && s.sectionBoxed,
  );
  return { style, className, margins: m };
}

/** Section wrapper: appearance + the edit target. `full` renders children edge to edge; `pad` overrides the preset. */
export function SectionShell({ rc, section, children, full = false, pad }) {
  const a = section.settings?.appearance || {};
  const t = `section:${section.id}`;
  const attrs = targetAttrs(rc, t);
  const spacing = Boolean(rc?.edit?.editing && rc.edit.spacing);
  const { style, className, margins } = appearanceStyle(a, { pad, spacingMode: spacing });
  const el = (
    <section
      id={section.id}
      data-section-id={section.id}
      data-section-type={section.type}
      className={cx(s.section, className)}
      style={style}
      {...attrs}
      {...(attrs['data-edit'] && section.enabled === false ? { 'data-edit-hidden': '' } : {})}
    >
      <SelectionChip rc={rc} target={t} />
      {spacing && <PaddingBands target={t} appearance={a} active={rc.edit.spActive} />}
      {full || a.width === 'full' ? children : <div className={s.container}>{children}</div>}
    </section>
  );
  if (!spacing) return el;
  // Spacing mode: the margins become this wrapper's padding, so each margin area is a real, clickable box
  return (
    <div
      className={s.spWrap}
      data-sp-wrap={section.id}
      style={{
        padding: `${margins.top}px ${margins.right}px ${margins.bottom}px ${margins.left}px`,
        '--sp-mt': `${margins.top}px`, '--sp-mr': `${margins.right}px`, '--sp-mb': `${margins.bottom}px`, '--sp-ml': `${margins.left}px`,
      }}
    >
      <MarginBands target={t} margins={margins} active={rc.edit.spActive} />
      {el}
    </div>
  );
}

export function SectionHead({ rc, title, subtitle, action }) {
  const field = fieldAttrs(rc);
  if (!title && !subtitle && !action) return null;
  return (
    <div className={s.sectionHead}>
      <div className={s.sectionHeadText}>
        {title ? <h2 className={s.sectionTitle} {...field('title')}>{title}</h2> : null}
        {subtitle ? <p className={s.sectionSub} {...field('subtitle')}>{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}
