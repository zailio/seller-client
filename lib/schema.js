// Seller website design (home page only). Shared by the public renderer and the Website Studio.
// A design is plain JSON: no HTML, CSS text or scripts. The API sanitises it again on save
// (../server-aajteq api/seller/storefront/site-schema.js) and the renderer re-checks links, colours and images.
//
// Ported from ../client app/dropship-store/_lib/schema.js and cut down: no cart / checkout / wishlist / offers /
// product page / custom pages / Custom Liquid / best sellers / reviews / collections / per-store Pixel.
import { uid, clone, mergeDefaults } from './utils';
import { storeInfoUrl } from './config';
import { realImage } from './links';
import { plainText } from './text';

export const ENGINE = 'seller-site-v1';
export const SCHEMA_VERSION = 1;
export const MAX_SECTIONS = 40;
export const MAX_WIDGETS = 6;
export const isSiteDesign = (c) => Boolean(c && typeof c === 'object' && c.engine === ENGINE);

/* ───────── theme presets ───────── */

export const THEME_PRESETS = [
  { id: 'minimal', name: 'Minimal', fonts: 'modern', radius: 'soft', cardStyle: 'flat', shadow: 'none', productCard: 'minimal', imageRatio: '1/1',
    colors: { primary: '#111827', secondary: '#374151', accent: '#d97706', background: '#ffffff', surface: '#f6f6f4', text: '#111111', muted: '#6b7280', button: '#111827', buttonText: '#ffffff' } },
  { id: 'modern', name: 'Modern', fonts: 'tech', radius: 'round', cardStyle: 'bordered', shadow: 'soft', productCard: 'standard', imageRatio: '1/1',
    colors: { primary: '#4f46e5', secondary: '#0ea5e9', accent: '#f59e0b', background: '#ffffff', surface: '#f5f6fb', text: '#0f172a', muted: '#64748b', button: '#4f46e5', buttonText: '#ffffff' } },
  { id: 'fashion', name: 'Fashion', fonts: 'editorial', radius: 'sharp', cardStyle: 'flat', shadow: 'none', productCard: 'overlay', imageRatio: '3/4',
    colors: { primary: '#1c1917', secondary: '#9f1239', accent: '#e11d48', background: '#fffdfb', surface: '#f7f1ec', text: '#1c1917', muted: '#78716c', button: '#1c1917', buttonText: '#ffffff' } },
  { id: 'electronics', name: 'Electronics', fonts: 'tech', radius: 'soft', cardStyle: 'bordered', shadow: 'soft', productCard: 'standard', imageRatio: '1/1',
    colors: { primary: '#0369a1', secondary: '#0f172a', accent: '#22c55e', background: '#f8fafc', surface: '#ffffff', text: '#0b1220', muted: '#5b6b80', button: '#0369a1', buttonText: '#ffffff' } },
  { id: 'beauty', name: 'Beauty', fonts: 'boutique', radius: 'pill', cardStyle: 'flat', shadow: 'soft', productCard: 'minimal', imageRatio: '4/5',
    colors: { primary: '#be185d', secondary: '#f9a8d4', accent: '#a16207', background: '#fff8fb', surface: '#ffeef5', text: '#2d0f1e', muted: '#8d6478', button: '#be185d', buttonText: '#ffffff' } },
  { id: 'luxury', name: 'Luxury', fonts: 'boutique', radius: 'sharp', cardStyle: 'flat', shadow: 'none', productCard: 'minimal', imageRatio: '4/5',
    colors: { primary: '#c8a253', secondary: '#1c1917', accent: '#c8a253', background: '#0f0e0c', surface: '#1a1815', text: '#f5efe6', muted: '#a8a29e', button: '#c8a253', buttonText: '#0f0e0c' } },
  { id: 'bold', name: 'Bold', fonts: 'bold', radius: 'round', cardStyle: 'shadow', shadow: 'strong', productCard: 'standard', imageRatio: '1/1',
    colors: { primary: '#ea580c', secondary: '#111827', accent: '#facc15', background: '#fffaf5', surface: '#ffffff', text: '#111827', muted: '#6b5b4e', button: '#ea580c', buttonText: '#ffffff' } },
  { id: 'clean', name: 'Clean', fonts: 'friendly', radius: 'soft', cardStyle: 'bordered', shadow: 'none', productCard: 'standard', imageRatio: '1/1',
    colors: { primary: '#059669', secondary: '#0f766e', accent: '#f59e0b', background: '#ffffff', surface: '#f1f8f5', text: '#0b1f1a', muted: '#5b7a70', button: '#059669', buttonText: '#ffffff' } },
];

