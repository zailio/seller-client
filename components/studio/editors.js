'use client';

// Settings editors of the Website Studio (ported from ../client app/drop-with-us/_storefront/studio/editors.js,
// home page only).
import { uid, contrastRatio, normalizeHex } from '../../lib/utils';
import {
  THEME_PRESETS, themeFromPreset, CUSTOM_BLOCK_TYPES, FOOTER_BLOCK_TYPES, FOOTER_BLOCK_FACTORIES, WIDGET_LIBRARY, WIDGET_FACTORIES,
  SOCIAL_TYPES, heroSlide, PAD_KEYS, MARGIN_KEYS, SPACING_LIMITS,
} from '../../lib/schema';
import { FONT_PAIRS } from '../../lib/fontPairs';
import { ICON_NAMES } from '../site/parts';
import {
  Field, TextInput, TextArea, NumberInput, Select, Toggle, Segmented, ColorInput, LinkInput, ImageInput, ProductPicker, ListEditor, Range,
  useStudioData,
} from './fields';
import st from './studio.module.css';

const RICH_HINT = 'Use **bold**, *italic*, [link text](#section or https://…), a blank line for a new paragraph and "- " for bullet points.';

/** Collapsible group of controls. */
export function Group({ title, open = false, children }) {
  return (
    <details className={st.group} open={open}>
      <summary>{title}</summary>
      <div className={st.stack}>{children}</div>
    </details>
  );
}

const RATIO_OPTS = [['1/1', '1:1'], ['4/5', '4:5'], ['3/4', '3:4'], ['4/3', '4:3'], ['16/9', '16:9'], ['21/9', '21:9']];

export function AppearanceEditor({ value = {}, onChange, spacing = true, onOpenSpacing }) {
  const set = (k) => (v) => onChange({ ...value, [k]: v });
  return (
    <>
      <Group title="Colours & layout">
        <Field label="Background colour" name="appearance.bg"><ColorInput value={value.bg} onChange={set('bg')} label="Background colour" /></Field>
        <Field label="Text colour"><ColorInput value={value.color} onChange={set('color')} label="Text colour" /></Field>
        {spacing && <Field label="Section spacing"><Segmented value={value.padding || 'md'} onChange={set('padding')} options={[['none', 'None'], ['sm', 'S'], ['md', 'M'], ['lg', 'L']]} /></Field>}
        <Field label="Alignment"><Segmented value={value.align || 'left'} onChange={set('align')} options={[['left', 'Left'], ['center', 'Center'], ['right', 'Right']]} /></Field>
        <Field label="Width"><Segmented value={value.width || 'contained'} onChange={set('width')} options={[['narrow', 'Narrow'], ['contained', 'Page'], ['full', 'Full']]} /></Field>
      </Group>
      <Group title="Show on">
        <div className={st.deviceToggles}>
          <Toggle label="Phones" checked={!value.hide_mobile} onChange={(v) => set('hide_mobile')(!v)} />
          <Toggle label="Tablets" checked={!value.hide_tablet} onChange={(v) => set('hide_tablet')(!v)} />
          <Toggle label="Desktop" checked={!value.hide_desktop} onChange={(v) => set('hide_desktop')(!v)} />
        </div>
      </Group>
      <Group title="Spacing & style">
        {onOpenSpacing && <button type="button" className={st.mini} onClick={onOpenSpacing}>Open Spacing mode for this section</button>}
        <div className={st.grid2}>
          {[...PAD_KEYS, ...MARGIN_KEYS].map((k) => (
            <Field key={k} label={`${k.startsWith('pad') ? 'Padding' : 'Margin'} ${k.split('_')[1]} (px)`} name={`appearance.${k}`}>
              <NumberInput value={value[k]} onChange={(v) => set(k)(k.startsWith('margin') && v === '' ? 0 : v)} min={0} max={k.startsWith('pad') ? SPACING_LIMITS.pad : SPACING_LIMITS.margin} placeholder={k.startsWith('pad') ? 'Auto' : '0'} label={k} />
            </Field>
          ))}
        </div>
        <Field label="Maximum content width (px)" hint="0 = your theme's page width."><NumberInput value={value.max_width} onChange={set('max_width')} min={0} max={1600} step={20} label="Maximum content width" /></Field>
        <Field label={`Corner radius (${Number(value.radius) || 0}px)`} hint="Rounded corners, a border or a shadow turn the section into a card."><Range value={value.radius} onChange={set('radius')} min={0} max={48} unit="px" label="Corner radius" /></Field>
        <Field label="Border"><Segmented value={value.border || 'none'} onChange={set('border')} options={[['none', 'None'], ['thin', 'Thin'], ['thick', 'Thick']]} /></Field>
        {value.border && value.border !== 'none' && <Field label="Border colour"><ColorInput value={value.border_color} onChange={set('border_color')} label="Border colour" /></Field>}
        <Field label="Shadow"><Segmented value={value.shadow || 'none'} onChange={set('shadow')} options={[['none', 'None'], ['soft', 'Soft'], ['strong', 'Strong']]} /></Field>
        <Field label="Heading size"><Segmented value={value.heading_size || 'md'} onChange={set('heading_size')} options={[['sm', 'S'], ['md', 'M'], ['lg', 'L'], ['xl', 'XL']]} /></Field>
        <Field label="Heading weight"><Segmented value={value.heading_weight || 'theme'} onChange={set('heading_weight')} options={[['theme', 'Theme'], ['normal', 'Regular'], ['bold', 'Bold'], ['heavy', 'Heavy']]} /></Field>
        <Field label="Text size"><Segmented value={value.text_size || 'md'} onChange={set('text_size')} options={[['sm', 'Small'], ['md', 'Normal'], ['lg', 'Large']]} /></Field>
      </Group>
    </>
  );
}

const IconSelect = ({ value, onChange }) => <Select value={value} onChange={onChange} options={ICON_NAMES} label="Icon" />;
const badgeItem = () => ({ id: uid('tb'), icon: 'star', title: 'Title', text: '' });

function BadgeItems({ items, onChange, focusId }) {
  return (
    <ListEditor name="items" items={items} onChange={onChange} make={badgeItem} itemLabel={(it) => it.title || 'Badge'} addLabel="Add badge" max={8} focusId={focusId}
      renderItem={(it, up) => (<>
        <Field label="Icon"><IconSelect value={it.icon} onChange={(v) => up({ ...it, icon: v })} /></Field>
        <Field label="Title"><TextInput value={it.title} onChange={(v) => up({ ...it, title: v })} maxLength={60} label="Title" /></Field>
        <Field label="Text"><TextInput value={it.text} onChange={(v) => up({ ...it, text: v })} maxLength={140} label="Text" /></Field>
      </>)} />
  );
}

