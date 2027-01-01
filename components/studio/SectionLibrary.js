'use client';

import { useState } from 'react';
import { MdClose } from 'react-icons/md';
import st from './studio.module.css';

const GROUPS = ['All', 'Banners', 'Products', 'Content', 'Trust', 'Custom'];

/** Tiny schematic of a section, so the library shows what each one looks like. */
function Thumb({ shape }) {
  const box = (n, cls) => Array.from({ length: n }, (_, i) => <i key={i} className={cls} />);
  switch (shape) {
    case 'banner': return <div className={`${st.th} ${st.thBanner}`}><b /><span /><em /></div>;
    case 'image': return <div className={`${st.th} ${st.thImage}`} />;
    case 'slides': return <div className={`${st.th} ${st.thBanner}`}><b /><span /><u>{box(3, '')}</u></div>;
    case 'promo': return <div className={`${st.th} ${st.thPromo}`}><b /><em /></div>;
    case 'countdown': return <div className={`${st.th} ${st.thRow}`}>{box(4, st.thSq)}</div>;
    case 'circles': return <div className={`${st.th} ${st.thRow}`}>{box(4, st.thCircle)}</div>;
    case 'grid': return <div className={`${st.th} ${st.thGrid}`}>{box(4, st.thCard)}</div>;
    case 'row': return <div className={`${st.th} ${st.thRow}`}>{box(3, st.thCard)}<i className={st.thCardCut} /></div>;
    case 'cards': return <div className={`${st.th} ${st.thGrid3}`}>{box(3, st.thTile)}</div>;
    case 'split': return <div className={`${st.th} ${st.thSplit}`}><i /><div><b /><span /><span /></div></div>;
    case 'text': return <div className={`${st.th} ${st.thText}`}><b /><span /><span /><span /></div>;
    case 'gallery': return <div className={`${st.th} ${st.thGrid3}`}>{box(6, st.thSq)}</div>;
    case 'video': return <div className={`${st.th} ${st.thVideo}`}><i /></div>;
    case 'icons': return <div className={`${st.th} ${st.thRow}`}>{box(3, st.thIcon)}</div>;
    case 'list': return <div className={`${st.th} ${st.thText}`}>{box(4, st.thLine)}</div>;
    default: return <div className={`${st.th} ${st.thText}`}><b /><span /><em /></div>;
  }
}

/** "Add section" library: grouped, with previews; full-screen sheet on phones, dialog on desktop. */
export default function SectionLibrary({ open, presets, onAdd, onClose, title = 'Add a section' }) {
  const [group, setGroup] = useState('All');
  if (!open) return null;
  const list = presets.filter((p) => group === 'All' || p.group === group);
  const groups = GROUPS.filter((g) => g === 'All' || presets.some((p) => p.group === g));
  return (
    <div className={st.libOverlay} role="dialog" aria-modal="true" aria-label={title} data-studio-ui="" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className={st.libPanel}>
        <div className={st.libHead}>
          <strong>{title}</strong>
          <button type="button" className={st.iconBtn} onClick={onClose} aria-label="Close" autoFocus><MdClose /></button>
        </div>
        {groups.length > 2 && (
          <div className={st.libTabs} role="tablist">
            {groups.map((g) => <button key={g} type="button" role="tab" aria-selected={group === g} className={group === g ? st.libTabOn : ''} onClick={() => setGroup(g)}>{g}</button>)}
          </div>
        )}
        <div className={st.library}>
          {list.map((p) => (
            <button key={p.id} type="button" className={st.libItem} onClick={() => onAdd(p.id)} data-preset={p.id}>
              {p.shape && <Thumb shape={p.shape} />}
              <strong>{p.label}</strong>
              {p.description && <span>{p.description}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