export const getPreset = (id) => THEME_PRESETS.find((p) => p.id === id) || THEME_PRESETS[1];

export function themeFromPreset(id) {
  const p = getPreset(id);
  return {
    preset: p.id,
    colors: { ...p.colors },
    fonts: p.fonts,
    radius: p.radius, // sharp | soft | round | pill
    buttonRadius: 'inherit', // inherit | sharp | soft | pill
    cardStyle: p.cardStyle, // flat | bordered | shadow
    shadow: p.shadow, // none | soft | strong
    spacing: 'comfortable', // compact | comfortable | spacious
    container: 1200, // 900..1600 px
    imageRatio: p.imageRatio, // 1/1 | 4/5 | 3/4 | 16/9
    productCard: p.productCard, // standard | minimal | overlay
    columnsDesktop: 4, // 2..6
    columnsMobile: 2, // 1..3
    showCardButton: true, // "View product" button on cards
  };
}

/* ───────── shared pieces ───────── */

// Section appearance. Spacing: pad_* '' = theme default, else 0..240 px (inside); margin_* 0..200 px (outside).
export const defaultAppearance = () => ({
  bg: '', color: '', padding: 'md', align: 'left', width: 'contained',
  hide_mobile: false, hide_tablet: false, hide_desktop: false,
  pad_top: '', pad_bottom: '', pad_left: '', pad_right: '', margin_top: 0, margin_bottom: 0, margin_left: 0, margin_right: 0, max_width: 0,
  radius: 0, border: 'none', border_color: '', shadow: 'none',
  heading_size: 'md', heading_weight: 'theme', text_size: 'md',
});

export const PAD_KEYS = ['pad_top', 'pad_right', 'pad_bottom', 'pad_left'];
export const MARGIN_KEYS = ['margin_top', 'margin_right', 'margin_bottom', 'margin_left'];
export const SPACING_KEYS = [...PAD_KEYS, ...MARGIN_KEYS];
export const SPACING_LIMITS = { pad: 240, margin: 200 };

const section = (type, settings) => ({ id: uid('sec'), type, enabled: true, settings: { ...settings, appearance: defaultAppearance() } });

/* ───────── home page sections ───────── */

/** `all` = where "All products" / "Shop now" go (the store's listing on aajteq.com). */
export const heroSlide = (over = {}, all = '') => ({ id: uid('sl'), image: '', mobile_image: '', heading: '', subheading: '', cta_label: 'Shop now', cta_link: all, cta2_label: '', cta2_link: '', ...over });

export const SECTION_TYPES = ['hero', 'promo_banner', 'categories', 'products', 'image_text', 'brand_story', 'rich_text', 'gallery', 'video', 'trust_badges', 'shipping_info', 'faq', 'contact', 'custom'];

export const SECTION_LABELS = {
  hero: 'Banner', promo_banner: 'Offer banner', categories: 'Categories', products: 'Products', image_text: 'Image with text',
  brand_story: 'Brand story', rich_text: 'Rich text', gallery: 'Image gallery', video: 'Video', trust_badges: 'Trust badges',
  shipping_info: 'Shipping information', faq: 'FAQ', contact: 'Contact', custom: 'Custom section',
};

