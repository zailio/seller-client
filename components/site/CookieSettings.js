'use client';

// Footer "Cookie settings": the same consent cookie as aajteq.com (aajeq_consent, shared on .aajteq.com).
import { useEffect, useState } from 'react';
import { getConsent, setConsent } from '../../lib/consent';
import s from './site.module.css';

export default function CookieSettings({ disabled = false }) {
  const [open, setOpen] = useState(false);
  const [ads, setAds] = useState(true);
  useEffect(() => { setAds(getConsent().advertising); }, [open]);
  const save = () => {
    if (!disabled) {
      setConsent({ advertising: ads });
      if (ads) window.__aajteqLoadPixel?.();
    }
    setOpen(false);
  };
  return (
    <div>
      <button type="button" className={s.linkish} onClick={() => setOpen((v) => !v)} aria-expanded={open}>Cookie settings</button>
      {open && (
        <div className={s.notice} style={{ display: 'grid', gap: 8, marginTop: 8, color: 'var(--st-text)' }}>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" checked={ads} onChange={(e) => setAds(e.target.checked)} disabled={disabled} />
            Advertising cookies (measure ads with Meta)
          </label>
          <div><button type="button" className={`${s.btn} ${s.btnSm}`} onClick={save}>Save</button></div>
        </div>
      )}
    </div>
  );
}
