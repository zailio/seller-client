'use client';

// Website Studio: the visual editor of a seller's home page.
// Ported from ../client app/drop-with-us/_storefront/studio/Studio.js (home page only, no cart / product page).
//
// Desktop (> 900px): top bar | section navigator | live preview (the real renderer, scaled to fit) | settings.
// Phones: the real website fills the screen; a floating Edit button starts edit mode, settings open in bottom sheets.
// Editing contract: ONE capture-phase click handler on the preview (see components/site/edit.js).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MdClose, MdUndo, MdRedo, MdDesktopWindows, MdTabletMac, MdPhoneIphone, MdArrowUpward, MdArrowDownward, MdContentCopy,
  MdDelete, MdAdd, MdHistory, MdOpenInNew, MdLayers, MdCheck, MdChevronLeft, MdOpenInFull, MdCloseFullscreen,
  MdVisibility, MdVisibilityOff, MdEdit, MdTouchApp, MdBorderOuter,
} from 'react-icons/md';
import { SiteShell } from '../site/Site';
import Sections from '../site/Sections';
import {
  normalizeConfig, isSiteDesign, SECTION_PRESETS, createFromPreset, sampleSections, sectionLabel, publishProblems,
  SPACING_KEYS, SPACING_LIMITS,
} from '../../lib/schema';
import { convertLegacy } from '../../lib/legacy';
import { uid } from '../../lib/utils';
import { siteUrl, storeInfoUrl, MAIN_ORIGIN, productUrl } from '../../lib/config';
import { studioApi } from './api';
import { Modal, ConfirmDialog, Spinner, useToast } from './ui';
import { StudioData } from './fields';
import {
  SectionEditor, ThemeEditor, BrandEditor, HeaderEditor, AnnouncementEditor, FooterEditor, WidgetsEditor, ContactEditor, SeoEditor,
  SpacingEditor, stepValue,
} from './editors';
import Navigator from './Navigator';
import SectionLibrary from './SectionLibrary';
import st from './studio.module.css';

const DEVICES = [['desktop', 'Desktop', MdDesktopWindows, 1280], ['tablet', 'Tablet', MdTabletMac, 820], ['mobile', 'Phone', MdPhoneIphone, 390]];
const GLOBAL_LABELS = { theme: 'Theme', brand: 'Brand', header: 'Header & menu', announcement: 'Announcement bar', footer: 'Footer', widgets: 'Floating buttons', contact: 'Contact & social', seo: 'SEO' };
const SETTINGS_GRID = [['theme', 'Theme'], ['brand', 'Brand'], ['contact', 'Contact & social'], ['seo', 'SEO']];
const HISTORY_MAX = 60;
const COALESCE_MS = 700; // quick repeated edits (typing, − / + taps) are one Undo step
const AUTOSAVE_MS = 1500; // one save after the last change, never one request per keystroke
const SMALL = '(max-width: 900px)';
const LAYER_ID = 'studio-overlay';
const PAD_CSS = { pad_top: 'paddingTop', pad_right: 'paddingRight', pad_bottom: 'paddingBottom', pad_left: 'paddingLeft' };
const spValue = (ap, side) => { const v = ap?.[side]; return v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v); };
const cx = (...c) => c.filter(Boolean).join(' ');
const splitTarget = (target) => { const i = String(target).indexOf(':'); return [target.slice(0, i), target.slice(i + 1)]; };
const esc = (v) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&'));

// When the Studio unmounts it steps back over its own history entry. A remount right after (React's development
// double-mount) must not read that step as the user pressing Back, which would close the Studio straight away.
let selfBackAt = 0;

