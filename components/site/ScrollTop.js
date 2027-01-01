'use client';

// "Back to top" floating button: appears after scrolling down (always shown in the Studio preview).
import { useEffect, useState } from 'react';
import { FiArrowUp } from 'react-icons/fi';

export default function ScrollTop({ className, style, size = 44, always = false, editProps = {} }) {
  const [show, setShow] = useState(always);
  useEffect(() => {
    if (always) { setShow(true); return undefined; }
    const on = () => setShow(window.scrollY > 600);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [always]);
  if (!show) return null;
  const top = () => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  };
  return <button type="button" className={className} style={style} aria-label="Back to top" onClick={top} {...editProps}><FiArrowUp size={size * 0.45} /></button>;
}