const FACTORIES = {
  hero: (all) => section('hero', {
    slides: [heroSlide({ heading: 'New collection is here', subheading: 'Fresh picks, delivered to your door.' }, all)],
    layout: 'full', radius: 0, // full | contained
    height: 'md', ratio: '16/9', mobile_ratio: '4/5', image_position: 'center', // sm | md | lg | screen | ratio
    text_align: 'left', v_align: 'center', heading_size: 'lg',
    overlay: 35, overlay_color: '#000000', text_color: '#ffffff', cta_style: 'light',
    autoplay: true, interval: 6, show_dots: true, show_arrows: true,
  }),
  promo_banner: (all) => section('promo_banner', { image: '', mobile_image: '', heading: 'Limited time offer', text: 'Grab your favourites before they are gone.', cta_label: 'Shop now', cta_link: all, overlay: 35, min_height: 260, text_align: 'left', image_position: 'center' }),
  categories: () => section('categories', {
    title: 'Shop by category', subtitle: '', source: 'auto', items: [], limit: 12,
    layout: 'scroll', mobile_layout: 'same', // scroll | grid | carousel | list
    shape: 'rounded', radius: 16, ratio: '1/1', fit: 'cover', image_size: 'md', // square | rounded | rounded_rect | circle
    columns: 6, columns_mobile: 3, gap: 'md', snap: true,
    show_names: true, title_position: 'below', text_align: 'center', card_bg: '', name_color: '',
  }),
  products: () => section('products', { title: 'Latest products', subtitle: '', source: 'latest', product_ids: [], category: '', limit: 8, layout: 'grid', columns: 0, columns_mobile: 0, sort: 'manual', view_all: true, view_all_label: 'View all' }),
  image_text: (all) => section('image_text', { image: '', heading: 'Made for everyday', text: 'Tell shoppers what makes your products special.', cta_label: 'Explore', cta_link: all, image_side: 'left', ratio: '4/3' }),
  brand_story: () => section('brand_story', { image: '', heading: 'Our story', text: 'Share how your shop started and what you care about.', cta_label: '', cta_link: '', image_side: 'left', ratio: '4/3' }),
  rich_text: () => section('rich_text', { heading: 'About our shop', text: 'Write a few lines about your shop. Use **bold**, *italic* and [links](/).', narrow: true }),
  gallery: () => section('gallery', { title: '', columns: 3, columns_mobile: 2, ratio: '1/1', gap: 'sm', layout: 'grid', images: [] }),
  video: () => section('video', { title: '', url: '', caption: '' }),
  trust_badges: () => section('trust_badges', {
    items: [
      { id: uid('tb'), icon: 'truck', title: 'Fast delivery', text: 'Shipped across India' },
      { id: uid('tb'), icon: 'shield', title: 'Secure payments', text: 'Checkout on AajTeq' },
      { id: uid('tb'), icon: 'cash', title: 'Cash on delivery', text: 'Pay when it arrives' },
      { id: uid('tb'), icon: 'refresh', title: 'Easy returns', text: 'Hassle-free support' },
    ],
  }),
  shipping_info: () => section('shipping_info', { heading: 'Shipping & returns', items: [{ id: uid('si'), icon: 'truck', title: 'Delivery', text: 'Orders are usually delivered in 4–8 days.' }] }),
  faq: () => section('faq', { title: 'Frequently asked questions', items: [{ id: uid('fq'), q: 'How long does delivery take?', a: 'Orders are usually delivered within a week.' }] }),
  contact: () => section('contact', { heading: 'Get in touch', text: 'We usually reply within a few hours.', show_phone: true, show_whatsapp: true, show_email: true, show_address: false }),
  custom: (all) => section('custom', {
    layout: 'stack', columns: 2, max_width: 900, radius: 0,
    blocks: [
      { id: uid('cb'), type: 'heading', text: 'Your custom section', size: 'lg' },
      { id: uid('cb'), type: 'text', text: 'Mix headings, text, images, buttons and icons.' },
      { id: uid('cb'), type: 'button', label: 'Shop now', link: all, style: 'solid' },
    ],
  }),
};

