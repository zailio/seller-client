// Studio → Spacing mode: every section shows its spacing as coloured bands drawn at their real size.
//   green  = padding (inside the section; empty = theme default, shown as "Auto")
//   orange = margin  (outside the section = the gap to the next section / the page edges)
// Tapping a band makes it active and shows [−] value [+] [remove] [theme default] on it. The buttons only carry
// data attributes (data-edit-action + data-edit-for + data-sp-side); the Studio's capture handler does the work.
import { MdAdd, MdRemove, MdBlock, MdRestartAlt } from 'react-icons/md';
import { PAD_KEYS, MARGIN_KEYS } from '../../lib/schema';
import s from './site.module.css';

export const SIDE_LABEL = {
  pad_top: 'Padding top', pad_right: 'Padding right', pad_bottom: 'Padding bottom', pad_left: 'Padding left',
  margin_top: 'Space above', margin_right: 'Space right', margin_bottom: 'Space below', margin_left: 'Space left',
};

const explicit = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

function Tool({ target, side, value, isPad }) {
  const btn = (action, label, Icon) => (
    <button type="button" data-edit-action={action} data-edit-for={target} data-sp-side={side} aria-label={`${label} (${SIDE_LABEL[side]})`} title={label}>
      <Icon size={16} aria-hidden="true" />
    </button>
  );
  return (
    <div className={s.spTool} data-sp-tool="">
      {btn('sp-dec', 'Less space', MdRemove)}
      <span className={s.spToolValue}>{value === null ? 'Auto' : `${value}px`}</span>
      {btn('sp-inc', 'More space', MdAdd)}
      {btn('sp-zero', 'Remove space', MdBlock)}
      {isPad && btn('sp-reset', 'Theme default', MdRestartAlt)}
    </div>
  );
}

function Band({ target, side, value, active, isPad }) {
  const on = active?.target === target && active?.side === side;
  return (
    <div
      // a margin of 0 has no area of its own: it is a small tab on the edge, so the padding band under it stays clickable
      className={`${s.spBand} ${isPad ? s.spPad : s.spMargin} ${s[`sp_${side}`]} ${!isPad && !value ? s.spZero : ''} ${on ? s.spOn : ''}`}
      data-edit-action="sp-pick" data-edit-for={target} data-sp-side={side} data-sp-band=""
      role="button" tabIndex={-1} aria-label={`${SIDE_LABEL[side]}: ${value === null ? 'theme default' : `${value}px`}`}
    >
      <span className={s.spLabel}>{value === null ? 'Auto' : value}</span>
      {on && <Tool target={target} side={side} value={value} isPad={isPad} />}
    </div>
  );
}

export function PaddingBands({ target, appearance = {}, active }) {
  return PAD_KEYS.map((side) => <Band key={side} target={target} side={side} value={explicit(appearance[side])} active={active} isPad />);
}

export function MarginBands({ target, margins, active }) {
  const v = { margin_top: margins.top, margin_right: margins.right, margin_bottom: margins.bottom, margin_left: margins.left };
  return MARGIN_KEYS.map((side) => <Band key={side} target={target} side={side} value={v[side]} active={active} isPad={false} />);
}