export default function Studio({ initial, dashboardUrl }) {
  const toast = useToast();
  const store = initial.store;
  const sub = store.sub_dom;
  const [meta, setMeta] = useState({ published: initial.published, previewToken: initial.preview_token, publishedEngine: initial.published_engine });
  const first = initial.start;
  const [history, setHistory] = useState({ list: [first.config], index: 0 });
  const [revision, setRevision] = useState(initial.revision || 0);
  const [saveState, setSaveState] = useState(first.dirty ? 'dirty' : 'saved'); // saved | dirty | saving | error | conflict
  const [legacyNote, setLegacyNote] = useState(first.legacy);
  const [device, setDevice] = useState('desktop');
  const [selected, setSelected] = useState(null); // { kind: 'section'|'global', id, field?, item?, nonce }
  const [editing, setEditing] = useState(true);
  const [spacing, setSpacing] = useState(false);
  const [spActive, setSpActive] = useState(null); // { target, side }
  const [spComputed, setSpComputed] = useState({});
  const [isSmall, setIsSmall] = useState(false);
  const [sheet, setSheet] = useState(null); // phones: null | 'settings' | 'navigator'
  const [sheetFull, setSheetFull] = useState(false);
  const [adding, setAdding] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [versions, setVersions] = useState(null);
  const [frameWidth, setFrameWidth] = useState(0);
  const lastPush = useRef(0);
  const dragFrom = useRef(null);
  const saveTimer = useRef(null);
  const frameRef = useRef(null);
  const scrollRef = useRef(null);
  const panelRef = useRef(null);
  const focusEl = useRef(null);
  const describeRef = useRef(() => ({}));
  const saving = useRef(null);

  const config = history.list[history.index];
  const sections = config.sections;

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const mq = window.matchMedia(SMALL);
    const apply = (small) => { setIsSmall(small); if (small) { setDevice('mobile'); setEditing(false); } };
    apply(mq.matches);
    const onChange = (e) => { setIsSmall(e.matches); if (!e.matches) setSheet(null); };
    mq.addEventListener('change', onChange);
    return () => { document.body.style.overflow = prev; mq.removeEventListener('change', onChange); };
  }, []);

  useEffect(() => {
    if (!frameRef.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    ro.observe(frameRef.current);
    return () => ro.disconnect();
  }, []);

  /* ───────── history ───────── */
  const update = useCallback((next, { coalesce = true } = {}) => {
    setHistory((h) => {
      const now = Date.now();
      const base = h.list.slice(0, h.index + 1);
      const replace = coalesce && now - lastPush.current < COALESCE_MS && base.length > 1;
      lastPush.current = coalesce ? now : 0;
      const list = replace ? [...base.slice(0, -1), next] : [...base, next].slice(-HISTORY_MAX);
      return { list, index: list.length - 1 };
    });
    setSaveState('dirty');
  }, []);
  const undo = useCallback(() => { lastPush.current = 0; setHistory((h) => ({ ...h, index: Math.max(0, h.index - 1) })); setSaveState('dirty'); }, []);
  const redo = useCallback(() => { lastPush.current = 0; setHistory((h) => ({ ...h, index: Math.min(h.list.length - 1, h.index + 1) })); setSaveState('dirty'); }, []);

  /* ───────── saving ───────── */
  const save = useCallback(async ({ force = false } = {}) => {
    clearTimeout(saveTimer.current);
    if (saving.current) return saving.current;
    const sent = config;
    setSaveState('saving');
    const run = (async () => {
      try {
        const r = await studioApi.save(sent, revision, force);
        setRevision(r.revision);
        if (r.preview_token) setMeta((m) => ({ ...m, previewToken: r.preview_token }));
        // a change made while this request was running keeps the state "dirty" (saved again by the autosave)
        setSaveState((stNow) => (stNow === 'saving' ? 'saved' : stNow));
        return true;
      } catch (e) {
        if (e.status === 409) { setSaveState('conflict'); return false; }
        setSaveState('error');
        toast(e.message, 'error');
        return false;
      } finally {
        saving.current = null;
      }
    })();
    saving.current = run;
    return run;
  }, [config, revision, toast]);

  useEffect(() => {
    if (saveState !== 'dirty') return undefined;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => save(), AUTOSAVE_MS);
    return () => clearTimeout(saveTimer.current);
  }, [saveState, history, save]);

  const spActiveRef = useRef(null);
  spActiveRef.current = spActive;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (adding || confirmPublish || versions || confirmDelete) return;
        if (spActiveRef.current) { setSpActive(null); return; }
        if (sheet) { setSheet(null); return; }
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
      if (k === 's') { e.preventDefault(); save(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, undo, redo, sheet, adding, confirmPublish, versions, confirmDelete]);

  useEffect(() => {
    const onUnload = (e) => { if (saveState === 'dirty' || saveState === 'saving') { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [saveState]);

  const closeStudio = useCallback(async () => {
    if (saveState === 'dirty' || saveState === 'saving') await save();
    window.location.href = dashboardUrl;
  }, [saveState, save, dashboardUrl]);

  // phone back button: closes the sheet, then leaves edit mode, then saves and closes — never loses work
  const backState = useRef({});
  backState.current = { sheet, editing, isSmall, adding, closeStudio };
  useEffect(() => {
    const push = () => window.history.pushState({ ...window.history.state, studio: true }, '', window.location.href);
    if (!window.history.state?.studio) push();
    const onPop = (e) => {
      if (e.state?.studio) return;
      if (Date.now() - selfBackAt < 1500) { selfBackAt = 0; push(); return; }
      const b = backState.current;
      if (b.adding) { setAdding(false); push(); return; }
      if (b.sheet) { setSheet(null); push(); return; }
      if (b.isSmall && b.editing) { setEditing(false); setSelected(null); push(); return; }
      b.closeStudio();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (window.history.state?.studio) { selfBackAt = Date.now(); window.history.back(); }
    };
  }, []);

  // after a tap in the preview: open + scroll to + focus + flash the matching control in the settings panel
  useEffect(() => {
    if (!selected || (!selected.field && !selected.item)) return undefined;
    const t = setTimeout(() => {
      const root = panelRef.current;
      if (!root) return;
      let el = selected.field ? root.querySelector(`[data-field="${esc(selected.field)}"]`) : null;
      if (selected.item) {
        const li = root.querySelector(`[data-list-item="${esc(selected.item)}"]`);
        if (li) el = (selected.field && li.querySelector(`[data-field="${esc(selected.field)}"]`)) || li;
      }
      if (!el) return;
      for (let d = el.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      if (!window.matchMedia(SMALL).matches) {
        const input = el.querySelector('input:not([type=file]):not([type=color]):not([type=checkbox]):not([type=range]), textarea');
        input?.focus({ preventScroll: true });
      }
      el.classList.add(st.flash);
      setTimeout(() => el.classList.remove(st.flash), 1400);
    }, 90);
    return () => clearTimeout(t);
  }, [selected]);

  useEffect(() => {
    if (editing) return;
    focusEl.current?.removeAttribute('data-edit-focus');
    focusEl.current = null;
    setSpacing(false);
    setSpActive(null);
  }, [editing]);

  const selectedTarget = selected ? `${selected.kind}:${selected.id}` : null;
  const describeStable = useCallback((t) => describeRef.current(t), []);
  const editCtx = useMemo(() => ({
    editing, spacing: editing && spacing, spActive: editing && spacing ? spActive : null,
    selected: selectedTarget, item: selected?.item || null, describe: describeStable,
  }), [editing, spacing, spActive, selectedTarget, selected?.item, describeStable]);

  // the real padding of the selected section (what "Auto" means right now)
  useEffect(() => {
    if (!spacing || selected?.kind !== 'section') return;
    const el = scrollRef.current?.querySelector(`[data-section-id="${esc(selected.id)}"]`);
    if (!el) return;
    const cs = getComputedStyle(el);
    const next = Object.fromEntries(Object.entries(PAD_CSS).map(([k, prop]) => [k, Math.round(parseFloat(cs[prop]) || 0)]));
    setSpComputed((prev) => (Object.keys(next).every((k) => prev[k] === next[k]) ? prev : next));
  });

  /* ───────── data for editors ───────── */
  const products = initial.products || [];
  const categories = initial.categories || [];
  const studioData = useMemo(() => ({
    products,
    categories,
    links: [
      ['/', 'Home page of your website'],
      [storeInfoUrl(sub), 'All your products on AajTeq'],
      ...sections.map((x) => [`#${x.id}`, `Section: ${sectionLabel(x)}`]),
      ...categories.slice(0, 30).map((c) => [`${storeInfoUrl(sub)}?category=${encodeURIComponent(c.name)}`, `Category: ${c.name}`]),
      ...products.slice(0, 50).map((p) => [productUrl(p.id), `Product: ${p.title}`]),
      [MAIN_ORIGIN, 'AajTeq home'],
    ],
  }), [products, categories, sections, sub]);

  /* ───────── section operations ───────── */
  const setSections = (list, opts = { coalesce: false }) => update({ ...config, sections: list }, opts);
  const replaceSection = (idx, next, opts) => setSections(sections.map((x, i) => (i === idx ? next : x)), opts);
  const setAppearance = (idx, appearance) => { const sec = sections[idx]; replaceSection(idx, { ...sec, settings: { ...sec.settings, appearance, sample: undefined } }, { coalesce: true }); };
  const indexOf = (target) => { const [kind, id] = splitTarget(target); return kind === 'section' ? sections.findIndex((x) => x.id === id) : -1; };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= sections.length) return; const c = [...sections]; [c[i], c[j]] = [c[j], c[i]]; setSections(c); };
  const dropOn = (i) => { const from = dragFrom.current; dragFrom.current = null; if (from === null || from === i) return; const c = [...sections]; const [m] = c.splice(from, 1); c.splice(i, 0, m); setSections(c); };
  const toggleAt = (i) => setSections(sections.map((x, j) => (j === i ? { ...x, enabled: x.enabled === false } : x)));
  const duplicateAt = (i) => {
    if (sections.length >= 40) { toast('A page can have up to 40 sections.', 'error'); return; }
    const copy = { ...structuredClone(sections[i]), id: uid('sec') };
    setSections([...sections.slice(0, i + 1), copy, ...sections.slice(i + 1)]);
    setSelected({ kind: 'section', id: copy.id, nonce: Date.now() });
  };
  const deleteAt = (i) => {
    const it = sections[i];
    setSections(sections.filter((x) => x.id !== it.id));
    if (selected?.id === it.id) { setSelected(null); setSheet(null); }
    toast(`${sectionLabel(it)} deleted`, 'info', { label: 'Undo', onClick: () => undo() });
  };

  const computedPad = (id, side) => {
    const el = scrollRef.current?.querySelector(`[data-section-id="${esc(id)}"]`);
    return el && PAD_CSS[side] ? Math.round(parseFloat(getComputedStyle(el)[PAD_CSS[side]]) || 0) : 0;
  };
  // Spacing toolbar on the page: − / + in 8px steps from the real current value, remove (0) or theme default
  const changeSpacing = (target, side, op) => {
    const idx = indexOf(target);
    if (idx < 0 || !SPACING_KEYS.includes(side)) return;
    const ap = sections[idx].settings?.appearance || {};
    const isPad = side.startsWith('pad_');
    const max = isPad ? SPACING_LIMITS.pad : SPACING_LIMITS.margin;
    const cur = spValue(ap, side) ?? (isPad ? computedPad(sections[idx].id, side) : 0);
    let next;
    if (op === 'inc') next = stepValue(cur, 1, max);
    else if (op === 'dec') next = stepValue(cur, -1, max);
    else if (op === 'zero') next = 0;
    else next = isPad ? '' : 0;
    setAppearance(idx, { ...ap, [side]: next });
  };
  const applySpacingToAll = (idx) => {
    const src = sections[idx].settings?.appearance || {};
    const pick = Object.fromEntries(SPACING_KEYS.map((k) => [k, src[k] ?? (k.startsWith('pad_') ? '' : 0)]));
    setSections(sections.map((x) => ({ ...x, settings: { ...x.settings, appearance: { ...(x.settings?.appearance || {}), ...pick } } })));
    toast(`Spacing copied to all ${sections.length} sections`);
  };

  // scroll the preview so a target sits at the top (below a sticky header)
  const scrollToTarget = (target, tries = 6) => {
    const sc = scrollRef.current;
    const el = sc?.querySelector(`[data-edit="${esc(target)}"]`);
    if (!el) { if (tries > 0) setTimeout(() => scrollToTarget(target, tries - 1), 60); return; }
    const scaleNow = sc.getBoundingClientRect().width / sc.offsetWidth || 1;
    const header = sc.querySelector('[data-edit="global:header"]');
    const offset = header && target !== 'global:header' && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;
    const top = (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) / scaleNow + sc.scrollTop - offset - 8;
    sc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  };

  const selectTarget = (target, { field = null, item = null, open = false, scroll = false } = {}) => {
    const [kind, id] = splitTarget(target);
    if (kind === 'section' && indexOf(target) < 0) return;
    setSelected({ kind, id, field, item, nonce: Date.now() });
    if (!editing) setEditing(true);
    if (open && isSmall) { setSheet('settings'); scroll = true; }
    if (scroll) scrollToTarget(target);
  };

  const markFocus = (el) => {
    focusEl.current?.removeAttribute('data-edit-focus');
    focusEl.current = el;
    el?.setAttribute('data-edit-focus', '');
  };

  const runAction = (action, target, side = null) => {
    if (action === 'open') { selectTarget(target, { open: true }); return; }
    if (action === 'sp-pick') {
      const same = spActive?.target === target && spActive?.side === side;
      setSpActive(same ? null : { target, side });
      if (!same) selectTarget(target, { field: `appearance.${side}` });
      return;
    }
    if (action.startsWith('sp-')) { changeSpacing(target, side, action.slice(3)); return; }
    const i = indexOf(target);
    if (i < 0) return;
    if (action === 'up') move(i, -1);
    if (action === 'down') move(i, 1);
    if (action === 'duplicate') duplicateAt(i);
    if (action === 'toggle') toggleAt(i);
    if (action === 'delete') setConfirmDelete(target);
    if (action === 'up' || action === 'down') setTimeout(() => scrollToTarget(target), 30);
  };

  describeRef.current = (target) => {
    const [kind, id] = splitTarget(target);
    if (kind === 'global') return { label: GLOBAL_LABELS[id] || id };
    const i = indexOf(target);
    if (i < 0) return {};
    return { label: sectionLabel(sections[i]), movable: true, first: i === 0, last: i === sections.length - 1, hidden: sections[i].enabled === false };
  };

  /* ───────── one capture handler for the whole preview ───────── */
  const onPreviewClick = (e) => {
    const t = e.target instanceof Element ? e.target : e.target?.parentElement;
    if (!t || t.closest('[data-studio-ui]')) return; // Studio controls floating over the preview
    if (!editing) {
      // "Try it": like the live site, but the Studio itself never navigates (links open a new tab, "/" stays here)
      const a = t.closest('a[href]');
      const href = a?.getAttribute('href') || '';
      if (a && (href === '/' || href.startsWith('#'))) {
        e.preventDefault();
        const target = href.length > 1 ? scrollRef.current?.querySelector(`[id="${esc(href.slice(1))}"]`) : null;
        if (target) target.scrollIntoView({ behavior: 'smooth' }); else scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const act = t.closest('[data-edit-action]');
    if (act) { runAction(act.getAttribute('data-edit-action'), act.getAttribute('data-edit-for'), act.getAttribute('data-sp-side')); return; }
    const el = t.closest('[data-edit]');
    if (!el) { if (spacing) setSpActive(null); return; }
    const fEl = t.closest('[data-edit-field]');
    const own = fEl && el.contains(fEl) ? fEl : null;
    const target = el.getAttribute('data-edit');
    if (spacing) { setSpActive(null); selectTarget(target, { open: !target.startsWith('section:') }); return; }
    markFocus(own);
    selectTarget(target, {
      field: own?.getAttribute('data-edit-field') || null,
      item: own?.getAttribute('data-edit-item') || el.getAttribute('data-edit-item') || null,
      open: true,
    });
  };
  const blockInEdit = (e) => { if (editing) { e.preventDefault(); e.stopPropagation(); } };

  const addPreset = (presetId) => {
    if (sections.length >= 40) { toast('A page can have up to 40 sections.', 'error'); return; }
    const it = createFromPreset(presetId, sub);
    if (!it) return;
    const at = selected?.kind === 'section' ? sections.findIndex((x) => x.id === selected.id) : -1;
    setSections(at >= 0 ? [...sections.slice(0, at + 1), it, ...sections.slice(at + 1)] : [...sections, it]);
    setAdding(false);
    setEditing(true);
    setSpacing(false);
    setSelected({ kind: 'section', id: it.id, nonce: Date.now() });
    if (isSmall) setSheet('settings');
    setTimeout(() => scrollToTarget(`section:${it.id}`), 50);
  };

  const openGlobal = (k) => { setSelected({ kind: 'global', id: k, nonce: Date.now() }); setEditing(true); setSpacing(false); setSheet(isSmall ? 'settings' : null); };
  const startSpacing = (forSection = null) => {
    setEditing(true);
    setSpacing(true);
    setSpActive(null);
    if (forSection) setSelected({ kind: 'section', id: forSection, nonce: Date.now() }); else setSelected((sel) => (sel?.kind === 'section' ? sel : null));
    if (isSmall) setSheet(null);
  };

  /* ───────── settings panel ───────── */
  const focus = { field: selected?.field || null, item: selected?.item || null };
  let editor = null;
  let editorTitle = 'Settings';
  const selIndex = selected?.kind === 'section' ? sections.findIndex((x) => x.id === selected.id) : -1;
  const selItem = selIndex >= 0 ? sections[selIndex] : null;
  if (selItem && spacing) {
    editorTitle = `Spacing · ${sectionLabel(selItem)}`;
    editor = (
      <SpacingEditor
        appearance={selItem.settings?.appearance || {}}
        onChange={(ap) => setAppearance(selIndex, ap)}
        computed={spComputed}
        activeSide={spActive?.target === `section:${selItem.id}` ? spActive.side : null}
        onSide={(side) => setSpActive({ target: `section:${selItem.id}`, side })}
        theme={config.theme}
        onTheme={(t) => update({ ...config, theme: t })}
        onApplyAll={() => applySpacingToAll(selIndex)}
        sectionCount={sections.length}
      />
    );
  } else if (selItem) {
    editorTitle = sectionLabel(selItem);
    editor = (
      <SectionEditor
        key={selItem.id}
        section={selItem}
        focus={focus}
        onOpenSpacing={() => startSpacing(selItem.id)}
        onChange={(raw) => {
          // the first real edit turns sample content into the seller's own content
          const next = raw.settings?.sample ? { ...raw, settings: { ...raw.settings, sample: undefined } } : raw;
          replaceSection(selIndex, next, { coalesce: true });
        }}
      />
    );
  } else if (selected?.kind === 'global') {
    editorTitle = GLOBAL_LABELS[selected.id] || 'Settings';
    const props = { config, update, focus };
    editor = {
      theme: <ThemeEditor theme={config.theme} onChange={(t) => update({ ...config, theme: t })} />,
      brand: <BrandEditor {...props} />,
      header: <HeaderEditor {...props} />,
      announcement: <AnnouncementEditor {...props} />,
      footer: <FooterEditor {...props} />,
      widgets: <WidgetsEditor {...props} />,
      contact: <ContactEditor {...props} />,
      seo: <SeoEditor {...props} storeName={store.name} />,
    }[selected.id] || null;
  }
  if (!editor && spacing) {
    editorTitle = 'Spacing';
    editor = (
      <div className={st.stack}>
        <p className={st.hint}>Every section now shows its spacing: <b style={{ color: '#15803d' }}>green</b> = space inside the section, <b style={{ color: '#c2410c' }}>orange</b> = space outside it (the gap to the next section). Tap a band to make it bigger, smaller or remove it.</p>
        <SpacingEditor appearance={{}} onChange={() => {}} computed={{}} onSide={() => {}} theme={config.theme} onTheme={(t) => update({ ...config, theme: t })} hideSides />
      </div>
    );
  }
  if (!editor) editor = <p className={st.hint}>Tap any part of the preview to edit it, or pick a section in the list. Use “Theme” for colours and fonts.</p>;

  const deviceInfo = DEVICES.find(([d]) => d === device);
  const fitPhone = isSmall && device === 'mobile';
  const deviceWidth = fitPhone ? Math.max(300, frameWidth || 390) : deviceInfo[3];
  const pad = fitPhone ? 0 : 32;
  const scale = !fitPhone && frameWidth && deviceWidth > frameWidth - pad ? (frameWidth - pad) / deviceWidth : 1;
  const saveLabel = { saved: 'Saved', dirty: 'Unsaved changes', saving: 'Saving…', error: 'Save failed', conflict: 'Changed elsewhere' }[saveState];
  const problems = publishProblems(config);
  const samples = sampleSections(sections);
  const previewUrl = meta.previewToken ? `${siteUrl(sub)}/?preview=${encodeURIComponent(meta.previewToken)}` : null;

  const publish = async () => {
    setPublishing(true);
    try {
      if (saveState !== 'saved' && !(await save())) { setPublishing(false); return; }
      const r = await studioApi.publish();
      await studioApi.refreshPublic();
      setMeta((m) => ({ ...m, published: true, publishedEngine: 'seller-site-v1' }));
      setLegacyNote(false);
      setConfirmPublish(false);
      toast(`Your website is live${r?.version ? ` (version ${r.version})` : ''}`, 'info', { label: 'Open', onClick: () => window.open(`${siteUrl(sub)}/`, '_blank', 'noopener') });
    } catch (e) {
      toast(e.body?.problems?.[0] || e.message, 'error');
    } finally {
      setPublishing(false);
    }
  };
  const hideSamples = () => {
    const ids = new Set(samples.map((x) => x.id));
    setSections(sections.map((x) => (ids.has(x.id) ? { ...x, enabled: false } : x)));
  };
  const openVersions = async () => {
    try { setVersions(await studioApi.versions().then((d) => d.versions || [])); } catch (e) { toast(e.message, 'error'); }
  };
  const restore = async (version, andPublish) => {
    try {
      if (saveState === 'dirty') await save();
      const r = await studioApi.restore(version, andPublish);
      const seed = { sub, name: store.name, logo: store.logo, banner: store.banner, bio: store.bio };
      const cfg = isSiteDesign(r.draft) ? normalizeConfig(r.draft, seed) : convertLegacy(r.draft, seed);
      if (r.revision !== undefined) setRevision(r.revision);
      if (r.preview_token) setMeta((m) => ({ ...m, previewToken: r.preview_token }));
      update(cfg, { coalesce: false });
      if (isSiteDesign(r.draft)) setSaveState('saved');
      setVersions(null);
      if (andPublish) { await studioApi.refreshPublic(); setMeta((m) => ({ ...m, published: true })); }
      toast(andPublish ? `Version ${version} is live again` : `Version ${version} loaded into your draft`);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const discardDraft = async () => {
    const live = versions?.find((v) => v.live);
    if (live) await restore(live.version, false);
  };
  const sheetOpen = isSmall && sheet;
  const rc = {
    config, products, categories, sub, storeName: store.name, home: '/', mode: 'studio', edit: editCtx, device, layerId: LAYER_ID,
  };

  const navigator = (
    <Navigator
      items={sections}
      labelOf={sectionLabel}
      selectedTarget={selectedTarget}
      onSelect={(target) => { selectTarget(target, { scroll: true }); if (isSmall) setSheet(null); }}
      onEdit={(target) => { selectTarget(target, { open: true, scroll: true }); }}
      onToggle={toggleAt}
      onMove={move}
      onDrop={dropOn}
      onAdd={() => setAdding(true)}
      globals={SETTINGS_GRID}
      onGlobal={openGlobal}
      previewUrl={previewUrl}
      onPreview={() => { if (saveState !== 'saved') save(); }}
      onVersions={openVersions}
      onTheme={() => openGlobal('theme')}
      onSpacing={() => startSpacing()}
      spacingOn={editing && spacing}
      announcementOn={config.announcement.enabled}
      widgetsCount={config.widgets.filter((w) => w.enabled !== false).length}
      dragFrom={dragFrom}
    />
  );

  return (
    <StudioData.Provider value={studioData}>
      <div className={st.studio}>
        <header className={cx(st.top, isSmall && editing && st.topEditing)} data-studio-ui="">
          {isSmall && editing ? (
            <button type="button" className={cx(st.btn, st.doneBtn)} onClick={() => { setEditing(false); setSheet(null); setSelected(null); }}><MdCheck size={18} aria-hidden="true" /> Done</button>
          ) : (
            <button type="button" className={st.iconBtn} onClick={closeStudio} aria-label="Close Website Studio" title="Back to the seller dashboard"><MdClose size={22} /></button>
          )}
          {!(isSmall && editing) && <strong className={st.title}>{isSmall ? (config.brand.name || 'Your website') : 'Website Studio'}</strong>}
          {!isSmall && (
            <div className={st.devices} role="radiogroup" aria-label="Preview device">
              {DEVICES.map(([d, l, I]) => <button key={d} type="button" role="radio" aria-checked={device === d} aria-label={l} className={device === d ? st.devOn : ''} onClick={() => setDevice(d)} title={l}><I size={18} aria-hidden="true" /></button>)}
            </div>
          )}
          {!isSmall && (
            <div className={st.modeSwitch} role="radiogroup" aria-label="Mode">
              <button type="button" role="radio" aria-checked={editing && !spacing} className={editing && !spacing ? st.devOn : ''} onClick={() => { setEditing(true); setSpacing(false); setSpActive(null); }}><MdEdit size={16} aria-hidden="true" /> Edit</button>
              <button type="button" role="radio" aria-checked={editing && spacing} className={cx(editing && spacing && st.devOn, editing && spacing && st.modeSpacing)} onClick={() => startSpacing()} title="Change the space around each section"><MdBorderOuter size={16} aria-hidden="true" /> Spacing</button>
              <button type="button" role="radio" aria-checked={!editing} className={!editing ? st.devOn : ''} onClick={() => setEditing(false)}><MdTouchApp size={16} aria-hidden="true" /> Try it</button>
            </div>
          )}
          <div className={st.topActions}>
            {(editing || !isSmall) && (
              <>
                <button type="button" className={st.iconBtn} onClick={undo} disabled={history.index <= 0} aria-label="Undo" title="Undo (Ctrl+Z)"><MdUndo /></button>
                <button type="button" className={st.iconBtn} onClick={redo} disabled={history.index >= history.list.length - 1} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><MdRedo /></button>
              </>
            )}
            {isSmall && editing && (
              <>
                <button type="button" className={cx(st.iconBtn, spacing && st.iconOn, spacing && st.modeSpacing)} onClick={() => { if (spacing) { setSpacing(false); setSpActive(null); } else startSpacing(); }} aria-label="Spacing mode" aria-pressed={spacing} title="Spacing"><MdBorderOuter /></button>
                <button type="button" className={cx(st.iconBtn, sheet === 'navigator' && st.iconOn)} onClick={() => setSheet(sheet === 'navigator' ? null : 'navigator')} aria-label="Sections" aria-pressed={sheet === 'navigator'}><MdLayers /></button>
                <button type="button" className={st.iconBtn} onClick={() => setAdding(true)} aria-label="Add section"><MdAdd /></button>
              </>
            )}
            <span className={cx(st.saveState, (saveState === 'error' || saveState === 'conflict') && st.saveBad, (saveState === 'dirty' || saveState === 'saving') && st.saveDirty)} aria-live="polite" title={saveLabel} data-save-state={saveState}>
              <i className={st.saveDot} aria-hidden="true" /><span className={st.saveText}>{saveLabel}</span>
            </span>
            {!isSmall && <button type="button" className={st.btn} onClick={() => save()} disabled={saveState === 'saving' || saveState === 'saved'}>Save</button>}
            {!isSmall && <button type="button" className={st.iconBtn} onClick={openVersions} aria-label="Published versions" title="Published versions"><MdHistory /></button>}
            {!isSmall && previewUrl && <a className={st.iconBtn} href={previewUrl} target="_blank" rel="noopener noreferrer" aria-label="Open preview of unpublished changes" title="Open preview" onClick={() => saveState !== 'saved' && save()}><MdOpenInNew /></a>}
            <button type="button" className={cx(st.btn, st.primary)} onClick={() => setConfirmPublish(true)}>Publish</button>
          </div>
        </header>
        {saveState === 'conflict' && (
          <div className={st.banner} role="alert" data-studio-ui="">
            This design was changed in another window.
            <button type="button" className={st.mini} onClick={() => { setSaveState('saved'); window.location.reload(); }}>Reload latest</button>
            <button type="button" className={st.mini} onClick={() => save({ force: true })}>Keep mine</button>
          </div>
        )}
        {legacyNote && (
          <div className={st.banner} role="status" data-studio-ui="">
            We moved your shop to the new website design. Your old design stays live until you publish.
            <button type="button" className={st.mini} onClick={() => setLegacyNote(false)}>OK</button>
          </div>
        )}
        <div className={st.body}>
          <aside className={cx(st.left, sheet === 'navigator' && st.sheetOpen, sheetFull && st.sheetFull)} aria-label="Sections" data-studio-ui="">
            <div className={st.sheetHead}>
              <span className={st.sheetGrab} aria-hidden="true" />
              <strong>Sections</strong>
              <button type="button" className={st.iconBtn} onClick={() => setSheet(null)} aria-label="Close"><MdClose /></button>
            </div>
            {navigator}
          </aside>

          <main
            className={cx(st.center, fitPhone && st.centerFit)}
            ref={frameRef}
            onClickCapture={onPreviewClick}
            onSubmitCapture={blockInEdit}
            onKeyDownCapture={(e) => { if (editing && e.key === 'Enter' && e.target instanceof Element && e.target.closest('a[href]') && !e.target.closest('[data-studio-ui]')) blockInEdit(e); }}
            aria-label="Preview of your website"
          >
            <div className={st.frameWrap} style={{ width: deviceWidth * scale }}>
              <div
                className={cx(st.frame, device !== 'desktop' && !fitPhone && st.frameDevice, fitPhone && st.frameFit)}
                style={{ width: deviceWidth, transform: `scale(${scale})`, height: `${100 / scale}%` }}
                data-device={device}
              >
                <div className={st.frameScroll} ref={scrollRef} data-preview="">
                  <SiteShell rc={rc}>
                    <Sections rc={rc} sections={sections} />
                  </SiteShell>
                  {sheetOpen && <div className={cx(st.sheetSpacer, sheetFull && st.sheetSpacerFull)} aria-hidden="true" />}
                </div>
                <div className={st.floatLayer} id={LAYER_ID} />
              </div>
            </div>
            {isSmall && !editing && (
              <button type="button" className={st.editFab} onClick={() => setEditing(true)} data-studio-ui="" aria-label="Edit your website"><MdEdit size={20} aria-hidden="true" /> Edit</button>
            )}
            {editing && isSmall && !sheet && (
              <div className={st.editHint} role="status" data-studio-ui="">
                {spacing
                  ? (selItem
                    ? <button type="button" onClick={() => setSheet('settings')}><MdBorderOuter aria-hidden="true" /> All spacing of {sectionLabel(selItem)}</button>
                    : <span><MdBorderOuter aria-hidden="true" /> Tap a green or orange band to change spacing</span>)
                  : selected
                    ? <button type="button" onClick={() => setSheet('settings')}><MdEdit aria-hidden="true" /> Edit {describeRef.current(selectedTarget).label || 'selection'}</button>
                    : <span><MdTouchApp aria-hidden="true" /> Tap anything on your website to edit it</span>}
              </div>
            )}
          </main>

          <aside className={cx(st.right, sheet === 'settings' && st.sheetOpen, sheetFull && st.sheetFull)} aria-label="Settings" data-studio-ui="">
            <div className={st.sheetHead}>
              <button type="button" className={st.backBtn} onClick={() => setSheet(null)} aria-label="Back to preview"><MdChevronLeft size={22} aria-hidden="true" /> Back</button>
              <strong className={st.sheetTitle}>{editorTitle}</strong>
              <button type="button" className={st.iconBtn} onClick={() => setSheetFull((v) => !v)} aria-label={sheetFull ? 'Smaller panel' : 'Full screen panel'}>{sheetFull ? <MdCloseFullscreen /> : <MdOpenInFull />}</button>
            </div>
            {selItem && !spacing && (
              <div className={st.sectionTools}>
                <button type="button" onClick={() => move(selIndex, -1)} disabled={selIndex === 0} aria-label="Move up"><MdArrowUpward aria-hidden="true" /> <span>Up</span></button>
                <button type="button" onClick={() => move(selIndex, 1)} disabled={selIndex === sections.length - 1} aria-label="Move down"><MdArrowDownward aria-hidden="true" /> <span>Down</span></button>
                <button type="button" onClick={() => duplicateAt(selIndex)} aria-label="Duplicate"><MdContentCopy aria-hidden="true" /> <span>Copy</span></button>
                <button type="button" onClick={() => toggleAt(selIndex)} aria-label={selItem.enabled === false ? 'Show' : 'Hide'}>{selItem.enabled === false ? <MdVisibility aria-hidden="true" /> : <MdVisibilityOff aria-hidden="true" />} <span>{selItem.enabled === false ? 'Show' : 'Hide'}</span></button>
                <button type="button" onClick={() => setConfirmDelete(`section:${selItem.id}`)} aria-label="Delete" className={st.danger}><MdDelete aria-hidden="true" /> <span>Delete</span></button>
              </div>
            )}
            <div className={st.panelInner} ref={panelRef}>
              <h2 className={st.editorTitle}>{editorTitle}</h2>
              {selItem?.settings?.sample && !spacing && <p className={st.warn}>This section still has sample text. Change it before publishing.</p>}
              {editor}
            </div>
          </aside>
        </div>

        <SectionLibrary open={adding} title="Add a section" presets={SECTION_PRESETS} onAdd={addPreset} onClose={() => setAdding(false)} />
        <ConfirmDialog
          open={Boolean(confirmDelete)}
          title="Delete this section?"
          confirmLabel="Delete"
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => { const i = indexOf(confirmDelete); if (i >= 0) deleteAt(i); setConfirmDelete(null); }}
          message={<p style={{ margin: 0 }}>You can bring it back with Undo. To keep it but not show it, use Hide instead.</p>}
        />
        <Modal
          open={confirmPublish}
          title="Publish your website"
          busy={publishing}
          onClose={() => setConfirmPublish(false)}
          footer={problems.length ? (
            <button type="button" className={st.btn} onClick={() => setConfirmPublish(false)}>Fix these first</button>
          ) : (
            <>
              <button type="button" className={st.btn} onClick={() => setConfirmPublish(false)} disabled={publishing}>Cancel</button>
              {samples.length > 0 && <button type="button" className={st.btn} onClick={hideSamples} disabled={publishing}>Hide sample sections</button>}
              <button type="button" className={cx(st.btn, st.primary)} onClick={publish} disabled={publishing} data-publish-now="">{publishing && <Spinner />} {samples.length ? 'Publish anyway' : 'Publish now'}</button>
            </>
          )}
        >
          {problems.length ? (
            <div><p style={{ marginTop: 0 }}>Before publishing:</p><ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
          ) : (
            <div className={st.stack}>
              <p style={{ margin: 0 }}>Your design goes live at <strong>{sub}.aajteq.com</strong>. The previous version is kept and can be restored from Versions.</p>
              {samples.length > 0 && (
                <p className={st.warn} style={{ margin: 0 }}>
                  {samples.length === 1 ? 'One section still shows' : `${samples.length} sections still show`} sample text you have not changed: {samples.map((x) => sectionLabel(x)).join(', ')}.
                  Edit {samples.length === 1 ? 'it' : 'them'}, hide {samples.length === 1 ? 'it' : 'them'}, or publish anyway.
                </p>
              )}
            </div>
          )}
        </Modal>
        <Modal open={Boolean(versions)} title="Published versions" onClose={() => setVersions(null)}>
          {versions && !versions.length && <p>Nothing published yet.</p>}
          {versions?.some((v) => v.live) && (
            <div className={st.versionRow} style={{ marginBottom: 10, background: '#f8fafc' }}>
              <span><strong>Discard draft changes</strong><br /><span className={st.hint}>Replace your draft with what is live now.</span></span>
              <button type="button" className={st.mini} onClick={discardDraft}>Discard changes</button>
            </div>
          )}
          <div className={st.stack}>
            {(versions || []).map((v) => (
              <div key={v.version} className={st.versionRow}>
                <span><strong>Version {v.version}</strong>{v.live ? ' · live' : ''}<br /><span className={st.hint}>{new Date(v.published_at).toLocaleString('en-IN')}</span></span>
                <span className={st.row}>
                  <button type="button" className={st.mini} onClick={() => restore(v.version, false)}>Load into draft</button>
                  {!v.live && <button type="button" className={st.mini} onClick={() => restore(v.version, true)}>Restore & publish</button>}
                </span>
              </div>
            ))}
          </div>
        </Modal>
      </div>
    </StudioData.Provider>
  );
}