export const CUSTOM_BLOCK_TYPES = [
  { type: 'heading', label: 'Heading', make: () => ({ id: uid('cb'), type: 'heading', text: 'Heading', size: 'md' }) },
  { type: 'text', label: 'Text', make: () => ({ id: uid('cb'), type: 'text', text: 'Write something…' }) },
  { type: 'image', label: 'Image', make: () => ({ id: uid('cb'), type: 'image', image: '', alt: '', link: '', radius: 8 }) },
  { type: 'button', label: 'Button', make: () => ({ id: uid('cb'), type: 'button', label: 'Button', link: '/', style: 'solid' }) },
  { type: 'icon_text', label: 'Icon + text', make: () => ({ id: uid('cb'), type: 'icon_text', icon: 'star', title: 'Title', text: 'Short text' }) },
  { type: 'spacer', label: 'Spacer', make: () => ({ id: uid('cb'), type: 'spacer', height: 24 }) },
  { type: 'divider', label: 'Divider', make: () => ({ id: uid('cb'), type: 'divider' }) },
];
const CUSTOM_BLOCK_NAMES = CUSTOM_BLOCK_TYPES.map((t) => t.type);

/** New section of `type`; `sub` fills in the "All products" link. */
export const createSection = (type, sub = '') => (FACTORIES[type] ? FACTORIES[type](sub ? storeInfoUrl(sub) : '/') : null);

/**
 * "Add section" library. Every preset builds one of the allowed section types (the API keeps an allowlist),
 * so e.g. "Slideshow" is a hero with several slides. `shape` picks the schematic picture in the Studio.
 * New sections are marked `sample: true` until the seller edits them; publishing warns before sample text goes live.
 */
export const SECTION_PRESETS = [
  { id: 'hero', type: 'hero', label: 'Hero banner', group: 'Banners', shape: 'banner', description: 'Big image with heading and buttons' },
  { id: 'image_banner', type: 'hero', label: 'Image banner', group: 'Banners', shape: 'image', description: 'A full-width picture, no text',
    tweak: (st) => ({ ...st, overlay: 0, height: 'ratio', slides: [heroSlide({ cta_label: '', cta_link: '' })] }) },
  { id: 'slideshow', type: 'hero', label: 'Slideshow', group: 'Banners', shape: 'slides', description: 'Several banners that rotate',
    tweak: (st) => {
      const link = st.slides[0]?.cta_link || '';
      return { ...st, slides: [heroSlide({ heading: 'New arrivals', subheading: 'Fresh picks every week.' }, link), heroSlide({ heading: 'Best of our shop', subheading: 'Loved by our customers.' }, link), heroSlide({ heading: 'Great prices', subheading: 'Deals you will not want to miss.' }, link)] };
    } },
  { id: 'promo_banner', type: 'promo_banner', label: 'Offer banner', group: 'Banners', shape: 'promo', description: 'One wide banner with a call to action' },
  { id: 'categories', type: 'categories', label: 'Categories', group: 'Products', shape: 'circles', description: 'Category cards linking to your products on AajTeq' },
  { id: 'products', type: 'products', label: 'Latest products', group: 'Products', shape: 'grid', description: 'Your newest products' },
  { id: 'products_pick', type: 'products', label: 'Hand-picked products', group: 'Products', shape: 'row', description: 'Products you choose, in your order',
    tweak: (st) => ({ ...st, title: 'Our picks', source: 'manual', layout: 'carousel' }) },
  { id: 'products_category', type: 'products', label: 'Products of a category', group: 'Products', shape: 'grid', description: 'Products from one category',
    tweak: (st) => ({ ...st, title: 'Shop the category', source: 'category' }) },
  { id: 'image_text', type: 'image_text', label: 'Image with text', group: 'Content', shape: 'split', description: 'Picture beside a heading, text and button' },
  { id: 'brand_story', type: 'brand_story', label: 'Brand story', group: 'Content', shape: 'split', description: 'Tell shoppers who you are' },
  { id: 'rich_text', type: 'rich_text', label: 'Rich text', group: 'Content', shape: 'text', description: 'Heading and formatted text' },
  { id: 'gallery', type: 'gallery', label: 'Image gallery', group: 'Content', shape: 'gallery', description: 'Grid of images with optional links' },
  { id: 'video', type: 'video', label: 'Video', group: 'Content', shape: 'video', description: 'A YouTube video' },
  { id: 'trust_badges', type: 'trust_badges', label: 'Trust badges', group: 'Trust', shape: 'icons', description: 'Icons with short promises' },
  { id: 'shipping_info', type: 'shipping_info', label: 'Shipping information', group: 'Trust', shape: 'icons', description: 'Delivery and returns in a few lines' },
  { id: 'faq', type: 'faq', label: 'FAQ', group: 'Trust', shape: 'list', description: 'Questions and answers' },
  { id: 'contact', type: 'contact', label: 'Contact information', group: 'Trust', shape: 'text', description: 'Phone, WhatsApp, email and address' },
  { id: 'custom', type: 'custom', label: 'Custom content', group: 'Custom', shape: 'custom', description: 'Build your own from headings, text, images, buttons and icons' },
];

