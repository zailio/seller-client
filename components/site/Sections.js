// Home page sections. Server Components on the public site (no client JS for static sections); the slideshow,
// rails and header menu are small client islands. Every value from the design is re-checked here.
import { categoryImageUrl } from '../../lib/categoryImages';
import { categoryUrl, storeInfoUrl } from '../../lib/config';
import { safeImage, youtubeEmbed, whatsappUrl, telUrl, validEmail } from '../../lib/links';
import { selectProducts } from '../../lib/products';
import RichText from '../../lib/richtext';
import { fieldAttrs } from './edit';
import {
  cx, hex, clamp, Img, Icon, SiteLink, ProductGrid, SectionShell, SectionHead, FaWhatsapp, FiPhone, FiMail, FiMapPin,
} from './parts';
import Rail from './Rail';
import Slides from './Slides';
import s from './site.module.css';

const RATIOS = ['1/1', '4/5', '3/4', '4/3', '16/9', '21/9', '3/1', '2/1'];
const ratio = (v, d) => (RATIOS.includes(v) ? v : d);
const POS = { center: 'center', top: 'center top', bottom: 'center bottom', left: 'left center', right: 'right center' };
const HERO_H = { sm: ['380px', '300px'], md: ['520px', '420px'], lg: ['680px', '540px'], screen: ['max(480px, 86svh)', 'max(420px, 78svh)'] };
const HERO_HS = { sm: 0.72, md: 0.86, lg: 1, xl: 1.18 };

/** Studio-only note for a section that has nothing to show yet (the public site renders nothing). */
function Empty({ rc, section, children }) {
  if (rc.mode !== 'studio') return null;
  return <SectionShell rc={rc} section={section}><p className={s.emptyNote}>{children}</p></SectionShell>;
}