export function CustomBlocksEditor({ settings, set }) {
  const blocks = settings.blocks || [];
  return (
    <>
      <Field label="Layout"><Segmented value={settings.layout} onChange={set('layout')} options={[['stack', 'Stacked'], ['columns', 'Columns']]} /></Field>
      {settings.layout === 'columns' && <Field label="Columns"><NumberInput value={settings.columns} onChange={set('columns')} min={1} max={4} label="Columns" /></Field>}
      {settings.max_width !== undefined && <Field label="Max width (px)"><NumberInput value={settings.max_width} onChange={set('max_width')} min={320} max={1600} step={20} label="Max width" /></Field>}
      <ListEditor
        items={blocks} onChange={set('blocks')} max={24} addLabel="Add block" make={() => CUSTOM_BLOCK_TYPES[1].make()}
        itemLabel={(b) => `${CUSTOM_BLOCK_TYPES.find((t) => t.type === b.type)?.label || b.type}${b.text || b.label || b.title ? ` · ${String(b.text || b.label || b.title).slice(0, 24)}` : ''}`}
        renderItem={(b, up) => (
          <>
            <Field label="Block type"><Select value={b.type} onChange={(t) => up({ ...CUSTOM_BLOCK_TYPES.find((x) => x.type === t).make(), id: b.id })} options={CUSTOM_BLOCK_TYPES.map((t) => [t.type, t.label])} label="Block type" /></Field>
            {b.type === 'heading' && <><Field label="Text"><TextInput value={b.text} onChange={(v) => up({ ...b, text: v })} label="Heading text" /></Field><Field label="Size"><Segmented value={b.size} onChange={(v) => up({ ...b, size: v })} options={[['sm', 'S'], ['md', 'M'], ['lg', 'L']]} /></Field></>}
            {b.type === 'text' && <Field label="Text" hint={RICH_HINT}><TextArea value={b.text} onChange={(v) => up({ ...b, text: v })} label="Text" /></Field>}
            {b.type === 'image' && <><ImageInput value={b.image} onChange={(v) => up({ ...b, image: v })} kind="gallery" /><Field label="Alt text"><TextInput value={b.alt} onChange={(v) => up({ ...b, alt: v })} label="Alt text" /></Field><Field label="Link (optional)"><LinkInput value={b.link} onChange={(v) => up({ ...b, link: v })} /></Field><Field label="Corner radius"><NumberInput value={b.radius} onChange={(v) => up({ ...b, radius: v })} min={0} max={40} label="Corner radius" /></Field></>}
            {b.type === 'button' && <><Field label="Label"><TextInput value={b.label} onChange={(v) => up({ ...b, label: v })} maxLength={40} label="Button label" /></Field><Field label="Link"><LinkInput value={b.link} onChange={(v) => up({ ...b, link: v })} /></Field><Field label="Style"><Segmented value={b.style} onChange={(v) => up({ ...b, style: v })} options={[['solid', 'Solid'], ['outline', 'Outline'], ['accent', 'Accent']]} /></Field></>}
            {b.type === 'icon_text' && <><Field label="Icon"><IconSelect value={b.icon} onChange={(v) => up({ ...b, icon: v })} /></Field><Field label="Title"><TextInput value={b.title} onChange={(v) => up({ ...b, title: v })} label="Title" /></Field><Field label="Text"><TextInput value={b.text} onChange={(v) => up({ ...b, text: v })} label="Text" /></Field></>}
            {b.type === 'spacer' && <Field label="Height (px)"><NumberInput value={b.height} onChange={(v) => up({ ...b, height: v })} min={4} max={160} label="Height" /></Field>}
          </>
        )}
      />
    </>
  );
}

const TitleFields = ({ s, set, subtitle = true }) => (
  <>
    <Field label="Heading" name="title"><TextInput value={s.title} onChange={set('title')} maxLength={90} label="Heading" /></Field>
    {subtitle && <Field label="Subtitle (optional)" name="subtitle"><TextInput value={s.subtitle} onChange={set('subtitle')} maxLength={160} label="Subtitle" /></Field>}
  </>
);