export function createFromPreset(id, sub = '') {
  const p = SECTION_PRESETS.find((x) => x.id === id);
  const sec = p && createSection(p.type, sub);
  if (!sec) return null;
  if (p.tweak) sec.settings = p.tweak(sec.settings);
  sec.settings.sample = true;
  return sec;
}

/** Visible sections that still show the sample text they were created with. */
export const sampleSections = (sections = []) => sections.filter((sec) => sec.enabled !== false && sec.settings?.sample);

/** Label of a section for lists: type name + first heading. */
export function sectionLabel(sec) {
  const base = SECTION_LABELS[sec.type] || sec.type;
  const st = sec.settings || {};
  const name = st.title || st.heading || (sec.type === 'hero' ? st.slides?.[0]?.heading : '') || (sec.type === 'custom' ? st.blocks?.find((b) => b.type === 'heading')?.text : '');
  return name ? `${base} · ${String(name).slice(0, 28)}` : base;
}

/* ───────── widgets ───────── */

export const WIDGET_LIBRARY = [
  { type: 'whatsapp', label: 'WhatsApp button' },
  { type: 'call', label: 'Call button' },
  { type: 'scroll_top', label: 'Back to top' },
];
export const WIDGET_FACTORIES = {
  whatsapp: (number = '') => ({ id: uid('wg'), type: 'whatsapp', enabled: true, settings: { number, message: 'Hi! I have a question about your products.', position: 'right', size: 56, bg: '#25d366', color: '#ffffff', offset_x: 18, offset_y: 18, show_mobile: true, show_desktop: true, label: '' } }),
  call: (number = '') => ({ id: uid('wg'), type: 'call', enabled: true, settings: { number, message: '', position: 'left', size: 52, bg: '#111827', color: '#ffffff', offset_x: 18, offset_y: 18, show_mobile: true, show_desktop: false, label: '' } }),
  scroll_top: () => ({ id: uid('wg'), type: 'scroll_top', enabled: true, settings: { number: '', message: '', position: 'right', size: 44, bg: '#ffffff', color: '#111827', offset_x: 18, offset_y: 90, show_mobile: false, show_desktop: true, label: '' } }),
};

/* ───────── header / footer ───────── */

