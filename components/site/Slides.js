'use client';

// Slideshow controller for the hero. The slides are rendered on the server (children); this only decides which one
// is visible, plus autoplay, swipe, arrows and dots. `focus` (Studio) keeps the slide being edited on screen.
import { Children, useEffect, useRef, useState } from 'react';
import s from './site.module.css';

export default function Slides({ children, autoplay = true, interval = 6, arrows = true, dots = true, paused = false, focus = -1 }) {
  const slides = Children.toArray(children);
  const n = slides.length;
  const [index, setIndex] = useState(0);
  const touch = useRef(null);
  useEffect(() => { if (focus >= 0 && focus < n) setIndex(focus); }, [focus, n]);
  useEffect(() => {
    if (!autoplay || n < 2 || paused) return undefined;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setInterval(() => setIndex((i) => (i + 1) % n), Math.min(15, Math.max(3, Number(interval) || 6)) * 1000);
    return () => clearInterval(t);
  }, [autoplay, interval, n, paused]);
  const i = Math.min(index, n - 1);
  const go = (d) => setIndex((x) => (x + d + n) % n);
  return (
    <div
      className={s.slides}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touch.current === null || n < 2) return;
        const dx = e.changedTouches[0].clientX - touch.current;
        touch.current = null;
        if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
      }}
    >
      {slides.map((sl, k) => <div key={k} className={s.slideItem} hidden={k !== i} aria-hidden={k !== i}>{sl}</div>)}
      {n > 1 && arrows && (
        <>
          <button type="button" className={`${s.heroArrow} ${s.heroArrowPrev}`} aria-label="Previous slide" onClick={() => go(-1)}>‹</button>
          <button type="button" className={`${s.heroArrow} ${s.heroArrowNext}`} aria-label="Next slide" onClick={() => go(1)}>›</button>
        </>
      )}
      {n > 1 && dots && (
        <div className={s.heroDots}>
          {slides.map((_, k) => <button key={k} type="button" className={`${s.heroDot} ${k === i ? s.heroDotOn : ''}`} aria-label={`Show slide ${k + 1}`} aria-current={k === i} onClick={() => setIndex(k)} />)}
        </div>
      )}
    </div>
  );
}
