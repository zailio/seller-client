// Announcement bar, header, footer and floating buttons.
import { resolveLink, safeImage, whatsappUrl, telUrl } from '../../lib/links';
import { readableText } from '../../lib/theme';
import RichText from '../../lib/richtext';
import { targetAttrs, fieldAttrs, SelectionChip } from './edit';
import { cx, hex, clamp, Img, SiteLink, SOCIAL_ICONS, FaWhatsapp, FiPhone } from './parts';
import { ContactBlock, CustomBlocks } from './Sections';
import Rotator from './Rotator';
import HeaderMenu from './HeaderMenu';
import HeaderSearch from './HeaderSearch';
import FooterCol from './FooterCol';
import ScrollTop from './ScrollTop';
import CookieSettings from './CookieSettings';
import s from './site.module.css';

export function Announcement({ rc }) {
  const a = rc.config.announcement;
  const field = fieldAttrs(rc);
  const items = (a?.items || []).filter((i) => i && i.text);
  if (!a?.enabled || !items.length) return null;
  const bg = hex(a.bg);
  const editingNow = Boolean(rc.edit?.editing);
  const views = items.map((item) => (
    <div key={item.id} className={s.announceInner} {...field('items', item.id)}>
      {item.link && resolveLink(item.link) ? <SiteLink rc={rc} href={item.link}>{item.text}</SiteLink> : <span>{item.text}</span>}
    </div>
  ));
  return (
    <div className={s.announce} style={bg ? { '--ann-bg': bg, '--ann-color': readableText(bg, a.color) } : (hex(a.color) ? { '--ann-color': a.color } : undefined)} role="region" aria-label="Announcement" {...targetAttrs(rc, 'global:announcement')}>
      <SelectionChip rc={rc} target="global:announcement" />
      <div aria-live="polite">
        {views.length > 1 ? <Rotator paused={editingNow} focus={editingNow ? items.findIndex((i) => i.id === rc.edit.item) : -1}>{views}</Rotator> : views}
      </div>
    </div>
  );
}

const NAV_SIZE = { sm: '14px', md: '15px', lg: '17px' };
const NAV_WEIGHT = { normal: 400, medium: 500, bold: 700 };
const HEADER_H = { sm: ['56px', '52px'], md: ['68px', '58px'], lg: ['84px', '64px'] };

export function Header({ rc, themeStyle }) {
  const { config } = rc;
  const field = fieldAttrs(rc);
  const h = config.header;
  const name = config.brand.name || rc.storeName;
  const logoSrc = safeImage(config.brand.logo);
  const bg = hex(h.bg);
  const hh = HEADER_H[h.height] || HEADER_H.md;
  const logo = (
    <a href={rc.home} className={cx(s.logo, h.layout === 'center' && s.headerCenterLogo)} aria-label={`${name} home`} {...field('logo')}>
      {logoSrc ? <Img src={logoSrc} alt={name} eager /> : null}
      {(!logoSrc || h.show_name) && <span className={s.logoName}>{name}</span>}
    </a>
  );
  const nav = (h.nav || []).filter((n) => n && n.label && resolveLink(n.link));
  const navLinks = (prefix) => nav.map((n) => <SiteLink key={`${prefix}${n.id}`} rc={rc} href={n.link} {...field('nav', n.id)}>{n.label}</SiteLink>);
  const inlineMobile = h.mobile_layout === 'inline' && nav.length > 0;
  const menu = nav.length > 0 && !inlineMobile
    ? <HeaderMenu layerId={rc.layerId} fieldProps={field('nav')} themeStyle={themeStyle}>{navLinks('m')}</HeaderMenu>
    : null;
  return (
    <header
      className={cx(s.header, h.sticky && s.headerSticky, h.layout !== 'center' && s.headerLeft, h.show_border === false && s.headerFlat, inlineMobile && s.headerInlineNav)}
      style={{
        ...(bg ? { '--hd-bg': bg, '--hd-color': readableText(bg, h.color) } : (hex(h.color) ? { '--hd-color': h.color } : {})),
        '--logo-h': `${clamp(h.logo_height, 20, 80, 36)}px`,
        '--logo-h-m': `${clamp(h.logo_height_mobile, 18, 64, 30)}px`,
        '--hd-h': hh[0], '--hd-h-m': hh[1],
        '--nav-size': NAV_SIZE[h.nav_size] || NAV_SIZE.md,
        '--nav-weight': NAV_WEIGHT[h.nav_weight] || 500,
        '--nav-justify': { left: 'flex-start', center: 'center', right: 'flex-end' }[h.nav_align] || 'center',
        ...(h.nav_uppercase ? { '--nav-transform': 'uppercase', '--nav-spacing': '.06em' } : {}),
      }}
      {...targetAttrs(rc, 'global:header')}
    >
      <SelectionChip rc={rc} target="global:header" />
      <div className={s.container}>
        <div className={s.headerInner}>
          {h.layout === 'center' ? (
            <>
              <div className={s.headerSide}>
                {menu}
                <nav className={s.nav} aria-label="Main">{navLinks('d')}</nav>
              </div>
              {logo}
            </>
          ) : (
            <>
              <div className={s.headerSide}>{menu}{logo}</div>
              <nav className={s.nav} aria-label="Main">{navLinks('d')}</nav>
            </>
          )}
          <div className={s.actions} {...field('show_search')}>
            {h.show_search && <HeaderSearch newTab={rc.mode === 'studio'} />}
          </div>
        </div>
        {inlineMobile && <nav className={s.navInline} aria-label="Main (mobile)">{navLinks('i')}</nav>}
      </div>
    </header>
  );
}

