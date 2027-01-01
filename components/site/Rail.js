'use client';

// Horizontal rail: swipe on touch, arrow buttons on pointer devices. Scrolling stays inside the rail.
import { useRef } from 'react';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import s from './site.module.css';

export default function Rail({ className, style, children, label = 'Items', arrows = true, ...rest }) {
  const ref = useRef(null);
  const by = (d) => { const el = ref.current; if (el) el.scrollBy({ left: d * Math.max(160, el.clientWidth * 0.85), behavior: 'smooth' }); };
  return (
    <div className={s.railWrap}>
      <div ref={ref} className={className} style={style} role="region" aria-label={label} tabIndex={0} {...rest}>{children}</div>
      {arrows && (
        <>
          <button type="button" className={`${s.railBtn} ${s.railPrev}`} onClick={() => by(-1)} aria-label="Scroll left"><FiChevronLeft size={20} /></button>
          <button type="button" className={`${s.railBtn} ${s.railNext}`} onClick={() => by(1)} aria-label="Scroll right"><FiChevronRight size={20} /></button>
        </>
      )}
    </div>
  );
}
