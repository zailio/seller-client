'use client';

// Counts one store visit per page view from the browser (POST /storefront/visit), so cached page renders never
// count visits. Skipped for previews and bots that do not run JavaScript.
import { useEffect } from 'react';
import { API_ORIGIN } from '@/lib/config';

let sent = false;

export default function VisitBeacon({ sub }) {
  useEffect(() => {
    if (sent || !sub) return;
    sent = true;
    try {
      fetch(`${API_ORIGIN}/storefront/visit?id=${encodeURIComponent(sub)}`, { method: 'POST', keepalive: true, mode: 'no-cors', credentials: 'omit' }).catch(() => {});
    } catch { /* ignore */ }
  }, [sub]);
  return null;
}
