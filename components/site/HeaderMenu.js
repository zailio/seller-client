'use client';

// Phone menu: the button and the drawer. Links come from the server as children. The drawer is portalled to
// the overlay layer (the Studio preview frame) or the page body, outside the site's container so it covers the screen.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FiMenu, FiX } from 'react-icons/fi';
import s from './site.module.css';

export default function HeaderMenu({ children, layerId, fieldProps = {}, themeStyle }) {
  const [open, setOpen] = useState(false);
  const [layer, setLayer] = useState(null);
  useEffect(() => { setLayer((layerId && document.getElementById(layerId)) || document.body); }, [layerId]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <>
      <button type="button" className={`${s.iconBtn} ${s.menuBtn}`} aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)} {...fieldProps}><FiMenu size={22} /></button>
      {open && layer && createPortal(
        <div className={s.drawer} style={themeStyle} role="dialog" aria-modal="true" aria-label="Menu" onClick={() => setOpen(false)}>
          <nav className={s.drawerPanel} onClick={(e) => { e.stopPropagation(); if (e.target.closest('a')) setOpen(false); }} aria-label="Menu links">
            <button type="button" className={`${s.iconBtn} ${s.drawerClose}`} aria-label="Close menu" onClick={() => setOpen(false)}><FiX size={22} /></button>
            {children}
          </nav>
        </div>,
        layer,
      )}
    </>
  );
}
