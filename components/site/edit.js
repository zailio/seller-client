// Visual editing layer shared by every part of the website. Plain functions + markup (no hooks, no handlers), so
// the same components render as Server Components on the public site and inside the Studio preview.
//
// Edit mode never adds click handlers to components. Editable parts carry data attributes:
//   data-edit="section:<id>" | "global:header" | "global:footer" | "global:announcement" | "global:widgets"
//   data-edit-field="<settings field>"   (a child: which control to open, e.g. "heading", "slides.image")
//   data-edit-item="<list item id>"      (which slide / nav link / footer column)
// The Studio listens with ONE capture-phase click handler on the preview. Outside edit mode nothing is added,
// so the public HTML carries none of this.
import { MdArrowUpward, MdArrowDownward, MdContentCopy, MdVisibilityOff, MdVisibility, MdDelete, MdTune } from 'react-icons/md';
import s from './site.module.css';

export const editing = (rc) => Boolean(rc?.edit?.editing);

/** Attributes for an editable target (empty outside edit mode). */
export function targetAttrs(rc, target) {
  if (!editing(rc) || !target) return {};
  return { 'data-edit': target, ...(rc.edit.selected === target ? { 'data-edit-selected': '' } : {}) };
}

/** (field, item?) -> attributes for a child that opens one specific control. */
export const fieldAttrs = (rc) => (field, item) => (editing(rc) ? { 'data-edit-field': field, ...(item ? { 'data-edit-item': item } : {}) } : {});

/** Label + quick actions on the selected part. Buttons only carry data-edit-action; the Studio performs them. */
export function SelectionChip({ rc, target }) {
  const edit = rc?.edit;
  // Spacing mode shows the − / + toolbar on the bands instead (the chip would sit on top of it)
  if (!edit?.editing || edit.spacing || edit.selected !== target) return null;
  const info = edit.describe?.(target) || {};
  const act = (action, label, Icon, disabled = false) => (
    <button type="button" data-edit-action={action} data-edit-for={target} aria-label={label} title={label} disabled={disabled}>
      <Icon size={16} aria-hidden="true" />
    </button>
  );
  return (
    <div className={s.editChip} data-edit-chip="">
      <button type="button" className={s.editChipName} data-edit-action="open" data-edit-for={target}>
        <MdTune size={15} aria-hidden="true" /> {info.label || 'Edit'}
      </button>
      {info.movable && (
        <>
          {act('up', 'Move up', MdArrowUpward, info.first)}
          {act('down', 'Move down', MdArrowDownward, info.last)}
          {act('duplicate', 'Duplicate', MdContentCopy)}
          {act('toggle', info.hidden ? 'Show section' : 'Hide section', info.hidden ? MdVisibility : MdVisibilityOff)}
          {act('delete', 'Delete', MdDelete)}
        </>
      )}
    </div>
  );
}
