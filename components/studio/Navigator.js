'use client';

import {
  MdArrowUpward, MdArrowDownward, MdVisibility, MdVisibilityOff, MdEdit, MdDragIndicator, MdAdd, MdPalette, MdHistory,
  MdOpenInNew, MdBorderOuter,
} from 'react-icons/md';
import st from './studio.module.css';

/**
 * Section navigator: header, announcement bar, the sections in page order, footer and floating buttons.
 * Tapping a name scrolls the preview to it and selects it; the pencil opens its settings. Reordering uses
 * up / down buttons (reliable on touch); mouse users can also drag rows.
 */
export default function Navigator({
  items, labelOf, selectedTarget, onSelect, onEdit, onToggle, onMove, onDrop, onAdd, globals, onGlobal, previewUrl, onPreview,
  onVersions, onTheme, onSpacing, spacingOn = false, announcementOn, widgetsCount, dragFrom,
}) {
  const row = (target, label, { hidden = false, i = null, movable = false, sub = null } = {}) => (
    <li
      key={target}
      className={`${st.navRow} ${selectedTarget === target ? st.navOn : ''} ${hidden ? st.navOff : ''}`}
      draggable={movable}
      onDragStart={movable ? (e) => { dragFrom.current = i; e.dataTransfer.effectAllowed = 'move'; } : undefined}
      onDragOver={movable ? (e) => e.preventDefault() : undefined}
      onDrop={movable ? (e) => { e.preventDefault(); onDrop(i); } : undefined}
      data-nav={target}
    >
      {movable ? <MdDragIndicator className={st.grip} aria-hidden="true" /> : <span className={st.gripSpace} aria-hidden="true" />}
      <button type="button" className={st.navName} onClick={() => onSelect(target)} aria-current={selectedTarget === target ? 'true' : undefined}>
        <span>{label}</span>
        {sub && <small>{sub}</small>}
      </button>
      {movable && (
        <>
          <button type="button" className={st.navBtn} aria-label={hidden ? `Show ${label}` : `Hide ${label}`} title={hidden ? 'Show' : 'Hide'} onClick={() => onToggle(i)}>{hidden ? <MdVisibilityOff /> : <MdVisibility />}</button>
          <button type="button" className={st.navBtn} aria-label={`Move ${label} up`} onClick={() => onMove(i, -1)} disabled={i === 0}><MdArrowUpward /></button>
          <button type="button" className={st.navBtn} aria-label={`Move ${label} down`} onClick={() => onMove(i, 1)} disabled={i === items.length - 1}><MdArrowDownward /></button>
        </>
      )}
      <button type="button" className={`${st.navBtn} ${st.navEdit}`} aria-label={`Edit ${label}`} title="Edit" onClick={() => onEdit(target)}><MdEdit /></button>
    </li>
  );

  return (
    <div className={st.panelInner}>
      <div className={st.quickRow}>
        <button type="button" className={st.quickChip} onClick={onTheme}><MdPalette aria-hidden="true" /> Theme</button>
        <button type="button" className={`${st.quickChip} ${spacingOn ? st.quickChipOn : ''}`} onClick={onSpacing} aria-pressed={spacingOn}><MdBorderOuter aria-hidden="true" /> Spacing</button>
        <button type="button" className={st.quickChip} onClick={onVersions}><MdHistory aria-hidden="true" /> Versions</button>
        {previewUrl && <a className={st.quickChip} href={previewUrl} target="_blank" rel="noopener noreferrer" onClick={onPreview}><MdOpenInNew aria-hidden="true" /> Open preview</a>}
      </div>

      <ul className={st.navList} aria-label="Home page structure">
        {row('global:header', 'Header', { sub: 'Logo, menu, search' })}
        {row('global:announcement', 'Announcement bar', { hidden: !announcementOn, sub: announcementOn ? null : 'Off' })}
        <li className={st.navGroup}>Sections</li>
        {items.map((it, i) => row(`section:${it.id}`, labelOf(it), { hidden: it.enabled === false, i, movable: true, sub: it.settings?.sample ? 'Sample text' : it.enabled === false ? 'Hidden' : null }))}
        {!items.length && <li className={st.hint} style={{ padding: '6px 10px' }}>No sections yet.</li>}
        <li><button type="button" className={st.addBtn} onClick={onAdd}><MdAdd aria-hidden="true" /> Add section</button></li>
        {row('global:footer', 'Footer', { sub: 'Columns, links, copyright' })}
        {row('global:widgets', 'Floating buttons', { sub: widgetsCount ? `${widgetsCount} on` : 'None' })}
      </ul>

      <p className={st.treeLabel}>Store settings</p>
      <div className={st.settingsGrid}>
        {globals.map(([k, l]) => <button key={k} type="button" className={st.treeItem} onClick={() => onGlobal(k)}>{l}</button>)}
      </div>
    </div>
  );
}