const FT_SPACE = { sm: ['28px', '18px'], md: ['48px', '28px'], lg: ['72px', '40px'] };
const FT_TEXT = { sm: '13px', md: '14px', lg: '15px' };

export function Footer({ rc }) {
  const { config } = rc;
  const field = fieldAttrs(rc);
  const f = config.footer;
  const name = config.brand.name || rc.storeName;
  const bg = hex(f.bg);
  const socials = (config.socials || []).filter((so) => so && resolveLink(so.url)?.kind && ['external', 'aajteq'].includes(resolveLink(so.url).kind));
  const accordion = f.mobile_layout === 'accordion';
  const col = (b) => {
    const align = ['left', 'center', 'right'].includes(b.align) ? b.align : null;
    const wrap = (children, title = b.title) => (
      <FooterCol key={b.id} title={title} accordion={accordion} className={cx(b.span === 2 && s.footerSpan2, b.hide_mobile && s.hideMobile, align && s[`fAlign_${align}`])} {...field('blocks', b.id)}>
        {children}
      </FooterCol>
    );
    switch (b.type) {
      case 'brand':
        return wrap(<>
          {b.show_logo && safeImage(config.brand.logo) ? <Img src={config.brand.logo} alt={name} className={s.footerLogo} /> : <strong className={s.footerBrand}>{name}</strong>}
          <RichText text={b.text || config.brand.tagline} className={s.prose} home={rc.home} />
        </>, '');
      case 'links': {
        const links = (b.links || []).filter((l) => l && l.label && resolveLink(l.link));
        return links.length ? wrap(<>{links.map((l) => <SiteLink key={l.id} rc={rc} href={l.link}>{l.label}</SiteLink>)}</>) : null;
      }
      case 'contact': {
        const c = config.contact || {};
        if (!c.phone && !c.whatsapp && !c.email && !c.address && rc.mode !== 'studio') return null;
        return wrap(<ContactBlock rc={rc} settings={{ show_phone: b.show_phone, show_whatsapp: b.show_whatsapp, show_email: b.show_email, show_address: b.show_address !== false }} />);
      }
      case 'social':
        return socials.length ? wrap(
          <div className={cx(s.socials, b.style === 'text' && s.socialsText)}>
            {socials.map((so) => {
              const I = SOCIAL_ICONS[so.type] || SOCIAL_ICONS.website;
              return <a key={so.id} href={resolveLink(so.url).href} target="_blank" rel="noopener noreferrer" aria-label={so.type} className={b.style === 'text' ? s.socialText : s.iconBtn}><I size={20} aria-hidden="true" />{b.style === 'text' && <span>{so.type}</span>}</a>;
            })}
          </div>,
        ) : null;
      case 'text':
        return b.text ? wrap(<RichText text={b.text} className={s.prose} home={rc.home} />) : null;
      case 'image': {
        if (!safeImage(b.image)) return null;
        const img = <Img src={b.image} alt={b.title || ''} className={s.footerImg} />;
        return wrap(<div className={s.footerImgWrap} style={{ maxWidth: clamp(b.width, 40, 400, 160), borderRadius: clamp(b.radius, 0, 40, 0) }}>{b.link ? <SiteLink rc={rc} href={b.link}>{img}</SiteLink> : img}</div>);
      }
      case 'custom':
        return wrap(<CustomBlocks rc={rc} settings={b} />);
      default:
        return null;
    }
  };
  const year = new Date().getFullYear();
  const copyright = String(f.copyright || '').replace('{year}', year).replace('{store}', name);
  const sp = FT_SPACE[f.spacing] || FT_SPACE.md;
  const cols = clamp(f.columns, 0, 6, 0);
  return (
    <footer
      className={cx(s.footer, f.align === 'center' && s.footerCenter, f.align === 'right' && s.footerRight, f.mobile_layout === 'two' && s.footerTwo, accordion && s.footerAccordion)}
      style={{
        ...(bg ? { '--ft-bg': bg, '--ft-color': readableText(bg, f.color) } : (hex(f.color) ? { '--ft-color': f.color } : {})),
        ...(hex(f.heading_color) ? { '--ft-head': f.heading_color } : {}),
        '--ft-pad': sp[0], '--ft-gap': sp[1], '--ft-text': FT_TEXT[f.text_size] || FT_TEXT.md,
        ...(cols ? { '--ft-cols': cols } : {}),
      }}
      {...targetAttrs(rc, 'global:footer')}
    >
      <SelectionChip rc={rc} target="global:footer" />
      <div className={s.container}>
        <div className={cx(s.footerGrid, cols && s.footerGridFixed)}>{(f.blocks || []).filter(Boolean).map(col)}</div>
        <div className={cx(s.footerBottom, f.show_divider === false && s.footerNoDivider, f.bottom_align === 'center' && s.footerBottomCenter, f.bottom_align === 'left' && s.footerBottomLeft)}>
          <span {...field('copyright')}>{copyright}</span>
          <span className={s.footerMeta}>Shop securely on <a href="https://aajteq.com" {...(rc.mode === 'studio' ? { target: '_blank', rel: 'noopener' } : {})}>AajTeq</a></span>
          <CookieSettings disabled={rc.mode === 'studio'} />
        </div>
      </div>
    </footer>
  );
}

