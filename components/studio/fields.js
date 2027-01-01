'use client';

// Form controls of the Website Studio (ported from ../client app/drop-with-us/_storefront/studio/fields.js).
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { MdDelete, MdArrowUpward, MdArrowDownward, MdAdd, MdContentCopy, MdImage } from 'react-icons/md';
import { uid } from '../../lib/utils';
import { safeImage } from '../../lib/links';
import { studioApi } from './api';
import { Spinner } from './ui';
import st from './studio.module.css';

/** What every editor may need: products, categories, link suggestions. */
export const StudioData = createContext({ products: [], categories: [], links: [] });
export const useStudioData = () => useContext(StudioData);

/** `name` marks the control so a tap on the matching element in the preview can scroll to and focus it. */
export function Field({ label, hint, children, name }) {
  return (
    <div className={st.field} data-field={name || undefined}>
      {label && <span className={st.label}>{label}</span>}
      {children}
      {hint && <p className={st.hint}>{hint}</p>}
    </div>
  );
}

export function TextInput({ value, onChange, label, ...props }) {
  return <input className={st.input} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)} {...props} />;
}

export function TextArea({ value, onChange, rows = 4, label, ...props }) {
  return <textarea className={st.input} rows={rows} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)} {...props} />;
}

export function NumberInput({ value, onChange, min, max, step = 1, label, ...props }) {
  return (
    <input
      className={st.input} type="number" inputMode="numeric" value={value ?? ''} min={min} max={max} step={step} aria-label={label}
      onChange={(e) => {
        if (e.target.value === '') return onChange('');
        let n = Number(e.target.value);
        if (!Number.isFinite(n)) return undefined;
        if (min !== undefined) n = Math.max(min, n);
        if (max !== undefined) n = Math.min(max, n);
        return onChange(n);
      }}
      {...props}
    />
  );
}

export function Select({ value, onChange, options, label, ...props }) {
  return (
    <select className={st.input} value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)} {...props}>
      {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o}</option>))}
    </select>
  );
}

export function Toggle({ checked, onChange, label }) {
  return <label className={st.toggle}><input type="checkbox" checked={Boolean(checked)} onChange={(e) => onChange(e.target.checked)} /> <span>{label}</span></label>;
}

