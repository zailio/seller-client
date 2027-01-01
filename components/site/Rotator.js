'use client';

// Announcement bar messages: one at a time, rotating every 4.5 s (paused in the Studio's edit mode).
import { Children, useEffect, useState } from 'react';

export default function Rotator({ children, paused = false, focus = -1 }) {
  const items = Children.toArray(children);
  const [i, setI] = useState(0);
  useEffect(() => { if (focus >= 0) setI(focus); }, [focus]);
  useEffect(() => {
    if (items.length < 2 || paused) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 4500);
    return () => clearInterval(t);
  }, [items.length, paused]);
  return items[i % items.length] || null;
}