export const defaultHeader = (sub = '') => ({
  layout: 'left', // left | center
  sticky: true,
  show_search: true,
  show_name: false,
  logo_height: 36,
  logo_height_mobile: 30,
  bg: '',
  color: '',
  nav_align: 'center', // left | center | right
  nav_size: 'md', // sm | md | lg
  nav_weight: 'medium', // normal | medium | bold
  nav_uppercase: false,
  show_border: true,
  height: 'md', // sm | md | lg
  mobile_layout: 'menu', // menu | inline
  nav: [
    { id: uid('nv'), label: 'Home', link: '/' },
    { id: uid('nv'), label: 'All products', link: sub ? storeInfoUrl(sub) : '/' },
  ],
});

export const FOOTER_BLOCK_TYPES = [
  { type: 'brand', label: 'Logo & description' },
  { type: 'links', label: 'Link column' },
  { type: 'contact', label: 'Contact details' },
  { type: 'social', label: 'Social links' },
  { type: 'text', label: 'Rich text' },
  { type: 'image', label: 'Image' },
  { type: 'custom', label: 'Custom block' },
];
const footerExtras = { align: 'inherit', span: 1, hide_mobile: false };
export const FOOTER_BLOCK_FACTORIES = {
  brand: () => ({ id: uid('fb'), type: 'brand', title: '', show_logo: true, text: '', ...footerExtras }),
  links: (sub = '') => ({ id: uid('fb'), type: 'links', title: 'Shop', links: [{ id: uid('fl'), label: 'All products', link: sub ? storeInfoUrl(sub) : '/' }, { id: uid('fl'), label: 'AajTeq', link: '/' }], ...footerExtras }),
  contact: () => ({ id: uid('fb'), type: 'contact', title: 'Contact', show_phone: true, show_whatsapp: true, show_email: true, show_address: true, ...footerExtras }),
  social: () => ({ id: uid('fb'), type: 'social', title: 'Follow us', style: 'icons', ...footerExtras }),
  text: () => ({ id: uid('fb'), type: 'text', title: '', text: '', ...footerExtras }),
  image: () => ({ id: uid('fb'), type: 'image', title: '', image: '', link: '', width: 160, radius: 8, ...footerExtras }),
  custom: () => ({ id: uid('fb'), type: 'custom', title: '', layout: 'stack', columns: 1, blocks: [{ id: uid('cb'), type: 'text', text: 'Your text' }], ...footerExtras }),
};

export const defaultFooter = (sub = '') => ({
  bg: '',
  color: '',
  align: 'left', // left | center | right
  columns: 0, // desktop columns, 0 = automatic
  mobile_layout: 'stack', // stack | two | accordion
  spacing: 'md', // sm | md | lg
  text_size: 'md', // sm | md | lg
  heading_color: '',
  show_divider: true,
  blocks: [FOOTER_BLOCK_FACTORIES.brand(), FOOTER_BLOCK_FACTORIES.links(sub), FOOTER_BLOCK_FACTORIES.contact(), FOOTER_BLOCK_FACTORIES.social()],
  copyright: '© {year} {store}. All rights reserved.',
  bottom_align: 'split', // split | left | center
});

export const SOCIAL_TYPES = ['instagram', 'facebook', 'youtube', 'x', 'telegram', 'pinterest', 'linkedin', 'website'];

/* ───────── whole design ───────── */

/**
 * Design skeleton. `seed`: { name, tagline, logo, sub, preset }.
 * `sections` defaults to the starter home page (hero, categories, latest products, trust badges).
 */
export function defaultConfig(seed = {}) {
  const sub = seed.sub || '';
  return {
    engine: ENGINE,
    version: SCHEMA_VERSION,
    brand: { name: seed.name || 'My Shop', tagline: seed.tagline || '', logo: realImage(seed.logo), favicon: '' },
    theme: themeFromPreset(seed.preset || 'modern'),
    announcement: { enabled: false, items: [{ id: uid('an'), text: 'Cash on delivery available across India', link: '' }], bg: '', color: '' },
    header: defaultHeader(sub),
    sections: starterSections(seed),
    footer: defaultFooter(sub),
    widgets: [],
    contact: { phone: '', whatsapp: '', email: '', address: '' },
    socials: [],
    seo: { title: '', description: '', image: '' },
  };
}

