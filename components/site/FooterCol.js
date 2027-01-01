'use client';

// A footer column; in the "accordion" phone layout a titled column collapses behind its heading.
import { useState } from 'react';
import s from './site.module.css';

export default function FooterCol({ title, accordion, className, children, ...rest }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`${s.footerCol} ${accordion && title ? s.footerAcc : ''} ${className || ''}`} data-open={open ? 'true' : 'false'} {...rest}>
      {title && (accordion
        ? <button type="button" className={s.footerAccBtn} aria-expanded={open} onClick={() => setOpen((v) => !v)}><h3>{title}</h3><span aria-hidden="true">{open ? '–' : '+'}</span></button>
        : <h3>{title}</h3>)}
      <div className={s.footerColBody}>{children}</div>
    </div>
  );
}
