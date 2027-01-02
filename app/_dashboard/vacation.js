'use client';

// Vacation mode: one value for the whole dashboard, so the top banner and the switch on
// Profile → Vacation mode always agree. Seeded from /seller/login (data.seller.vacation_mode),
// confirmed by /seller/get-profile (data.vacation_mode), saved with POST /seller/vacation-mode.
import { useCallback, useRef, useState } from 'react';
import config from '../../utils/config';

const asBool = (v) => (typeof v === 'boolean' ? v : null);

export function useVacationMode({ auth, session, initial }) {
  const [on, setOn] = useState(asBool(initial) ?? false);
  const [loaded, setLoaded] = useState(false); // true once get-profile has reported the value
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const onRef = useRef(on);
  onRef.current = on;

  // Called with get-profile's data.vacation_mode (and with login's after a fresh sign-in).
  const receive = useCallback((value) => {
    const v = asBool(value);
    if (v === null) return;
    setOn(v);
    setLoaded(true);
  }, []);

  // Saves `next`. Shows it straight away and goes back to the old value if the save fails.
  // Resolves to true when the server accepted it.
  const save = useCallback(async (next) => {
    if (savingRef.current) return false;
    savingRef.current = true;
    setSaving(true);
    const previous = onRef.current;
    setOn(Boolean(next));
    try {
      const res = await fetch(`${config.SERVER_URL}/seller/vacation-mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: JSON.stringify({ session_id: session, vacation_mode: Boolean(next) }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.data?.status !== true) throw new Error(json?.data?.message || 'failed');
      setOn(asBool(json.data.vacation_mode) ?? Boolean(next));
      setLoaded(true);
      return true;
    } catch (_) {
      setOn(previous);
      return false;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [auth, session]);

  return { on, loaded, saving, receive, save };
}