/** Floating buttons. Rendered outside the site's container so position: fixed follows the viewport / preview frame. */
export function Widgets({ rc }) {
  const list = (rc.config.widgets || []).filter((w) => w && w.enabled !== false);
  if (!list.length) return null;
  const editingNow = Boolean(rc.edit?.editing);
  const els = list.map((w) => {
    const st = w.settings || {};
    const size = clamp(st.size, 36, 80, 52);
    const x = clamp(st.offset_x, 0, 80, 16);
    const y = clamp(st.offset_y, 0, 200, 16);
    const side = st.position === 'left' ? 'left' : 'right';
    const href = w.type === 'whatsapp' ? whatsappUrl(st.number, st.message) : w.type === 'call' ? telUrl(st.number) : null;
    if (w.type !== 'scroll_top' && !href) return null;
    const bg = hex(st.bg) || '#111827';
    const style = {
      [side]: `calc(${x}px + env(safe-area-inset-${side}))`,
      bottom: `calc(${y}px + env(safe-area-inset-bottom))`,
      minWidth: size, height: size,
      background: bg, color: readableText(bg, st.color),
    };
    const cls = cx(s.widget, st.show_mobile === false && s.wHideMobile, st.show_desktop === false && s.wHideDesktop);
    const editProps = editingNow ? { 'data-edit': 'global:widgets', 'data-edit-item': w.id, ...(rc.edit.selected === 'global:widgets' ? { 'data-edit-selected': '' } : {}) } : {};
    if (w.type === 'whatsapp') return <a key={w.id} href={href} target="_blank" rel="noopener noreferrer" className={cls} style={style} aria-label="Chat on WhatsApp" {...editProps}><FaWhatsapp size={size * 0.5} aria-hidden="true" />{st.label ? <span className={s.widgetLabel}>{st.label}</span> : null}</a>;
    if (w.type === 'call') return <a key={w.id} href={href} className={cls} style={style} aria-label="Call us" {...editProps}><FiPhone size={size * 0.42} aria-hidden="true" /></a>;
    return <ScrollTop key={w.id} className={cls} style={style} size={size} always={rc.mode === 'studio'} editProps={editProps} />;
  });
  return <div className={s.widgetDock} {...(rc.device ? { 'data-device': rc.device } : {})}>{els}</div>;
}