export function Range({ value, onChange, min = 0, max = 100, step = 1, unit = '', label }) {
  return (
    <div className={st.rangeRow}>
      <input type="range" className={st.range} min={min} max={max} step={step} value={Number(value) || 0} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} />
      <span className={st.rangeVal}>{Number(value) || 0}{unit}</span>
    </div>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className={st.segmented} role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? st.segOn : ''} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export function ColorInput({ value, onChange, allowEmpty = true, label = 'Colour' }) {
  const v = /^#[0-9a-f]{6}$/i.test(value || '') ? value : '';
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  return (
    <div className={st.colorRow}>
      <input type="color" value={v || '#ffffff'} onChange={(e) => onChange(e.target.value)} aria-label={`Pick ${label.toLowerCase()}`} />
      <input
        className={st.input} value={text} placeholder={allowEmpty ? 'Theme default' : '#000000'} maxLength={7} aria-label={`${label} (hex)`}
        onChange={(e) => {
          const t = e.target.value.trim();
          setText(t);
          // only a complete #hex (or empty) reaches the design
          if (/^#[0-9a-f]{6}$/i.test(t) || /^#[0-9a-f]{3}$/i.test(t) || (allowEmpty && t === '')) onChange(t);
        }}
      />
      {allowEmpty && value && <button type="button" className={st.mini} onClick={() => onChange('')}>Reset</button>}
    </div>
  );
}

let linkListId = 0;
/** Link field with suggestions: home, all products, sections on this page (#anchors), products, AajTeq pages. */
export function LinkInput({ value, onChange, label = 'Link' }) {
  const { links } = useStudioData();
  const [id] = useState(() => `sf-links-${++linkListId}`);
  const [focused, setFocused] = useState(false);
  return (
    <>
      <input className={st.input} value={value || ''} onChange={(e) => onChange(e.target.value.trim())} placeholder="/, #section, https://…" list={id} aria-label={label} onFocus={() => setFocused(true)} />
      {/* suggestions are only rendered once the field is used (a long product list in every link field is heavy) */}
      {focused && <datalist id={id}>{links.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>}
    </>
  );
}

/** Upload (resized on the image server) or paste an https image URL. Never data: URLs. */
export function ImageInput({ value, onChange, kind = 'banner', label = 'Image' }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const upload = async (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setError('Use a JPG, PNG or WebP image.'); return; }
    if (file.size > 6 * 1024 * 1024) { setError('Image must be 6 MB or smaller.'); return; }
    setBusy(true);
    setError(null);
    try {
      onChange(await studioApi.upload(file, kind));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  };
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  return (
    <div className={st.stack}>
      <div className={st.imageRow}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <div className={st.imagePreview}>{safeImage(value) ? <img src={value} alt="" /> : <MdImage size={22} aria-hidden="true" />}</div>
        <div className={st.stack} style={{ flex: 1 }}>
          <button type="button" className={st.mini} onClick={() => ref.current?.click()} disabled={busy}>{busy ? <Spinner /> : null} {value ? 'Replace image' : 'Upload image'}</button>
          {value && <button type="button" className={st.mini} onClick={() => onChange('')}>Remove</button>}
        </div>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} aria-label={`Upload ${label.toLowerCase()}`} />
      </div>
      <input
        className={st.input} value={text} placeholder="or paste an https:// image link" aria-label={`${label} link`}
        onChange={(e) => {
          const t = e.target.value.trim();
          setText(t);
          if (t === '' || safeImage(t)) { setError(null); onChange(t); } else setError('Only https:// image links work.');
        }}
      />
      {error && <p className={st.error} role="alert">{error}</p>}
    </div>
  );
}

export function ProductPicker({ value = [], onChange, max = 24 }) {
  const { products } = useStudioData();
  const [q, setQ] = useState('');
  const ids = value.map(String);
  const list = products.filter((p) => !q || p.title.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className={st.stack}>
      <input className={st.input} placeholder="Search your products" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
      <div className={st.pickList}>
        {list.map((p) => {
          const on = ids.includes(String(p.id));
          return (
            <label key={p.id} className={st.pick}>
              <input type="checkbox" checked={on} disabled={!on && ids.length >= max} onChange={() => onChange(on ? value.filter((x) => String(x) !== String(p.id)) : [...value, p.id])} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.image && <img src={p.image} alt="" />}<span>{p.title}{!p.in_stock ? ' · sold out' : ''}</span>
            </label>
          );
        })}
        {!list.length && <p className={st.hint}>No products found. Add products in your seller dashboard.</p>}
      </div>
      <p className={st.hint}>{ids.length} selected (shown in this order)</p>
    </div>
  );
}

/** Repeatable list (slides, FAQ items, links…): add, remove, duplicate, reorder. */
export function ListEditor({ items = [], onChange, make, renderItem, itemLabel = (it, i) => `Item ${i + 1}`, max = 20, addLabel = 'Add item', focusId = null, name }) {
  const [open, setOpen] = useState(focusId || items[0]?.id || null);
  useEffect(() => { if (focusId) setOpen(focusId); }, [focusId]);
  const update = (i, next) => onChange(items.map((it, j) => (j === i ? next : it)));
  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const copy = [...items];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    onChange(copy);
  };
  return (
    <div className={st.stack} data-field={name || undefined}>
      {items.map((it, i) => (
        <div key={it.id || i} className={`${st.listItem} ${open === it.id ? st.listOpen : ''}`} data-list-item={it.id}>
          <div className={st.listHead}>
            <button type="button" className={st.listTitle} onClick={() => setOpen(open === it.id ? null : it.id)} aria-expanded={open === it.id}>{itemLabel(it, i)}</button>
            <button type="button" className={st.iconMini} onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up"><MdArrowUpward /></button>
            <button type="button" className={st.iconMini} onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label="Move down"><MdArrowDownward /></button>
            <button type="button" className={st.iconMini} disabled={items.length >= max} onClick={() => onChange([...items.slice(0, i + 1), { ...structuredClone(it), id: uid('it') }, ...items.slice(i + 1)])} aria-label="Duplicate"><MdContentCopy /></button>
            <button type="button" className={st.iconMini} onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label="Remove"><MdDelete /></button>
          </div>
          {open === it.id && <div className={st.listBody}>{renderItem(it, (next) => update(i, next), i)}</div>}
        </div>
      ))}
      {items.length < max && <button type="button" className={st.mini} onClick={() => { const it = make(); onChange([...items, it]); setOpen(it.id); }}><MdAdd /> {addLabel}</button>}
    </div>
  );
}