/** The design every seller has from day one: built from their store info, nothing marked as sample. */
function starterSections(seed = {}) {
  const sub = seed.sub || '';
  const all = sub ? storeInfoUrl(sub) : '/';
  const hero = createSection('hero', sub);
  const banner = realImage(seed.banner);
  hero.settings.slides = [heroSlide({
    image: banner,
    heading: `Welcome to ${seed.name || 'our shop'}`,
    subheading: plainText(seed.bio || seed.tagline || 'Quality products, delivered across India.', 180),
    cta_label: 'Shop now',
    cta_link: all,
  }, all)];
  if (!banner) hero.settings.height = 'sm';
  const categories = createSection('categories', sub);
  const products = createSection('products', sub);
  products.id = 'latest';
  const trust = createSection('trust_badges', sub);
  return [hero, categories, products, trust];
}

/** Fill any missing keys of a (possibly partial) seller-site design with defaults; drop unknown types. */
export function normalizeConfig(raw, seed = {}) {
  const base = defaultConfig(seed);
  if (!isSiteDesign(raw)) return base;
  const merged = mergeDefaults(base, raw);
  merged.engine = ENGINE;
  merged.version = SCHEMA_VERSION;
  merged.theme = mergeDefaults(themeFromPreset(raw.theme?.preset || seed.preset || 'modern'), raw.theme || {});
  merged.sections = (Array.isArray(raw.sections) ? raw.sections : base.sections)
    .filter((s) => s && FACTORIES[s.type])
    .slice(0, MAX_SECTIONS)
    .map((s) => {
      const def = FACTORIES[s.type]('');
      const settings = mergeDefaults(def.settings, s.settings || {});
      if (s.type === 'custom') settings.blocks = (settings.blocks || []).filter((b) => b && CUSTOM_BLOCK_NAMES.includes(b.type));
      return { id: String(s.id || uid('sec')), type: s.type, enabled: s.enabled !== false, settings };
    });
  merged.widgets = (Array.isArray(raw.widgets) ? raw.widgets : []).filter((w) => w && WIDGET_FACTORIES[w.type]).slice(0, MAX_WIDGETS)
    .map((w) => ({ id: w.id || uid('wg'), type: w.type, enabled: w.enabled !== false, settings: mergeDefaults(WIDGET_FACTORIES[w.type]().settings, w.settings || {}) }));
  merged.footer.blocks = Array.isArray(raw.footer?.blocks)
    ? raw.footer.blocks.filter((b) => b && FOOTER_BLOCK_FACTORIES[b.type]).slice(0, 10).map((b) => mergeDefaults(FOOTER_BLOCK_FACTORIES[b.type](), b))
    : base.footer.blocks;
  merged.header.nav = Array.isArray(raw.header?.nav) ? raw.header.nav.slice(0, 10) : base.header.nav;
  merged.announcement.items = Array.isArray(raw.announcement?.items) ? raw.announcement.items.slice(0, 5) : base.announcement.items;
  merged.socials = (Array.isArray(raw.socials) ? raw.socials : []).filter((s) => s && SOCIAL_TYPES.includes(s.type)).slice(0, 9);
  return merged;
}

/** Problems that block publishing (empty = OK). Same rules as the API. */
export function publishProblems(config) {
  const out = [];
  if (!String(config?.brand?.name || '').trim()) out.push('Add your shop name (Brand).');
  if (!(config?.sections || []).some((s) => s.enabled !== false)) out.push('Your home page has no visible sections.');
  (config?.widgets || []).forEach((w) => {
    if (w.enabled !== false && w.type === 'whatsapp' && !/^\d{10,13}$/.test(String(w.settings?.number || '').replace(/\D/g, ''))) out.push('The WhatsApp button needs a valid number.');
  });
  return [...new Set(out)];
}

export const cloneConfig = clone;