function HeroSlide({ rc, st, slide, first, index }) {
  const field = fieldAttrs(rc);
  const img = safeImage(slide.image) || safeImage(slide.mobile_image);
  const Heading = first && index === 0 ? 'h1' : 'h2';
  const align = ['left', 'center', 'right'].includes(st.text_align) ? st.text_align : 'left';
  const ctaCls = { light: s.btnLight, solid: null, accent: s.btnAccent, outline: s.btnGhost }[st.cta_style] ?? s.btnLight;
  return (
    <div className={cx(s.heroSlide, !img && s.heroNoImg)} {...field('slides.image', slide.id)}>
      {img && (
        <picture className={s.heroPicture}>
          {safeImage(slide.mobile_image) && <source media="(max-width: 700px)" srcSet={safeImage(slide.mobile_image)} />}
          <Img src={img} alt={slide.heading || ''} className={s.heroImg} eager={first && index === 0} />
        </picture>
      )}
      {img && <div className={s.heroShade} />}
      <div className={cx(s.container, s.heroInner)}>
        {(slide.heading || slide.subheading || slide.cta_label || slide.cta2_label) && (
          <div className={cx(s.heroContent, align === 'center' && s.heroCenter, align === 'right' && s.heroRight)}>
            {slide.heading && <Heading {...field('slides.heading', slide.id)}>{slide.heading}</Heading>}
            {slide.subheading && <p {...field('slides.subheading', slide.id)}>{slide.subheading}</p>}
            {(slide.cta_label || slide.cta2_label) && (
              <div className={s.heroCtas}>
                {slide.cta_label && <SiteLink rc={rc} href={slide.cta_link || storeInfoUrl(rc.sub)} className={cx(s.btn, img && ctaCls)} {...field('slides.cta_label', slide.id)}>{slide.cta_label}</SiteLink>}
                {slide.cta2_label && <SiteLink rc={rc} href={slide.cta2_link || storeInfoUrl(rc.sub)} className={cx(s.btn, img ? s.btnGhost : s.btnOutline)} {...field('slides.cta2_label', slide.id)}>{slide.cta2_label}</SiteLink>}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Hero({ rc, section, first }) {
  const st = section.settings;
  const slides = (st.slides || []).filter((sl) => sl && (sl.heading || sl.subheading || safeImage(sl.image) || safeImage(sl.mobile_image)));
  if (!slides.length) return <Empty rc={rc} section={section}>Add an image or a heading to this banner.</Empty>;
  const h = HERO_H[st.height] || HERO_H.md;
  const contained = st.layout === 'contained';
  const editingNow = Boolean(rc.edit?.editing);
  const views = slides.map((sl, i) => <HeroSlide key={sl.id || i} rc={rc} st={st} slide={sl} first={first} index={i} />);
  const box = (
    <div
      className={cx(s.hero, st.height === 'ratio' && s.heroRatio)}
      style={{
        '--hero-h': h[0], '--hero-h-m': h[1],
        '--hero-ratio': ratio(st.ratio, '16/9'), '--hero-ratio-m': ratio(st.mobile_ratio, '4/5'),
        '--hero-pos': POS[st.image_position] || 'center',
        '--hero-shade': clamp(st.overlay, 0, 90, 35) / 100,
        '--hero-shade-color': hex(st.overlay_color) || '#000000',
        ...(hex(st.text_color) ? { '--hero-color': st.text_color } : {}),
        '--hero-v': { top: 'start', center: 'center', bottom: 'end' }[st.v_align] || 'center',
        '--hero-hs': HERO_HS[st.heading_size] || 1,
        borderRadius: contained ? clamp(st.radius, 0, 48, 0) : 0,
      }}
    >
      {views.length > 1 ? (
        <Slides
          autoplay={st.autoplay !== false}
          interval={st.interval}
          arrows={st.show_arrows !== false}
          dots={st.show_dots !== false}
          paused={editingNow}
          focus={editingNow ? slides.findIndex((sl) => sl.id === rc.edit.item) : -1}
        >
          {views}
        </Slides>
      ) : views}
    </div>
  );
  return (
    <SectionShell rc={rc} section={section} full pad="none">
      {contained ? <div className={s.container}>{box}</div> : box}
    </SectionShell>
  );
}

const CAT_GAP = { sm: '8px', md: '14px', lg: '22px' };
const CAT_W = { sm: ['104px', '76px'], md: ['136px', '96px'], lg: ['176px', '128px'] };
const CAT_MAX = { sm: '96px', md: '150px', lg: '100%' };
const CAT_LAYOUTS = ['scroll', 'grid', 'carousel', 'list'];

function Categories({ rc, section }) {
  const field = fieldAttrs(rc);
  const st = section.settings;
  const firstPhoto = new Map();
  rc.products.forEach((p) => { if (p.category && p.image && !firstPhoto.has(p.category)) firstPhoto.set(p.category, p.image); });
  const known = new Map(rc.categories.map((c) => [c.name.toLowerCase(), c.name]));
  const limit = clamp(st.limit, 1, 24, 12);
  // the main site's own category picture first, a product photo only for unknown categories
  const picture = (name) => categoryImageUrl(name) || firstPhoto.get(name) || '';
  const items = st.source === 'manual' && st.items?.length
    ? st.items.filter((it) => it?.category && known.has(String(it.category).toLowerCase())).slice(0, 24)
      .map((it) => { const name = known.get(String(it.category).toLowerCase()); return { key: it.id, id: it.id, name, label: it.label || name, image: safeImage(it.image) || picture(name) }; })
    : rc.categories.slice(0, limit).map((c) => ({ key: c.name, name: c.name, label: c.name, image: picture(c.name) }));
  if (!items.length) return <Empty rc={rc} section={section}>Categories appear here once your products have a category.</Empty>;
  const layout = CAT_LAYOUTS.includes(st.layout) ? st.layout : 'grid';
  const mLayout = CAT_LAYOUTS.includes(st.mobile_layout) ? st.mobile_layout : layout;
  const shape = ['square', 'rounded', 'rounded_rect', 'circle'].includes(st.shape) ? st.shape : 'rounded';
  const r = ratio(st.ratio, '1/1');
  const mediaRatio = shape === 'circle' ? '1/1' : shape === 'rounded_rect' && r === '1/1' ? '4/3' : r;
  const radius = shape === 'circle' ? '50%' : shape === 'square' ? '0px' : `${clamp(st.radius, 0, 60, 16)}px`;
  const size = CAT_W[st.image_size] ? st.image_size : 'md';
  const showNames = st.show_names !== false;
  const overlay = showNames && st.title_position === 'overlay' && shape !== 'circle';
  const vars = {
    '--cat-gap': CAT_GAP[st.gap] || CAT_GAP.md,
    '--cat-cols': clamp(st.columns, 2, 8, 6),
    '--cat-cols-m': clamp(st.columns_mobile, 1, 4, 3),
    '--cat-w': CAT_W[size][0], '--cat-w-m': CAT_W[size][1],
    '--cat-max': CAT_MAX[size],
    '--cat-ratio': mediaRatio,
    '--cat-radius': radius,
    '--cat-fit': st.fit === 'contain' ? 'contain' : 'cover',
    ...(hex(st.card_bg) ? { '--cat-bg': st.card_bg } : {}),
    ...(hex(st.name_color) ? { '--cat-name': st.name_color } : {}),
  };
  const cards = items.map((c) => (
    <SiteLink key={c.key} rc={rc} href={categoryUrl(rc.sub, c.name)} className={cx(s.catCard, overlay && s.catOverlay)} {...field('items', c.id)}>
      <div className={s.catMedia}>{c.image ? <Img src={c.image} alt="" /> : <span aria-hidden="true">{c.label.slice(0, 1)}</span>}</div>
      {showNames ? <span className={s.catName}>{c.label}</span> : <span className={s.srOnly}>{c.label}</span>}
    </SiteLink>
  ));
  return (
    <SectionShell rc={rc} section={section}>
      <SectionHead rc={rc} title={st.title} subtitle={st.subtitle} />
      <Rail
        className={s.cats}
        style={vars}
        data-align={st.text_align === 'left' ? 'left' : 'center'}
        label={st.title || 'Categories'}
        arrows={layout === 'carousel' || layout === 'scroll'}
        data-layout={layout}
        data-mlayout={mLayout}
        data-snap={st.snap === false ? 'off' : 'on'}
      >
        {cards}
      </Rail>
    </SectionShell>
  );
}

function Products({ rc, section, first }) {
  const field = fieldAttrs(rc);
  const st = section.settings;
  const list = selectProducts(rc.products, st);
  if (!list.length) {
    const msg = st.source === 'manual' ? 'Choose products for this section.' : st.source === 'category' ? 'No products in this category yet.' : 'Your products appear here.';
    return <Empty rc={rc} section={section}>{msg}</Empty>;
  }
  const viewAll = st.view_all ? (st.source === 'category' && st.category ? categoryUrl(rc.sub, st.category) : storeInfoUrl(rc.sub)) : null;
  return (
    <SectionShell rc={rc} section={section}>
      <SectionHead rc={rc} title={st.title} subtitle={st.subtitle} action={viewAll ? <SiteLink rc={rc} href={viewAll} className={s.linkBtn} {...field('view_all')}>{st.view_all_label || 'View all'}</SiteLink> : null} />
      <ProductGrid rc={rc} products={list} layout={st.layout} columns={st.columns} columnsMobile={st.columns_mobile} label={st.title || 'Products'} eagerFirst={first ? 4 : 0} />
    </SectionShell>
  );
}

function ImageText({ rc, section }) {
  const st = section.settings;
  const field = fieldAttrs(rc);
  return (
    <SectionShell rc={rc} section={section}>
      <div className={cx(s.split, st.image_side === 'right' && s.splitReverse)}>
        <div className={s.media} style={{ aspectRatio: ratio(st.ratio, '4/3') }} {...field('image')}>{safeImage(st.image) ? <Img src={st.image} alt={st.heading || ''} /> : null}</div>
        <div className={s.stack}>
          {st.heading && <h2 className={s.sectionTitle} {...field('heading')}>{st.heading}</h2>}
          <div {...field('text')}><RichText text={st.text} className={s.prose} home={rc.home} /></div>
          {st.cta_label && <div><SiteLink rc={rc} href={st.cta_link} className={s.btn} {...field('cta_label')}>{st.cta_label}</SiteLink></div>}
        </div>
      </div>
    </SectionShell>
  );
}

function RichTextSection({ rc, section }) {
  const st = section.settings;
  const field = fieldAttrs(rc);
  return (
    <SectionShell rc={rc} section={section}>
      <div className={cx(st.narrow && s.narrow, s.stack)}>
        {st.heading && <h2 className={s.sectionTitle} {...field('heading')}>{st.heading}</h2>}
        <div {...field('text')}><RichText text={st.text} className={s.prose} home={rc.home} /></div>
      </div>
    </SectionShell>
  );
}

const GAL_GAP = { none: '0px', sm: '10px', md: '16px', lg: '24px' };
function Gallery({ rc, section }) {
  const st = section.settings;
  const field = fieldAttrs(rc);
  const images = (st.images || []).filter((im) => im && safeImage(im.image));
  if (!images.length) return <Empty rc={rc} section={section}>Add images to show your gallery.</Empty>;
  const vars = {
    '--g-cols': clamp(st.columns, 1, 6, 3), '--g-cols-m': clamp(st.columns_mobile, 1, 3, 2),
    '--g-ratio': ratio(st.ratio, '1/1'), '--g-gap': GAL_GAP[st.gap] || GAL_GAP.sm,
  };
  const items = images.map((im) => {
    const inner = <figure className={s.galleryItem} style={{ margin: 0 }}><Img src={im.image} alt={im.alt || ''} /></figure>;
    return im.link ? <SiteLink key={im.id} rc={rc} href={im.link} {...field('images', im.id)}>{inner}</SiteLink> : <div key={im.id} {...field('images', im.id)}>{inner}</div>;
  });
  return (
    <SectionShell rc={rc} section={section}>
      <SectionHead rc={rc} title={st.title} />
      {st.layout === 'scroll'
        ? <Rail className={cx(s.galleryGrid, s.galleryRow)} style={vars} label={st.title || 'Gallery'} arrows={false}>{items}</Rail>
        : <div className={s.galleryGrid} style={vars}>{items}</div>}
    </SectionShell>
  );
}

function Video({ rc, section }) {
  const st = section.settings;
  const src = youtubeEmbed(st.url);
  if (!src) return <Empty rc={rc} section={section}>Paste a YouTube link to show a video.</Empty>;
  return (
    <SectionShell rc={rc} section={section}>
      <SectionHead rc={rc} title={st.title} />
      <div className={s.video}><iframe src={src} title={st.title || 'Video'} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /></div>
      {st.caption && <p className={cx(s.muted, s.small)} style={{ marginTop: 8 }}>{st.caption}</p>}
    </SectionShell>
  );
}

function Promo({ rc, section }) {
  const st = section.settings;
  const field = fieldAttrs(rc);
  const hasImg = Boolean(safeImage(st.image));
  const align = ['left', 'center', 'right'].includes(st.text_align) ? st.text_align : 'left';
  return (
    <SectionShell rc={rc} section={section}>
      <div
        className={cx(s.promo, hasImg && s.promoImg)}
        style={{ minHeight: clamp(st.min_height, 160, 640, 260), '--hero-shade': clamp(st.overlay, 0, 90, 35) / 100, '--hero-pos': POS[st.image_position] || 'center' }}
        {...field('image')}
      >
        {hasImg && <picture className={s.heroPicture}>{safeImage(st.mobile_image) && <source media="(max-width: 700px)" srcSet={safeImage(st.mobile_image)} />}<Img src={st.image} alt="" className={s.heroImg} /></picture>}
        {hasImg && <div className={s.heroShade} />}
        <div className={cx(s.heroContent, align === 'center' && s.heroCenter, align === 'right' && s.heroRight)}>
          {st.heading && <h2 {...field('heading')}>{st.heading}</h2>}
          {st.text && <p {...field('text')}>{st.text}</p>}
          {st.cta_label && <div className={s.heroCtas}><SiteLink rc={rc} href={st.cta_link} className={cx(s.btn, s.btnLight)} {...field('cta_label')}>{st.cta_label}</SiteLink></div>}
        </div>
      </div>
    </SectionShell>
  );
}

export function BadgeList({ rc, items }) {
  const field = fieldAttrs(rc);
  const list = (items || []).filter((it) => it && (it.title || it.text));
  if (!list.length) return null;
  return (
    <div className={s.badges}>
      {list.map((it) => (
        <div key={it.id} className={s.badgeItem} {...field('items', it.id)}>
          <span className={s.badgeIcon}><Icon name={it.icon} /></span>
          <div><strong>{it.title}</strong>{it.text && <p className={cx(s.muted, s.small)}>{it.text}</p>}</div>
        </div>
      ))}
    </div>
  );
}

function FaqList({ rc, items }) {
  const field = fieldAttrs(rc);
  const list = (items || []).filter((it) => it && it.q);
  if (!list.length) return null;
  return (
    <div className={s.faq}>
      {list.map((it) => <details key={it.id} {...field('items', it.id)}><summary>{it.q}</summary><div><RichText text={it.a} className={s.prose} home={rc.home} /></div></details>)}
    </div>
  );
}

export function ContactBlock({ rc, settings = {} }) {
  const c = rc.config.contact || {};
  const wa = whatsappUrl(c.whatsapp);
  const tel = telUrl(c.phone);
  const out = [];
  if (settings.show_whatsapp !== false && wa) out.push(<a key="wa" href={wa} target="_blank" rel="noopener noreferrer"><FaWhatsapp aria-hidden="true" /> WhatsApp us</a>);
  if (settings.show_phone !== false && tel) out.push(<a key="tel" href={tel}><FiPhone aria-hidden="true" /> {c.phone}</a>);
  if (settings.show_email !== false && validEmail(c.email)) out.push(<a key="mail" href={`mailto:${c.email}`}><FiMail aria-hidden="true" /> {c.email}</a>);
  if (settings.show_address && c.address) out.push(<span key="addr" style={{ display: 'inline-flex', gap: 10 }}><FiMapPin aria-hidden="true" /> {c.address}</span>);
  if (!out.length) return rc.mode === 'studio' ? <p className={s.emptyNote}>Add your phone, WhatsApp or email in Store settings → Contact & social.</p> : null;
  return <div className={s.contactList}>{out}</div>;
}

/** Custom section: structured blocks (heading / text / image / button / icon+text / spacer / divider). */
export function CustomBlocks({ rc, settings }) {
  const blocks = settings.blocks || [];
  const Wrap = settings.layout === 'columns' ? s.customCols : s.customStack;
  return (
    <div className={Wrap} style={{ '--cs-cols': Math.min(4, Math.max(1, Number(settings.columns) || 2)) }}>
      {blocks.map((b) => {
        if (!b) return null;
        switch (b.type) {
          case 'heading': {
            const cls = { sm: s.hSm, md: s.hMd, lg: s.hLg }[b.size] || s.hMd;
            return <h2 key={b.id} className={cls}>{b.text}</h2>;
          }
          case 'text': return <RichText key={b.id} text={b.text} className={s.prose} home={rc.home} />;
          case 'image': {
            if (!safeImage(b.image)) return null;
            const wrapped = <div style={{ borderRadius: clamp(b.radius, 0, 40, 0), overflow: 'hidden' }}><Img src={b.image} alt={b.alt || ''} /></div>;
            return b.link ? <SiteLink key={b.id} rc={rc} href={b.link}>{wrapped}</SiteLink> : <div key={b.id}>{wrapped}</div>;
          }
          case 'button': return <div key={b.id}><SiteLink rc={rc} href={b.link} className={cx(s.btn, b.style === 'outline' && s.btnOutline, b.style === 'accent' && s.btnAccent)}>{b.label}</SiteLink></div>;
          case 'icon_text': return <div key={b.id} className={s.badgeItem}><span className={s.badgeIcon}><Icon name={b.icon} /></span><div><strong>{b.title}</strong>{b.text && <p className={cx(s.small, s.muted)}>{b.text}</p>}</div></div>;
          case 'spacer': return <div key={b.id} style={{ height: clamp(b.height, 4, 160, 24) }} aria-hidden="true" />;
          case 'divider': return <hr key={b.id} className={s.divider} />;
          default: return null;
        }
      })}
    </div>
  );
}

function Custom({ rc, section }) {
  const st = section.settings;
  return (
    <SectionShell rc={rc} section={section}>
      <div className={s.customWrap} style={{ maxWidth: clamp(st.max_width, 320, 1600, 900), '--cs-radius': `${clamp(st.radius, 0, 40, 0)}px` }}>
        <CustomBlocks rc={rc} settings={st} />
      </div>
    </SectionShell>
  );
}

const RENDERERS = {
  hero: Hero,
  promo_banner: Promo,
  categories: Categories,
  products: Products,
  image_text: ImageText,
  brand_story: ImageText,
  rich_text: RichTextSection,
  gallery: Gallery,
  video: Video,
  trust_badges: ({ rc, section }) => <SectionShell rc={rc} section={section}><BadgeList rc={rc} items={section.settings.items} /></SectionShell>,
  shipping_info: ({ rc, section }) => <SectionShell rc={rc} section={section}><SectionHead rc={rc} title={section.settings.heading} /><BadgeList rc={rc} items={section.settings.items} /></SectionShell>,
  faq: ({ rc, section }) => <SectionShell rc={rc} section={section}><div className={s.narrow}><SectionHead rc={rc} title={section.settings.title} /><FaqList rc={rc} items={section.settings.items} /></div></SectionShell>,
  contact: ({ rc, section }) => (
    <SectionShell rc={rc} section={section}>
      <div className={cx(s.narrow, s.stack)}>
        {section.settings.heading && <h2 className={s.sectionTitle} {...fieldAttrs(rc)('heading')}>{section.settings.heading}</h2>}
        <RichText text={section.settings.text} className={s.prose} home={rc.home} />
        <ContactBlock rc={rc} settings={section.settings} />
      </div>
    </SectionShell>
  ),
  custom: Custom,
};

export default function Sections({ rc, sections }) {
  // in edit mode hidden sections stay visible (faded, labelled) so they can be selected and shown again
  const visible = (sections || []).filter((sec) => sec && RENDERERS[sec.type] && (sec.enabled !== false || rc.edit?.editing));
  const firstShown = visible.findIndex((sec) => sec.enabled !== false);
  return visible.map((sec, i) => {
    const R = RENDERERS[sec.type];
    return <R key={sec.id} rc={rc} section={sec} first={i === firstShown} />;
  });
}
