// Cookie consent, stored in a first-party cookie so the server and every subdomain page agree.
//
// Categories:
//   necessary   – always on (login cookie AUTH-T, theme, cart). Not configurable.
//   advertising – Meta Pixel (_fbp / _fbc cookies, PageView and shopping events). On by default;
//                 the visitor can turn it off from the footer's "Cookie settings" link.
//
// Value: aajeq_consent = "v1.ads-1.<timestamp>" (granted) or "v1.ads-0.<timestamp>" (rejected).
// No cookie = no choice made -> advertising is on. The banner never opens by itself.

export const CONSENT_COOKIE = 'aajeq_consent';
export const CONSENT_EVENT = 'aajteq:consent';
export const OPEN_SETTINGS_EVENT = 'aajteq:consent-settings';
const MAX_AGE = 60 * 60 * 24 * 180; // 180 days

function readCookie(name) {
    if (typeof document === 'undefined') return null;
    const row = document.cookie.split('; ').find((r) => r.startsWith(`${name}=`));
    return row ? decodeURIComponent(row.slice(name.length + 1)) : null;
}

/** @returns {{ decided: boolean, advertising: boolean }} */
export function getConsent() {
    const raw = readCookie(CONSENT_COOKIE);
    const m = raw && /^v1\.ads-([01])\./.exec(raw);
    if (!m) return { decided: false, advertising: true };
    return { decided: true, advertising: m[1] === '1' };
}

export const hasAdConsent = () => getConsent().advertising === true;

/** Saves the choice, then notifies listeners (Pixel loader, banner) in this tab. */
export function setConsent({ advertising }) {
    if (typeof document === 'undefined') return;
    const value = `v1.ads-${advertising ? 1 : 0}.${Date.now()}`;
    const host = window.location.hostname;
    // share the choice across aajteq.com subdomains in production
    const domain = host === 'aajteq.com' || host.endsWith('.aajteq.com') ? '; domain=.aajteq.com' : '';
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${CONSENT_COOKIE}=${encodeURIComponent(value)}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax${domain}${secure}`;
    window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: { advertising: !!advertising } }));
}

/** Footer "Cookie settings" link opens the banner again. */
export function openConsentSettings() {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}

export function onConsentChange(fn) {
    if (typeof window === 'undefined') return () => { };
    const handler = (e) => fn(e.detail);
    window.addEventListener(CONSENT_EVENT, handler);
    return () => window.removeEventListener(CONSENT_EVENT, handler);
}