export function SectionEditor({ section, onChange, focus = {}, onOpenSpacing }) {
  const { categories } = useStudioData();
  const catNames = categories.map((c) => c.name);
  const s = section.settings;
  const set = (k) => (v) => onChange({ ...section, settings: { ...s, [k]: v } });
  const f = focus.field || '';
  let body = null;
  let spacing = true;
  switch (section.type) {
    case 'hero':
      spacing = false;
      body = (<>
        <Group title="Slides" open>
          <ListEditor name="slides" items={s.slides} onChange={set('slides')} max={6} addLabel="Add slide" itemLabel={(sl, i) => sl.heading || `Slide ${i + 1}`}
            focusId={f.startsWith('slides') ? focus.item : null}
            make={() => heroSlide({ heading: 'New slide' }, s.slides?.[0]?.cta_link || '')}
            renderItem={(sl, up) => (<>
              <Field label="Image (desktop)" name="slides.image"><ImageInput value={sl.image} onChange={(v) => up({ ...sl, image: v })} /></Field>
              <Field label="Image (phone, optional)" hint="A taller picture looks better on phones."><ImageInput value={sl.mobile_image} onChange={(v) => up({ ...sl, mobile_image: v })} /></Field>
              <Field label="Heading" name="slides.heading"><TextInput value={sl.heading} onChange={(v) => up({ ...sl, heading: v })} maxLength={90} label="Heading" /></Field>
              <Field label="Description" name="slides.subheading"><TextArea rows={2} value={sl.subheading} onChange={(v) => up({ ...sl, subheading: v })} maxLength={180} label="Description" /></Field>
              <Field label="Button text" name="slides.cta_label"><TextInput value={sl.cta_label} onChange={(v) => up({ ...sl, cta_label: v })} maxLength={30} placeholder="Leave empty for no button" label="Button text" /></Field>
              {sl.cta_label && <Field label="Button link"><LinkInput value={sl.cta_link} onChange={(v) => up({ ...sl, cta_link: v })} /></Field>}
              <Field label="Second button (optional)" name="slides.cta2_label"><TextInput value={sl.cta2_label} onChange={(v) => up({ ...sl, cta2_label: v })} maxLength={30} label="Second button text" /></Field>
              {sl.cta2_label && <Field label="Second button link"><LinkInput value={sl.cta2_link} onChange={(v) => up({ ...sl, cta2_link: v })} /></Field>}
            </>)} />
        </Group>
        <Group title="Size & layout" open>
          <Field label="Width" hint="Full width runs edge to edge."><Segmented value={s.layout || 'full'} onChange={set('layout')} options={[['full', 'Full width'], ['contained', 'Page width']]} /></Field>
          <Field label="Height"><Segmented value={s.height} onChange={set('height')} options={[['sm', 'S'], ['md', 'M'], ['lg', 'L'], ['screen', 'Screen'], ['ratio', 'Image ratio']]} /></Field>
          {s.height === 'ratio' && (
            <div className={st.grid2}>
              <Field label="Ratio (desktop)"><Select value={s.ratio} onChange={set('ratio')} options={[...RATIO_OPTS, ['3/1', '3:1'], ['2/1', '2:1']]} label="Ratio desktop" /></Field>
              <Field label="Ratio (phone)"><Select value={s.mobile_ratio} onChange={set('mobile_ratio')} options={RATIO_OPTS} label="Ratio phone" /></Field>
            </div>
          )}
          <Field label="Image focus" hint="Which part of the image stays visible when it is cropped."><Segmented value={s.image_position || 'center'} onChange={set('image_position')} options={[['top', 'Top'], ['center', 'Center'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']]} /></Field>
          {s.layout === 'contained' && <Field label={`Corner radius (${Number(s.radius) || 0}px)`}><Range value={s.radius} onChange={set('radius')} min={0} max={48} unit="px" label="Corner radius" /></Field>}
        </Group>
        <Group title="Text & overlay">
          <Field label="Text alignment"><Segmented value={s.text_align} onChange={set('text_align')} options={[['left', 'Left'], ['center', 'Center'], ['right', 'Right']]} /></Field>
          <Field label="Text position"><Segmented value={s.v_align || 'center'} onChange={set('v_align')} options={[['top', 'Top'], ['center', 'Middle'], ['bottom', 'Bottom']]} /></Field>
          <Field label="Heading size"><Segmented value={s.heading_size || 'lg'} onChange={set('heading_size')} options={[['sm', 'S'], ['md', 'M'], ['lg', 'L'], ['xl', 'XL']]} /></Field>
          <Field label="Text colour on images"><ColorInput value={s.text_color} onChange={set('text_color')} allowEmpty={false} label="Text colour" /></Field>
          <Field label={`Overlay opacity (${s.overlay}%)`}><Range value={s.overlay} onChange={set('overlay')} min={0} max={80} unit="%" label="Overlay opacity" /></Field>
          <Field label="Overlay colour"><ColorInput value={s.overlay_color} onChange={set('overlay_color')} allowEmpty={false} label="Overlay colour" /></Field>
          <Field label="Button style"><Segmented value={s.cta_style || 'light'} onChange={set('cta_style')} options={[['light', 'White'], ['solid', 'Theme'], ['accent', 'Accent'], ['outline', 'Outline']]} /></Field>
        </Group>
        {(s.slides || []).length > 1 && (
          <Group title="Slideshow">
            <Toggle label="Change slides automatically" checked={s.autoplay} onChange={set('autoplay')} />
            {s.autoplay && <Field label={`Seconds per slide (${s.interval || 6})`}><Range value={s.interval || 6} onChange={set('interval')} min={3} max={15} unit="s" label="Seconds per slide" /></Field>}
            <Toggle label="Show arrows" checked={s.show_arrows !== false} onChange={set('show_arrows')} />
            <Toggle label="Show dots" checked={s.show_dots !== false} onChange={set('show_dots')} />
          </Group>
        )}
      </>);
      break;
    case 'categories':
      body = (<>
        <Group title="Content" open>
          <TitleFields s={s} set={set} />
          <Field label="Categories" name="items"><Segmented value={s.source} onChange={set('source')} options={[['auto', 'All with products'], ['manual', 'Choose']]} /></Field>
          {s.source === 'manual' ? (
            <ListEditor items={s.items} onChange={set('items')} max={24} addLabel="Add category" itemLabel={(it) => it.label || it.category || 'Category'} focusId={f === 'items' ? focus.item : null}
              make={() => ({ id: uid('ct'), category: catNames[0] || '', label: '', image: '' })}
              renderItem={(it, up) => (<>
                <Field label="Category"><Select value={it.category} onChange={(v) => up({ ...it, category: v })} options={catNames.length ? catNames : ['']} label="Category" /></Field>
                <Field label="Name shown (optional)"><TextInput value={it.label} onChange={(v) => up({ ...it, label: v })} label="Name shown" /></Field>
                <Field label="Picture (optional)" hint="Empty = the AajTeq picture of this category."><ImageInput value={it.image} onChange={(v) => up({ ...it, image: v })} kind="icon" /></Field>
              </>)} />
          ) : <Field label="Maximum categories"><NumberInput value={s.limit} onChange={set('limit')} min={1} max={24} label="Maximum categories" /></Field>}
          <p className={st.hint}>Each card opens your products of that category on AajTeq.</p>
        </Group>
        <Group title="Layout" open>
          <Field label="Layout (desktop & tablet)"><Segmented value={s.layout} onChange={set('layout')} options={[['scroll', 'Swipe row'], ['grid', 'Grid'], ['carousel', 'Carousel'], ['list', 'List']]} /></Field>
          <Field label="Layout on phones"><Select value={s.mobile_layout || 'same'} onChange={set('mobile_layout')} options={[['same', 'Same as desktop'], ['scroll', 'Swipe row'], ['grid', 'Grid'], ['carousel', 'Carousel'], ['list', 'Compact list']]} label="Layout on phones" /></Field>
          <div className={st.grid2}>
            <Field label="Columns (desktop)" hint="Grid & carousel"><NumberInput value={s.columns} onChange={set('columns')} min={2} max={8} label="Columns desktop" /></Field>
            <Field label="Columns (phone)" hint="Grid & carousel"><NumberInput value={s.columns_mobile} onChange={set('columns_mobile')} min={1} max={4} label="Columns phone" /></Field>
          </div>
          <Field label="Spacing between cards"><Segmented value={s.gap || 'md'} onChange={set('gap')} options={[['sm', 'S'], ['md', 'M'], ['lg', 'L']]} /></Field>
          <Toggle label="Snap cards into place when swiping" checked={s.snap !== false} onChange={set('snap')} />
        </Group>
        <Group title="Image style" open>
          <Field label="Shape">
            <div className={st.shapes} role="radiogroup" aria-label="Shape">
              {[['square', 'Square'], ['rounded', 'Rounded'], ['rounded_rect', 'Rectangle'], ['circle', 'Circle']].map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={s.shape === v} className={s.shape === v ? st.shapeOn : ''} onClick={() => set('shape')(v)}>
                  <i className={st[`shape_${v}`]} aria-hidden="true" />{l}
                </button>
              ))}
            </div>
          </Field>
          {(s.shape === 'rounded' || s.shape === 'rounded_rect') && <Field label={`Corner radius (${Number(s.radius) || 0}px)`}><Range value={s.radius} onChange={set('radius')} min={0} max={60} unit="px" label="Corner radius" /></Field>}
          <Field label="Image size"><Segmented value={s.image_size || 'md'} onChange={set('image_size')} options={[['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large']]} /></Field>
          {s.shape !== 'circle' && <Field label="Image ratio"><Segmented value={s.ratio || '1/1'} onChange={set('ratio')} options={RATIO_OPTS.slice(0, 5)} /></Field>}
          <Field label="Image fit"><Segmented value={s.fit || 'cover'} onChange={set('fit')} options={[['cover', 'Fill (crop)'], ['contain', 'Fit (no crop)']]} /></Field>
          <Field label="Card background"><ColorInput value={s.card_bg} onChange={set('card_bg')} label="Card background" /></Field>
        </Group>
        <Group title="Category names">
          <Toggle label="Show category names" checked={s.show_names !== false} onChange={set('show_names')} />
          {s.show_names !== false && s.shape !== 'circle' && <Field label="Name position"><Segmented value={s.title_position || 'below'} onChange={set('title_position')} options={[['below', 'Below image'], ['overlay', 'On the image']]} /></Field>}
          <Field label="Text alignment"><Segmented value={s.text_align || 'center'} onChange={set('text_align')} options={[['left', 'Left'], ['center', 'Center']]} /></Field>
          <Field label="Name colour"><ColorInput value={s.name_color} onChange={set('name_color')} label="Name colour" /></Field>
        </Group>
      </>);
      break;
    case 'products':
      body = (<>
        <Group title="Content" open>
          <TitleFields s={s} set={set} />
          <Field label="Products" name="products"><Select value={s.source} onChange={set('source')} options={[['latest', 'Newest products'], ['manual', 'Choose products'], ['category', 'A category']]} label="Products" /></Field>
          {s.source === 'category' && <Field label="Category"><Select value={s.category} onChange={set('category')} options={[['', 'Choose…'], ...catNames.map((c) => [c, c])]} label="Category" /></Field>}
          {s.source === 'manual' && <ProductPicker value={s.product_ids} onChange={set('product_ids')} />}
          <Field label="Number of products"><NumberInput value={s.limit} onChange={set('limit')} min={1} max={24} label="Number of products" /></Field>
          <Field label="Sort"><Select value={s.sort || 'manual'} onChange={set('sort')} options={[['manual', s.source === 'manual' ? 'Your order' : 'Newest first'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low']]} label="Sort" /></Field>
          <Toggle label='Show "View all" link' checked={s.view_all} onChange={set('view_all')} />
          {s.view_all && <Field label='"View all" text' name="view_all"><TextInput value={s.view_all_label} onChange={set('view_all_label')} maxLength={24} label="View all text" /></Field>}
          <p className={st.hint}>Every product opens on AajTeq, where customers order as usual.</p>
        </Group>
        <Group title="Layout" open>
          <Field label="Layout"><Segmented value={s.layout || 'grid'} onChange={set('layout')} options={[['grid', 'Grid'], ['scroll', 'Swipe'], ['carousel', 'Carousel'], ['list', 'List']]} /></Field>
          {s.layout !== 'list' && (
            <div className={st.grid2}>
              <Field label="Columns (desktop)" hint="0 = theme"><NumberInput value={s.columns} onChange={set('columns')} min={0} max={6} label="Columns desktop" /></Field>
              <Field label="Columns (phone)" hint="0 = theme"><NumberInput value={s.columns_mobile} onChange={set('columns_mobile')} min={0} max={3} label="Columns phone" /></Field>
            </div>
          )}
          <p className={st.hint}>Card style, image shape and the “View product” button are shared by all product cards: Theme → Product cards.</p>
        </Group>
      </>);
      break;
    case 'image_text':
    case 'brand_story':
      body = (<Group title="Content" open>
        <Field label="Image" name="image"><ImageInput value={s.image} onChange={set('image')} /></Field>
        <Field label="Heading" name="heading"><TextInput value={s.heading} onChange={set('heading')} label="Heading" /></Field>
        <Field label="Text" hint={RICH_HINT} name="text"><TextArea value={s.text} onChange={set('text')} rows={6} label="Text" /></Field>
        <Field label="Button text (optional)" name="cta_label"><TextInput value={s.cta_label} onChange={set('cta_label')} label="Button text" /></Field>
        {s.cta_label && <Field label="Button link"><LinkInput value={s.cta_link} onChange={set('cta_link')} /></Field>}
        <Field label="Image side"><Segmented value={s.image_side || 'left'} onChange={set('image_side')} options={[['left', 'Left'], ['right', 'Right']]} /></Field>
        <Field label="Image ratio"><Segmented value={s.ratio || '4/3'} onChange={set('ratio')} options={RATIO_OPTS.slice(0, 5)} /></Field>
      </Group>);
      break;
    case 'rich_text':
      body = <Group title="Content" open><Field label="Heading" name="heading"><TextInput value={s.heading} onChange={set('heading')} label="Heading" /></Field><Field label="Text" hint={RICH_HINT} name="text"><TextArea value={s.text} onChange={set('text')} rows={8} label="Text" /></Field><Toggle label="Narrow column" checked={s.narrow} onChange={set('narrow')} /></Group>;
      break;
    case 'gallery':
      body = (<>
        <Group title="Images" open>
          <Field label="Heading" name="title"><TextInput value={s.title} onChange={set('title')} label="Heading" /></Field>
          <ListEditor name="images" items={s.images} onChange={set('images')} max={24} addLabel="Add image" itemLabel={(im, i) => im.alt || `Image ${i + 1}`} focusId={f === 'images' ? focus.item : null}
            make={() => ({ id: uid('gi'), image: '', alt: '', link: '' })}
            renderItem={(im, up) => (<><ImageInput value={im.image} onChange={(v) => up({ ...im, image: v })} kind="gallery" /><Field label="Description (alt text)"><TextInput value={im.alt} onChange={(v) => up({ ...im, alt: v })} label="Alt text" /></Field><Field label="Link (optional)"><LinkInput value={im.link} onChange={(v) => up({ ...im, link: v })} /></Field></>)} />
        </Group>
        <Group title="Layout" open>
          <Field label="Layout"><Segmented value={s.layout || 'grid'} onChange={set('layout')} options={[['grid', 'Grid'], ['scroll', 'Swipe row']]} /></Field>
          <div className={st.grid2}>
            <Field label="Columns (desktop)"><NumberInput value={s.columns} onChange={set('columns')} min={1} max={6} label="Columns desktop" /></Field>
            <Field label="Columns (phone)"><NumberInput value={s.columns_mobile} onChange={set('columns_mobile')} min={1} max={3} label="Columns phone" /></Field>
          </div>
          <Field label="Image ratio"><Segmented value={s.ratio || '1/1'} onChange={set('ratio')} options={RATIO_OPTS.slice(0, 5)} /></Field>
          <Field label="Gap"><Segmented value={s.gap || 'sm'} onChange={set('gap')} options={[['none', 'None'], ['sm', 'S'], ['md', 'M'], ['lg', 'L']]} /></Field>
        </Group>
      </>);
      break;
    case 'video':
      body = <Group title="Content" open><Field label="Heading" name="title"><TextInput value={s.title} onChange={set('title')} label="Heading" /></Field><Field label="YouTube link" hint="Only YouTube videos can be embedded."><TextInput value={s.url} onChange={set('url')} placeholder="https://youtu.be/…" label="YouTube link" /></Field><Field label="Caption"><TextInput value={s.caption} onChange={set('caption')} label="Caption" /></Field></Group>;
      break;
    case 'promo_banner':
      body = (<>
        <Group title="Content" open>
          <Field label="Image (desktop)" name="image"><ImageInput value={s.image} onChange={set('image')} /></Field>
          <Field label="Image (phone, optional)"><ImageInput value={s.mobile_image} onChange={set('mobile_image')} /></Field>
          <Field label="Heading" name="heading"><TextInput value={s.heading} onChange={set('heading')} label="Heading" /></Field>
          <Field label="Text" name="text"><TextInput value={s.text} onChange={set('text')} label="Text" /></Field>
          <Field label="Button text" name="cta_label"><TextInput value={s.cta_label} onChange={set('cta_label')} label="Button text" /></Field>
          {s.cta_label && <Field label="Button link"><LinkInput value={s.cta_link} onChange={set('cta_link')} /></Field>}
        </Group>
        <Group title="Style">
          <Field label="Text alignment"><Segmented value={s.text_align || 'left'} onChange={set('text_align')} options={[['left', 'Left'], ['center', 'Center'], ['right', 'Right']]} /></Field>
          <Field label={`Minimum height (${s.min_height || 260}px)`}><Range value={s.min_height || 260} onChange={set('min_height')} min={160} max={640} step={10} unit="px" label="Minimum height" /></Field>
          <Field label={`Image darkening (${s.overlay ?? 35}%)`}><Range value={s.overlay ?? 35} onChange={set('overlay')} min={0} max={80} unit="%" label="Image darkening" /></Field>
          <Field label="Image focus"><Segmented value={s.image_position || 'center'} onChange={set('image_position')} options={[['top', 'Top'], ['center', 'Center'], ['bottom', 'Bottom']]} /></Field>
        </Group>
      </>);
      break;
    case 'trust_badges':
      body = <Group title="Badges" open><BadgeItems items={s.items} onChange={set('items')} focusId={f === 'items' ? focus.item : null} /></Group>;
      break;
    case 'shipping_info':
      body = <Group title="Content" open><Field label="Heading" name="title"><TextInput value={s.heading} onChange={set('heading')} label="Heading" /></Field><BadgeItems items={s.items} onChange={set('items')} focusId={f === 'items' ? focus.item : null} /></Group>;
      break;
    case 'faq':
      body = (<Group title="Questions" open>
        <Field label="Heading" name="title"><TextInput value={s.title} onChange={set('title')} label="Heading" /></Field>
        <ListEditor name="items" items={s.items} onChange={set('items')} make={() => ({ id: uid('fq'), q: 'Question?', a: 'Answer.' })} itemLabel={(it) => it.q || 'Question'} addLabel="Add question" max={30} focusId={f === 'items' ? focus.item : null}
          renderItem={(it, up) => (<>
            <Field label="Question"><TextInput value={it.q} onChange={(v) => up({ ...it, q: v })} maxLength={200} label="Question" /></Field>
            <Field label="Answer" hint={RICH_HINT}><TextArea value={it.a} onChange={(v) => up({ ...it, a: v })} label="Answer" /></Field>
          </>)} />
      </Group>);
      break;
    case 'contact':
      body = (<Group title="Content" open>
        <Field label="Heading" name="heading"><TextInput value={s.heading} onChange={set('heading')} label="Heading" /></Field>
        <Field label="Text" hint={RICH_HINT} name="text"><TextArea value={s.text} onChange={set('text')} label="Text" /></Field>
        <p className={st.hint}>The details come from Store settings → Contact & social.</p>
        <Toggle label="Phone" checked={s.show_phone} onChange={set('show_phone')} />
        <Toggle label="WhatsApp" checked={s.show_whatsapp} onChange={set('show_whatsapp')} />
        <Toggle label="Email" checked={s.show_email} onChange={set('show_email')} />
        <Toggle label="Address" checked={s.show_address} onChange={set('show_address')} />
      </Group>);
      break;
    case 'custom':
      body = <Group title="Content" open><CustomBlocksEditor settings={s} set={set} /></Group>;
      break;
    default:
      body = null;
  }
  return <div className={st.stack}>{body}<AppearanceEditor value={s.appearance} onChange={set('appearance')} spacing={spacing} onOpenSpacing={onOpenSpacing} /></div>;
}

/* ───────── store-wide editors ───────── */

export function ThemeEditor({ theme, onChange }) {
  const set = (k) => (v) => onChange({ ...theme, [k]: v });
  const color = (k) => (v) => onChange({ ...theme, preset: 'custom', colors: { ...theme.colors, [k]: v } });
  const c = theme.colors;
  const textContrast = contrastRatio(normalizeHex(c.text, '#000000'), normalizeHex(c.background, '#ffffff'));
  const btnContrast = contrastRatio(normalizeHex(c.buttonText, '#ffffff'), normalizeHex(c.button, '#000000'));
  const mutedContrast = contrastRatio(normalizeHex(c.muted, '#6b7280'), normalizeHex(c.background, '#ffffff'));
  return (
    <div className={st.stack}>
      <Field label="Theme presets" hint="A preset replaces colours, fonts and shapes. You can change everything afterwards.">
        <div className={st.presets}>
          {THEME_PRESETS.map((p) => (
            <button key={p.id} type="button" className={`${st.preset} ${theme.preset === p.id ? st.presetOn : ''}`} aria-pressed={theme.preset === p.id} onClick={() => onChange({ ...themeFromPreset(p.id), spacing: theme.spacing, container: theme.container, columnsDesktop: theme.columnsDesktop, columnsMobile: theme.columnsMobile, showCardButton: theme.showCardButton })}>
              <span className={st.swatches} aria-hidden="true">{['background', 'primary', 'accent', 'text'].map((k) => <i key={k} style={{ background: p.colors[k] }} />)}</span>
              {p.name}
            </button>
          ))}
        </div>
      </Field>
      <Group title="Colours" open>
        {[['primary', 'Primary'], ['secondary', 'Secondary'], ['accent', 'Accent'], ['background', 'Background'], ['surface', 'Cards / surfaces'], ['text', 'Text'], ['muted', 'Muted text'], ['button', 'Buttons'], ['buttonText', 'Button text']].map(([k, l]) => (
          <Field key={k} label={l}><ColorInput value={c[k]} onChange={color(k)} allowEmpty={false} label={l} /></Field>
        ))}
        {textContrast < 4.5 && <p className={st.warn}>Text on the background is hard to read (contrast {textContrast.toFixed(1)}:1, aim for 4.5:1). Your website switches to a readable colour automatically.</p>}
        {btnContrast < 4.5 && <p className={st.warn}>Button text is hard to read on the button colour ({btnContrast.toFixed(1)}:1). A readable colour is used instead.</p>}
        {mutedContrast < 3 && <p className={st.warn}>Muted text is very light on the background ({mutedContrast.toFixed(1)}:1).</p>}
      </Group>
      <Group title="Typography">
        <Field label="Font pair (heading / body)"><Select value={theme.fonts} onChange={set('fonts')} options={FONT_PAIRS.map((f) => [f.id, `${f.name} — ${f.heading} / ${f.body}`])} label="Font pair" /></Field>
      </Group>
      <Group title="Shapes & spacing">
        <Field label="Corners"><Segmented value={theme.radius} onChange={set('radius')} options={[['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round'], ['pill', 'Pill']]} /></Field>
        <Field label="Button corners"><Segmented value={theme.buttonRadius} onChange={set('buttonRadius')} options={[['inherit', 'Same'], ['sharp', 'Sharp'], ['soft', 'Soft'], ['pill', 'Pill']]} /></Field>
        <Field label="Shadows"><Segmented value={theme.shadow} onChange={set('shadow')} options={[['none', 'None'], ['soft', 'Soft'], ['strong', 'Strong']]} /></Field>
        <Field label="Default section spacing"><Segmented value={theme.spacing} onChange={set('spacing')} options={[['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']]} /></Field>
        <Field label="Page width (px)"><NumberInput value={theme.container} onChange={set('container')} min={900} max={1600} step={20} label="Page width" /></Field>
      </Group>
      <Group title="Product cards">
        <Field label="Card style"><Segmented value={theme.productCard} onChange={set('productCard')} options={[['standard', 'Standard'], ['minimal', 'Minimal'], ['overlay', 'Overlay']]} /></Field>
        <Field label="Card frame"><Segmented value={theme.cardStyle} onChange={set('cardStyle')} options={[['flat', 'Flat'], ['bordered', 'Border'], ['shadow', 'Shadow']]} /></Field>
        <Field label="Image shape"><Segmented value={theme.imageRatio} onChange={set('imageRatio')} options={[['1/1', 'Square'], ['4/5', '4:5'], ['3/4', '3:4'], ['16/9', 'Wide']]} /></Field>
        <Field label="Columns on desktop"><NumberInput value={theme.columnsDesktop} onChange={set('columnsDesktop')} min={2} max={6} label="Columns on desktop" /></Field>
        <Field label="Columns on phones"><Segmented value={String(theme.columnsMobile)} onChange={(v) => set('columnsMobile')(Number(v))} options={[['1', '1'], ['2', '2'], ['3', '3']]} /></Field>
        <Toggle label='"View product" button on cards' checked={theme.showCardButton} onChange={set('showCardButton')} />
      </Group>
    </div>
  );
}

export function BrandEditor({ config, update }) {
  const b = config.brand;
  const set = (k) => (v) => update({ ...config, brand: { ...b, [k]: v } });
  return (
    <div className={st.stack}>
      <Field label="Shop name" name="name"><TextInput value={b.name} onChange={set('name')} maxLength={60} label="Shop name" /></Field>
      <Field label="Tagline"><TextInput value={b.tagline} onChange={set('tagline')} maxLength={140} label="Tagline" /></Field>
      <Field label="Logo" name="logo"><ImageInput value={b.logo} onChange={set('logo')} kind="logo" label="Logo" /></Field>
      <Field label="Browser icon (square)"><ImageInput value={b.favicon} onChange={set('favicon')} kind="icon" label="Browser icon" /></Field>
    </div>
  );
}

export function HeaderEditor({ config, update, focus = {} }) {
  const h = config.header;
  const set = (k) => (v) => update({ ...config, header: { ...h, [k]: v } });
  const brand = (k) => (v) => update({ ...config, brand: { ...config.brand, [k]: v } });
  return (
    <div className={st.stack}>
      <Group title="Logo & name" open>
        <Field label="Logo" name="logo"><ImageInput value={config.brand.logo} onChange={brand('logo')} kind="logo" label="Logo" /></Field>
        <Field label="Shop name"><TextInput value={config.brand.name} onChange={brand('name')} maxLength={60} label="Shop name" /></Field>
        {config.brand.logo && <Toggle label="Show shop name next to logo" checked={h.show_name} onChange={set('show_name')} />}
        <div className={st.grid2}>
          <Field label="Logo height (desktop)"><NumberInput value={h.logo_height} onChange={set('logo_height')} min={20} max={80} label="Logo height desktop" /></Field>
          <Field label="Logo height (phone)"><NumberInput value={h.logo_height_mobile} onChange={set('logo_height_mobile')} min={18} max={64} label="Logo height phone" /></Field>
        </div>
      </Group>
      <Group title="Menu links" open>
        <ListEditor name="nav" items={h.nav} onChange={set('nav')} max={10} addLabel="Add link" itemLabel={(n) => n.label || 'Link'} focusId={focus.field === 'nav' ? focus.item : null} make={() => ({ id: uid('nv'), label: 'New link', link: '/' })}
          renderItem={(n, up) => (<><Field label="Text"><TextInput value={n.label} onChange={(v) => up({ ...n, label: v })} maxLength={30} label="Link text" /></Field><Field label="Link" hint="A section on this page (#…), a page on AajTeq or any https:// link."><LinkInput value={n.link} onChange={(v) => up({ ...n, link: v })} /></Field></>)} />
      </Group>
      <Group title="Search" open={focus.field === 'show_search'}>
        <div data-field="show_search"><Toggle label="Search box (searches AajTeq)" checked={h.show_search} onChange={set('show_search')} /></div>
      </Group>
      <Group title="Layout">
        <Field label="Logo position"><Segmented value={h.layout} onChange={set('layout')} options={[['left', 'Left'], ['center', 'Centre']]} /></Field>
        {h.layout !== 'center' && <Field label="Menu position"><Segmented value={h.nav_align || 'center'} onChange={set('nav_align')} options={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} /></Field>}
        <Field label="Header height"><Segmented value={h.height || 'md'} onChange={set('height')} options={[['sm', 'Compact'], ['md', 'Normal'], ['lg', 'Tall']]} /></Field>
        <Toggle label="Stay at the top while scrolling" checked={h.sticky} onChange={set('sticky')} />
        <Field label="Menu on phones"><Segmented value={h.mobile_layout || 'menu'} onChange={set('mobile_layout')} options={[['menu', 'Menu button'], ['inline', 'Links under header']]} /></Field>
      </Group>
      <Group title="Style">
        <Field label="Background"><ColorInput value={h.bg} onChange={set('bg')} label="Header background" /></Field>
        <Field label="Text colour"><ColorInput value={h.color} onChange={set('color')} label="Header text colour" /></Field>
        <Field label="Menu text size"><Segmented value={h.nav_size || 'md'} onChange={set('nav_size')} options={[['sm', 'S'], ['md', 'M'], ['lg', 'L']]} /></Field>
        <Field label="Menu text weight"><Segmented value={h.nav_weight || 'medium'} onChange={set('nav_weight')} options={[['normal', 'Regular'], ['medium', 'Medium'], ['bold', 'Bold']]} /></Field>
        <Toggle label="Capital letters" checked={h.nav_uppercase} onChange={set('nav_uppercase')} />
        <Toggle label="Line under the header" checked={h.show_border !== false} onChange={set('show_border')} />
      </Group>
    </div>
  );
}

export function AnnouncementEditor({ config, update, focus = {} }) {
  const a = config.announcement;
  const set = (k) => (v) => update({ ...config, announcement: { ...a, [k]: v } });
  return (
    <div className={st.stack}>
      <Toggle label="Show announcement bar" checked={a.enabled} onChange={set('enabled')} />
      <ListEditor name="items" items={a.items} onChange={set('items')} max={5} addLabel="Add message" itemLabel={(it) => it.text || 'Message'} focusId={focus.item} make={() => ({ id: uid('an'), text: 'New announcement', link: '' })}
        renderItem={(it, up) => (<><Field label="Text"><TextInput value={it.text} onChange={(v) => up({ ...it, text: v })} maxLength={120} label="Message" /></Field><Field label="Link (optional)"><LinkInput value={it.link} onChange={(v) => up({ ...it, link: v })} /></Field></>)} />
      <Field label="Background"><ColorInput value={a.bg} onChange={set('bg')} label="Bar background" /></Field>
      <Field label="Text colour"><ColorInput value={a.color} onChange={set('color')} label="Bar text colour" /></Field>
    </div>
  );
}

function ContactFields({ config, update }) {
  const c = config.contact;
  const set = (k) => (v) => update({ ...config, contact: { ...c, [k]: v } });
  return (
    <>
      <Field label="Phone"><TextInput value={c.phone} onChange={set('phone')} inputMode="tel" maxLength={20} label="Phone" /></Field>
      <Field label="WhatsApp (with country code)"><TextInput value={c.whatsapp} onChange={set('whatsapp')} inputMode="tel" placeholder="919876543210" maxLength={20} label="WhatsApp" /></Field>
      <Field label="Email"><TextInput value={c.email} onChange={set('email')} type="email" maxLength={120} label="Email" /></Field>
      <Field label="Address"><TextArea rows={2} value={c.address} onChange={set('address')} maxLength={300} label="Address" /></Field>
    </>
  );
}

function SocialList({ config, update }) {
  return (
    <ListEditor items={config.socials} onChange={(v) => update({ ...config, socials: v })} max={9} addLabel="Add social link" itemLabel={(so) => so.type} make={() => ({ id: uid('so'), type: 'instagram', url: '' })}
      renderItem={(so, up) => (<><Field label="Network"><Select value={so.type} onChange={(v) => up({ ...so, type: v })} options={SOCIAL_TYPES} label="Network" /></Field><Field label="Profile link"><TextInput value={so.url} onChange={(v) => up({ ...so, url: v.trim() })} placeholder="https://…" label="Profile link" /></Field></>)} />
  );
}

export function FooterEditor({ config, update, focus = {} }) {
  const f = config.footer;
  const set = (k) => (v) => update({ ...config, footer: { ...f, [k]: v } });
  const addBlock = (type) => set('blocks')([...(f.blocks || []), FOOTER_BLOCK_FACTORIES[type]()]);
  return (
    <div className={st.stack}>
      <Group title="Columns" open>
        <ListEditor name="blocks" items={f.blocks} onChange={set('blocks')} max={10} addLabel="Add link column" make={() => FOOTER_BLOCK_FACTORIES.links()} focusId={focus.field === 'blocks' ? focus.item : null}
          itemLabel={(b) => `${FOOTER_BLOCK_TYPES.find((t) => t.type === b.type)?.label || b.type}${b.title ? ` · ${b.title}` : ''}`}
          renderItem={(b, up) => (<>
            <Field label="Block type"><Select value={b.type} onChange={(t) => up({ ...FOOTER_BLOCK_FACTORIES[t](), id: b.id, title: b.title })} options={FOOTER_BLOCK_TYPES.map((t) => [t.type, t.label])} label="Block type" /></Field>
            {b.type !== 'brand' && <Field label="Heading"><TextInput value={b.title} onChange={(v) => up({ ...b, title: v })} maxLength={40} label="Column heading" /></Field>}
            {b.type === 'brand' && <><Toggle label="Show logo" checked={b.show_logo} onChange={(v) => up({ ...b, show_logo: v })} /><Field label="Description" hint={`Empty = your tagline. ${RICH_HINT}`}><TextArea value={b.text} onChange={(v) => up({ ...b, text: v })} label="Description" /></Field></>}
            {b.type === 'text' && <Field label="Text" hint={RICH_HINT}><TextArea value={b.text} onChange={(v) => up({ ...b, text: v })} label="Text" /></Field>}
            {b.type === 'links' && (
              <ListEditor items={b.links} onChange={(v) => up({ ...b, links: v })} max={12} addLabel="Add link" itemLabel={(l) => l.label || 'Link'} make={() => ({ id: uid('fl'), label: 'Link', link: '/' })}
                renderItem={(l, upl) => (<><Field label="Text"><TextInput value={l.label} onChange={(v) => upl({ ...l, label: v })} label="Link text" /></Field><Field label="Link"><LinkInput value={l.link} onChange={(v) => upl({ ...l, link: v })} /></Field></>)} />
            )}
            {b.type === 'contact' && (<>
              <ContactFields config={config} update={update} />
              <div className={st.deviceToggles}>
                <Toggle label="Phone" checked={b.show_phone !== false} onChange={(v) => up({ ...b, show_phone: v })} />
                <Toggle label="WhatsApp" checked={b.show_whatsapp !== false} onChange={(v) => up({ ...b, show_whatsapp: v })} />
                <Toggle label="Email" checked={b.show_email !== false} onChange={(v) => up({ ...b, show_email: v })} />
                <Toggle label="Address" checked={b.show_address !== false} onChange={(v) => up({ ...b, show_address: v })} />
              </div>
            </>)}
            {b.type === 'social' && (<>
              <Field label="Style"><Segmented value={b.style || 'icons'} onChange={(v) => up({ ...b, style: v })} options={[['icons', 'Icons'], ['text', 'Icons + names']]} /></Field>
              <SocialList config={config} update={update} />
            </>)}
            {b.type === 'image' && (<>
              <ImageInput value={b.image} onChange={(v) => up({ ...b, image: v })} kind="logo" />
              <Field label="Link (optional)"><LinkInput value={b.link} onChange={(v) => up({ ...b, link: v })} /></Field>
              <Field label={`Width (${b.width || 160}px)`}><Range value={b.width || 160} onChange={(v) => up({ ...b, width: v })} min={40} max={400} step={10} unit="px" label="Width" /></Field>
              <Field label={`Corner radius (${b.radius || 0}px)`}><Range value={b.radius || 0} onChange={(v) => up({ ...b, radius: v })} min={0} max={40} unit="px" label="Corner radius" /></Field>
            </>)}
            {b.type === 'custom' && <CustomBlocksEditor settings={b} set={(k) => (v) => up({ ...b, [k]: v })} />}
            <Field label="Alignment"><Segmented value={b.align || 'inherit'} onChange={(v) => up({ ...b, align: v })} options={[['inherit', 'Footer'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} /></Field>
            <div className={st.deviceToggles}>
              <Toggle label="Twice as wide (desktop)" checked={b.span === 2} onChange={(v) => up({ ...b, span: v ? 2 : 1 })} />
              <Toggle label="Hide on phones" checked={b.hide_mobile} onChange={(v) => up({ ...b, hide_mobile: v })} />
            </div>
          </>)} />
        <div className={st.quickAdd}>
          <span className={st.hint}>Quick add:</span>
          {[['links', 'Links'], ['text', 'Text'], ['contact', 'Contact'], ['social', 'Social'], ['image', 'Image'], ['custom', 'Custom']].map(([t, l]) => (
            <button key={t} type="button" className={st.mini} onClick={() => addBlock(t)} disabled={(f.blocks || []).length >= 10}>+ {l}</button>
          ))}
        </div>
      </Group>
      <Group title="Layout" open>
        <Field label="Alignment"><Segmented value={f.align || 'left'} onChange={set('align')} options={[['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]} /></Field>
        <Field label="Columns on desktop" hint="0 = fit automatically"><NumberInput value={f.columns} onChange={set('columns')} min={0} max={6} label="Columns on desktop" /></Field>
        <Field label="Phone layout"><Segmented value={f.mobile_layout || 'stack'} onChange={set('mobile_layout')} options={[['stack', 'Stacked'], ['two', '2 columns'], ['accordion', 'Collapsible']]} /></Field>
        <Field label="Spacing"><Segmented value={f.spacing || 'md'} onChange={set('spacing')} options={[['sm', 'Compact'], ['md', 'Normal'], ['lg', 'Roomy']]} /></Field>
      </Group>
      <Group title="Style">
        <Field label="Background"><ColorInput value={f.bg} onChange={set('bg')} label="Footer background" /></Field>
        <Field label="Text colour"><ColorInput value={f.color} onChange={set('color')} label="Footer text colour" /></Field>
        <Field label="Heading colour"><ColorInput value={f.heading_color} onChange={set('heading_color')} label="Footer heading colour" /></Field>
        <Field label="Text size"><Segmented value={f.text_size || 'md'} onChange={set('text_size')} options={[['sm', 'Small'], ['md', 'Normal'], ['lg', 'Large']]} /></Field>
      </Group>
      <Group title="Bottom bar" open={focus.field === 'copyright'}>
        <Field label="Copyright" hint="{year} and {store} are filled in automatically." name="copyright"><TextInput value={f.copyright} onChange={set('copyright')} maxLength={160} label="Copyright" /></Field>
        <Field label="Alignment"><Segmented value={f.bottom_align || 'split'} onChange={set('bottom_align')} options={[['split', 'Spread'], ['left', 'Left'], ['center', 'Centre']]} /></Field>
        <Toggle label="Divider line" checked={f.show_divider !== false} onChange={set('show_divider')} />
      </Group>
    </div>
  );
}

export function WidgetsEditor({ config, update, focus = {} }) {
  const list = config.widgets;
  return (
    <div className={st.stack}>
      <p className={st.hint}>Floating buttons stay in a corner of the screen while shoppers scroll.</p>
      <ListEditor items={list} onChange={(v) => update({ ...config, widgets: v })} max={6} addLabel="Add floating button" make={() => WIDGET_FACTORIES.whatsapp(config.contact.whatsapp)} focusId={focus.item}
        itemLabel={(w) => `${WIDGET_LIBRARY.find((t) => t.type === w.type)?.label || w.type}${w.enabled === false ? ' (off)' : ''}`}
        renderItem={(w, up) => {
          const s = w.settings;
          const set = (k) => (v) => up({ ...w, settings: { ...s, [k]: v } });
          return (<>
            <Field label="Type"><Select value={w.type} onChange={(t) => up({ ...WIDGET_FACTORIES[t](t === 'whatsapp' ? config.contact.whatsapp : config.contact.phone), id: w.id })} options={WIDGET_LIBRARY.map((t) => [t.type, t.label])} label="Button type" /></Field>
            <Toggle label="On" checked={w.enabled !== false} onChange={(v) => up({ ...w, enabled: v })} />
            {(w.type === 'whatsapp' || w.type === 'call') && <Field label={w.type === 'whatsapp' ? 'WhatsApp number (with country code)' : 'Phone number'}><TextInput value={s.number} onChange={set('number')} inputMode="tel" placeholder="919876543210" maxLength={20} label="Number" /></Field>}
            {w.type === 'whatsapp' && <><Field label="First message"><TextInput value={s.message} onChange={set('message')} maxLength={200} label="First message" /></Field><Field label="Label next to icon (optional)"><TextInput value={s.label} onChange={set('label')} maxLength={24} label="Label" /></Field></>}
            <Field label="Position"><Segmented value={s.position} onChange={set('position')} options={[['left', 'Bottom left'], ['right', 'Bottom right']]} /></Field>
            <Field label="Size (px)"><NumberInput value={s.size} onChange={set('size')} min={36} max={80} label="Size" /></Field>
            <div className={st.grid2}>
              <Field label="From the side (px)"><NumberInput value={s.offset_x} onChange={set('offset_x')} min={0} max={80} label="Distance from side" /></Field>
              <Field label="From the bottom (px)"><NumberInput value={s.offset_y} onChange={set('offset_y')} min={0} max={200} label="Distance from bottom" /></Field>
            </div>
            <Field label="Background"><ColorInput value={s.bg} onChange={set('bg')} allowEmpty={false} label="Button background" /></Field>
            <Field label="Icon colour"><ColorInput value={s.color} onChange={set('color')} allowEmpty={false} label="Icon colour" /></Field>
            <Toggle label="Show on phones" checked={s.show_mobile} onChange={set('show_mobile')} />
            <Toggle label="Show on desktop" checked={s.show_desktop} onChange={set('show_desktop')} />
          </>);
        }} />
    </div>
  );
}

export function ContactEditor({ config, update }) {
  return (
    <div className={st.stack}>
      <ContactFields config={config} update={update} />
      <Field label="Social links"><SocialList config={config} update={update} /></Field>
    </div>
  );
}

export function SeoEditor({ config, update, storeName }) {
  const s = config.seo;
  const set = (k) => (v) => update({ ...config, seo: { ...s, [k]: v } });
  return (
    <div className={st.stack}>
      <Field label="Page title" hint={`${(s.title || '').length}/60 characters. Empty = “${config.brand.name || storeName} – Shop on AajTeq”.`}><TextInput value={s.title} onChange={set('title')} maxLength={70} label="Page title" /></Field>
      <Field label="Description" hint={`${(s.description || '').length}/160 characters. Empty = your shop bio.`}><TextArea value={s.description} onChange={set('description')} maxLength={200} rows={3} label="Description" /></Field>
      <Field label="Picture for sharing" hint="Shown when your link is shared on WhatsApp, Facebook… Empty = your logo."><ImageInput value={s.image} onChange={set('image')} label="Sharing picture" /></Field>
      <p className={st.hint}>Your website appears in Google once you publish. Until then it is hidden from search engines.</p>
    </div>
  );
}

/* ───────── Spacing (Studio → Spacing mode) ───────── */

const SP_GROUPS = [
  { key: 'pad', title: 'Inside the section (padding)', hint: 'Space between the section edge and its content. Empty = theme default.', max: SPACING_LIMITS.pad,
    sides: [['pad_top', 'Top'], ['pad_bottom', 'Bottom'], ['pad_left', 'Left'], ['pad_right', 'Right']] },
  { key: 'margin', title: 'Outside the section (margin)', hint: 'Gap to the next section and to the page edges.', max: SPACING_LIMITS.margin,
    sides: [['margin_top', 'Above'], ['margin_bottom', 'Below'], ['margin_left', 'Left'], ['margin_right', 'Right']] },
];
export const SP_STEP = 8;
const spNum = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
export const stepValue = (cur, d, max) => (d > 0 ? Math.min(max, Math.floor(cur / SP_STEP) * SP_STEP + SP_STEP) : Math.max(0, Math.ceil(cur / SP_STEP) * SP_STEP - SP_STEP));

function SpacingStep({ id, label, value, placeholder, max, active, onChange, onFocus }) {
  const cur = value ?? placeholder ?? 0;
  return (
    <div className={`${st.spStep} ${active ? st.spStepOn : ''}`} data-field={id}>
      <label htmlFor={`sp-${id}`}>{label}</label>
      <div className={st.spStepRow}>
        <button type="button" className={st.spBtn} onClick={() => { onFocus?.(); onChange(stepValue(cur, -1, max)); }} disabled={cur <= 0} aria-label={`Less ${label}`}>−</button>
        <input
          id={`sp-${id}`} className={st.spInput} type="number" inputMode="numeric" min={0} max={max} step={SP_STEP}
          value={value ?? ''} placeholder={placeholder === null || placeholder === undefined ? 'Auto' : String(placeholder)}
          onFocus={onFocus}
          onChange={(e) => onChange(e.target.value === '' ? '' : Math.min(max, Math.max(0, Math.round(Number(e.target.value) || 0))))}
        />
        <button type="button" className={st.spBtn} onClick={() => { onFocus?.(); onChange(stepValue(cur, 1, max)); }} disabled={cur >= max} aria-label={`More ${label}`}>+</button>
      </div>
    </div>
  );
}

/** Clickable box-model picture: outer ring = margin, inner ring = padding. */
function SpacingDiagram({ appearance, computed, activeSide, onSide }) {
  const lab = (k) => { const v = spNum(appearance[k]); return v === null ? (computed?.[k] ?? 'auto') : v; };
  const hot = (k, cls) => (
    <button type="button" className={`${st.bmHot} ${cls} ${activeSide === k ? st.bmHotOn : ''}`} onClick={() => onSide(k)} aria-label={`${k.replace('_', ' ')}: ${lab(k)}`} aria-pressed={activeSide === k}>{lab(k)}</button>
  );
  return (
    <div className={st.bm}>
      <div className={st.bmMargin}>
        <span className={st.bmTag}>margin</span>
        {hot('margin_top', st.bmT)}{hot('margin_bottom', st.bmB)}{hot('margin_left', st.bmL)}{hot('margin_right', st.bmR)}
        <div className={st.bmPad}>
          <span className={st.bmTag}>padding</span>
          {hot('pad_top', st.bmT)}{hot('pad_bottom', st.bmB)}{hot('pad_left', st.bmL)}{hot('pad_right', st.bmR)}
          <div className={st.bmContent}>content</div>
        </div>
      </div>
    </div>
  );
}

/** Spacing of one section: padding (inside) + margin (outside), each side on its own, or all four at once. */
export function SpacingEditor({ appearance = {}, onChange, computed = {}, activeSide, onSide, theme, onTheme, onApplyAll, sectionCount = 0, hideSides = false }) {
  const set = (k, v) => onChange({ ...appearance, [k]: v });
  const setMany = (keys, v) => onChange({ ...appearance, ...Object.fromEntries(keys.map((k) => [k, v])) });
  const themeField = theme && onTheme && (
    <Field label="Default section spacing (whole website)" hint="Used by every side left on “Auto”.">
      <Segmented value={theme.spacing || 'comfortable'} onChange={(v) => onTheme({ ...theme, spacing: v })} options={[['compact', 'Compact'], ['comfortable', 'Comfortable'], ['spacious', 'Spacious']]} />
    </Field>
  );
  if (hideSides) return themeField;
  return (
    <div className={st.stack}>
      <p className={st.hint} style={{ margin: 0 }}>Tap a <b style={{ color: '#15803d' }}>green</b> (inside) or <b style={{ color: '#c2410c' }}>orange</b> (outside) band on the page, or a side below. Steps are {SP_STEP}px.</p>
      <SpacingDiagram appearance={appearance} computed={computed} activeSide={activeSide} onSide={onSide} />
      {SP_GROUPS.map((g) => {
        const keys = g.sides.map(([k]) => k);
        const vals = keys.map((k) => spNum(appearance[k]));
        const same = vals.every((v) => v === vals[0]) ? vals[0] : null;
        return (
          <div key={g.key} className={st.spGroup}>
            <div className={st.spGroupHead}>
              <strong>{g.title}</strong>
              <span className={st.hint}>{g.hint}</span>
            </div>
            <div className={st.spGrid}>
              {g.sides.map(([k, label]) => (
                <SpacingStep key={k} id={`appearance.${k}`} label={label} value={spNum(appearance[k])} placeholder={g.key === 'pad' ? computed[k] ?? null : 0}
                  max={g.max} active={activeSide === k} onFocus={() => onSide(k)} onChange={(v) => set(k, g.key === 'margin' && v === '' ? 0 : v)} />
              ))}
            </div>
            <SpacingStep id={`appearance.${g.key}_all`} label="All four sides" value={same} placeholder={same === null && g.key === 'pad' ? null : 0} max={g.max}
              onChange={(v) => setMany(keys, g.key === 'margin' && v === '' ? 0 : v)} />
            <div className={st.row}>
              <button type="button" className={st.mini} onClick={() => setMany(keys, 0)}>Remove all</button>
              <button type="button" className={st.mini} onClick={() => setMany(keys, g.key === 'pad' ? '' : 0)}>{g.key === 'pad' ? 'Theme default' : 'Reset'}</button>
            </div>
          </div>
        );
      })}
      {onApplyAll && sectionCount > 1 && (
        <button type="button" className={st.mini} onClick={onApplyAll}>Use this spacing for all {sectionCount} sections</button>
      )}
      {themeField}
    </div>
  );
}
