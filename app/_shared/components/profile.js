'use client';

// Seller profile: account details, the public store info (description, business details,
// location, hours — shown on aajteq.com/store-info/<id>), privacy and sessions.
// Notifications live in the top-bar bell, so there is no notifications tab here.
import { useEffect, useMemo, useState } from 'react';
import {
  FiUser, FiShoppingBag, FiLock, FiShield, FiExternalLink, FiCopy, FiCamera,
  FiCheckCircle, FiXCircle, FiMapPin, FiClock, FiBriefcase, FiFileText,
} from 'react-icons/fi';
import ui from '../ui/ui.module.css';
import styles from './css/profile.module.css';
import { cx, Spinner } from '../ui/parts';
import { bizPost } from '../../../utils/bizApi';
import config from '../../../utils/config';

const TABS = [
  { key: 'profile', label: 'Profile', icon: FiUser },
  { key: 'store', label: 'Store info', icon: FiShoppingBag },
  { key: 'privacy', label: 'Privacy', icon: FiLock },
  { key: 'security', label: 'Security', icon: FiShield },
];

const DAYS = [
  ['monday', 'Monday'], ['tuesday', 'Tuesday'], ['wednesday', 'Wednesday'], ['thursday', 'Thursday'],
  ['friday', 'Friday'], ['saturday', 'Saturday'], ['sunday', 'Sunday'],
];

const BUSINESS_TYPES = [
  ['', 'Select'],
  ['retailer', 'Retailer'],
  ['wholesaler', 'Wholesaler'],
  ['manufacturer', 'Manufacturer'],
  ['reseller', 'Reseller'],
  ['handmade', 'Handmade / home business'],
  ['service', 'Service provider'],
  ['other', 'Other'],
];

const DESC_MAX = 1000;

const defaultHours = () => Object.fromEntries(DAYS.map(([d]) => [d, { open: '09:00', close: '18:00', closed: d === 'sunday' }]));

const emptyStoreInfo = () => ({
  description: '',
  business_type: '',
  business_category: '',
  established_year: '',
  gstin: '',
  online_only: false,
  location: { address: '', district: '', state: '', pincode: '', url: '' },
  active_time: defaultHours(),
  public_phone: '',
  public_email: '',
  show_contact: false,
});

// Whatever shape the server (or the old login `store`) sends → the form's shape.
const toStoreForm = (raw) => {
  const base = emptyStoreInfo();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    description: raw.description ?? raw.desc ?? raw.bio ?? '',
    location: { ...base.location, ...(raw.location || {}) },
    active_time: { ...base.active_time, ...(raw.active_time || {}) },
    established_year: raw.established_year ? String(raw.established_year) : '',
  };
};

const subdomainUrl = (sub) => {
  if (!sub || sub === 'N/A') return '';
  const parts = window.location.hostname.split('.');
  const base = parts.length > 2 ? parts.slice(-2).join('.') : config.domain;
  return `https://${sub}.${base}`;
};

const DOMAIN_STATE = {
  102: { tone: 'muted', text: 'Checking…' },
  200: { tone: 'ok', text: 'Available' },
  404: { tone: 'bad', text: 'Not available' },
  403: { tone: 'bad', text: 'Can be changed once every 3 days' },
};

export default function SellerProfile({
  auth, session, addNotification, genAlert, formData, setFormData, onLogout, store, setStore,
  subTab, onSubTabChange, // tab from the URL (/profile/security)
}) {
  const creds = useMemo(() => ({ auth, session }), [auth, session]);
  const urlTab = TABS.some((t) => t.key === subTab) ? subTab : 'profile';
  const [tab, setTabState] = useState(urlTab);
  useEffect(() => { setTabState(urlTab); }, [urlTab]);
  const setTab = (key) => { setTabState(key); onSubTabChange?.(key); };
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dom, setDom] = useState(0);
  const [domain, setDomain] = useState('');
  const [savedDomain, setSavedDomain] = useState('');
  const [visibility, setVisibility] = useState('publicAccount');
  const [revokingAll, setRevokingAll] = useState(false);

  // store info
  const [info, setInfo] = useState(() => toStoreForm(store));
  const [infoLoaded, setInfoLoaded] = useState(false);
  const [infoSaving, setInfoSaving] = useState(false);
  const [infoDirty, setInfoDirty] = useState(false);
  const [sellerId, setSellerId] = useState(null);

  // Account details
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch(`${config.SERVER_URL}/seller/get-profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
          body: JSON.stringify({ session_id: session }),
        });
        const result = await res.json();
        if (!alive || !result?.data?.status) return;
        const sub = result.data.sub_dom === 'N/A' ? '' : result.data.sub_dom || '';
        setDomain(sub);
        setSavedDomain(sub);
        setFormData(result.data.data);
        setVisibility(result.data.account_isibility || 'publicAccount');
        if (result.data.seller_id) setSellerId(result.data.seller_id);
      } catch (e) {
        console.log(e);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Store info (loaded the first time the tab opens)
  useEffect(() => {
    if (tab !== 'store' || infoLoaded) return;
    let alive = true;
    bizPost('store-info/get', creds)
      .then((d) => {
        if (!alive) return;
        setInfo(toStoreForm(d.store_info));
        if (d.seller_id) setSellerId(d.seller_id);
      })
      .catch(() => { /* older server: keep what login sent */ })
      .finally(() => alive && setInfoLoaded(true));
    return () => { alive = false; };
  }, [tab, infoLoaded, creds]);

  // Sub-domain availability (debounced)
  useEffect(() => {
    if (loading || !domain || domain === savedDomain) {
      setDom(0);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setDom(102);
      try {
        const response = await fetch(`${config.SERVER_URL}/seller/check-domain`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
          body: JSON.stringify({ session_id: session, dom: domain.trim() }),
        });
        const resp = await response.json();
        setDom(resp.data.statusCode);
        if (resp.data.status) setFormData((prev) => ({ ...prev, sub_dom: domain.trim() }));
      } catch (e) {
        setDom(0);
      }
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain, loading]);

  const onField = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const response = await fetch(`${config.SERVER_URL}/seller/update-profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: JSON.stringify({ session_id: session, data: formData }),
      });
      const resp = await response.json().catch(() => null);
      if (!response.ok || resp?.data?.status === false) throw new Error(resp?.data?.message || 'Could not save');
      if (formData.sub_dom && dom === 200) setSavedDomain(formData.sub_dom);
      addNotification({ h2: 'Saved', desc: 'Your profile was updated.' });
    } catch (err) {
      addNotification({ h2: 'Not saved', desc: err.message || 'Please try again.', tag: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const onImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      addNotification({ h2: 'Images only', desc: 'Choose a JPEG, PNG or WebP image.' });
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      addNotification({ h2: 'Image too large', desc: 'The image must be smaller than 3 MB.' });
      return;
    }
    setUploading(true);
    try {
      const data = new FormData();
      data.append('file', file);
      const response = await fetch(`${config.SERVER_URL}/api/get_url`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${auth}` },
        body: data,
      });
      const resp = await response.json();
      if (!resp.url || resp.placeholder === true) throw new Error('unreachable');
      setFormData((prev) => ({ ...prev, icon: resp.url }));
      addNotification({ h2: 'Photo ready', desc: 'Click "Save changes" to keep the new photo.' });
    } catch (e) {
      addNotification({ h2: 'Upload failed', desc: 'The image server is unreachable. Please try again.', tag: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const pageUrl = subdomainUrl(savedDomain);
  const storeInfoUrl = sellerId ? `${config.client_url}/store-info/${sellerId}` : '';

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      addNotification({ h2: 'Copied', desc: text });
    } catch (_) {
      addNotification({ h2: 'Not copied', desc: 'Copy the link manually.' });
    }
  };

  /* ───────── store info ───────── */

  const setInfoField = (key, value) => {
    setInfo((prev) => ({ ...prev, [key]: value }));
    setInfoDirty(true);
  };
  const setLocation = (key, value) => {
    setInfo((prev) => ({ ...prev, location: { ...prev.location, [key]: value } }));
    setInfoDirty(true);
  };
  const setDay = (day, key, value) => {
    setInfo((prev) => ({ ...prev, active_time: { ...prev.active_time, [day]: { ...prev.active_time[day], [key]: value } } }));
    setInfoDirty(true);
  };
  const copyMondayToAll = () => {
    setInfo((prev) => ({
      ...prev,
      active_time: Object.fromEntries(DAYS.map(([d]) => [d, d === 'sunday' ? prev.active_time.sunday : { ...prev.active_time.monday }])),
    }));
    setInfoDirty(true);
  };

  const validateInfo = () => {
    if (info.description.length > DESC_MAX) return `The description can have up to ${DESC_MAX} characters.`;
    if (info.location.url && !/^https?:\/\/\S+\.\S+/.test(info.location.url)) return 'The map link must start with https://';
    if (info.location.pincode && !/^\d{6}$/.test(info.location.pincode)) return 'The pincode must have 6 digits.';
    if (info.gstin && !/^[0-9A-Z]{15}$/.test(info.gstin.toUpperCase())) return 'A GSTIN has 15 letters and numbers.';
    if (info.established_year && !/^(19|20)\d{2}$/.test(info.established_year)) return 'Enter the year as four digits, e.g. 2019.';
    if (info.public_email && !/^\S+@\S+\.\S+$/.test(info.public_email)) return 'Enter a valid email address.';
    for (const [d, label] of DAYS) {
      const h = info.active_time[d];
      if (!h.closed && (!h.open || !h.close)) return `Set opening and closing time for ${label}, or mark it closed.`;
    }
    return '';
  };

  const saveInfo = async (e) => {
    e.preventDefault();
    const problem = validateInfo();
    if (problem) {
      addNotification({ h2: 'Check store info', desc: problem, tag: 'error' });
      return;
    }
    const data = {
      ...info,
      gstin: info.gstin.toUpperCase(),
      established_year: info.established_year ? Number(info.established_year) : null,
      location: info.online_only ? { address: '', district: '', state: '', pincode: '', url: '' } : info.location,
    };
    setInfoSaving(true);
    try {
      const d = await bizPost('store-info/update', creds, { data });
      setInfo(toStoreForm(d.store_info || data));
      setStore?.((prev) => ({ ...(prev || {}), desc: data.description, location: data.location, active_time: data.active_time }));
      setInfoDirty(false);
      addNotification({ h2: 'Store info saved', desc: 'Customers see the changes on your store page.' });
    } catch (err) {
      // Servers without store-info/update yet: save what the old endpoint accepts
      // (description, address, map link, hours).
      if (/\(404\)/.test(err.message)) {
        const ok = await saveInfoLegacy(data);
        if (ok) return;
      }
      addNotification({ h2: 'Not saved', desc: err.message || 'Please try again.', tag: 'error' });
    } finally {
      setInfoSaving(false);
    }
  };

  const saveInfoLegacy = async (data) => {
    try {
      const res = await fetch(`${config.SERVER_URL}/seller/save-shop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
        body: JSON.stringify({
          session_id: session,
          data: [{
            type: 'store',
            name: formData.username,
            email: formData.email,
            desc: data.description,
            active_time: Object.fromEntries(DAYS.map(([d]) => [d, { open: data.active_time[d].open, close: data.active_time[d].close, closed: Boolean(data.active_time[d].closed) }])),
            location: { address: [data.location.address, data.location.district, data.location.state, data.location.pincode].filter(Boolean).join(', '), url: data.location.url },
          }],
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || json?.data?.status === false) return false;
      setInfoDirty(false);
      addNotification({ h2: 'Partly saved', desc: 'Description, address, map link and hours were saved. Business details save after the next server update.' });
      return true;
    } catch (_) {
      return false;
    }
  };

  /* ───────── privacy & security ───────── */

  const changeVisibility = (next) => {
    if (next === visibility) return;
    const previous = visibility;
    const toPrivate = next === 'privateAccount';
    setVisibility(next);
    genAlert({
      title: toPrivate ? 'Make your account private?' : 'Make your account public?',
      message: toPrivate ? (
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          <li>Only approved followers see your profile and products.</li>
          <li>New visitors must request to follow you.</li>
          <li>Your products stop appearing in public search.</li>
        </ul>
      ) : (
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          <li>Anyone can see your profile and products.</li>
          <li>Your products appear in public search.</li>
        </ul>
      ),
      confirmText: toPrivate ? 'Make private' : 'Make public',
      cancelText: 'Cancel',
      block: true,
      onClose: () => setVisibility(previous),
      onConfirm: async () => {
        try {
          const res = await fetch(`${config.SERVER_URL}/seller/change-account-type`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
            body: JSON.stringify({ session_id: session, update: next }),
          });
          const response = await res.json();
          if (!response?.data?.status) throw new Error('failed');
          addNotification({ h2: 'Saved', desc: toPrivate ? 'Your account is now private.' : 'Your account is now public.' });
        } catch (_) {
          setVisibility(previous);
          addNotification({ h2: 'Not saved', desc: 'Could not change the account visibility. Please try again.', tag: 'error' });
        }
      },
    });
  };

  const logoutAllDevices = () => genAlert({
    title: 'Log out from all devices?',
    message: 'Every device signed in to this account is signed out, including this one.',
    confirmText: 'Log out everywhere',
    cancelText: 'Cancel',
    onConfirm: async () => {
      setRevokingAll(true);
      try {
        const res = await fetch(`${config.SERVER_URL}/seller/cdn-token/revoke-all`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
          body: JSON.stringify({ session_id: session }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || json?.data?.status === false) {
          addNotification({ h2: 'Not done', desc: json?.data?.message || 'Could not log out other devices. Try again.', tag: 'error' });
          return;
        }
      } catch (_) {
        addNotification({ h2: 'Not done', desc: 'Network error. Try again.', tag: 'error' });
        return;
      } finally {
        setRevokingAll(false);
      }
      onLogout?.();
    },
  });

  const domainState = DOMAIN_STATE[dom];
  const joined = formData.createdAt ? new Date(formData.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : '';

  return (
    <div className={cx(ui.page, styles.page)}>
      {/* Identity */}
      <div className={styles.identity}>
        <label className={styles.avatar} title="Change photo">
          {formData.icon && <img src={formData.icon} alt="" />}
          <span className={styles.avatarEdit}>{uploading ? <Spinner size={14} /> : <FiCamera size={14} />}</span>
          <input type="file" accept="image/*" onChange={onImage} disabled={uploading} hidden />
        </label>
        <div className={styles.identityText}>
          <h1 className={ui.title}>{loading ? 'Loading…' : formData.username}</h1>
          <p className={ui.subtitle}>{joined && `Selling since ${joined}`}</p>
        </div>
        <div className={styles.identityActions}>
          {storeInfoUrl && (
            <a className={ui.btn} href={storeInfoUrl} target="_blank" rel="noopener noreferrer">
              <FiExternalLink size={14} /> Store page
            </a>
          )}
          {pageUrl && (
            <>
              <a className={ui.btn} href={pageUrl} target="_blank" rel="noopener noreferrer">
                <FiExternalLink size={14} /> My website
              </a>
              <button type="button" className={ui.iconBtn} onClick={() => copy(pageUrl)} title="Copy website link" aria-label="Copy website link">
                <FiCopy size={16} />
              </button>
            </>
          )}
        </div>
      </div>

      <div className={ui.tabs} role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={cx(ui.tab, tab === t.key && ui.tabActive)}
            onClick={() => setTab(t.key)}
          >
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {/* Profile */}
      {tab === 'profile' && (
        <form className={ui.panel} onSubmit={saveProfile}>
          <div className={ui.panelHead}>
            <div>
              <h3 className={ui.panelTitle}>Account details</h3>
              <p className={styles.hint}>Your name, website address and contact details.</p>
            </div>
          </div>
          <div className={cx(ui.panelBody, styles.formGrid)}>
            <Field label="Seller name" htmlFor="username">
              <input className={ui.input} id="username" name="username" value={formData.username || ''} onChange={onField} required />
            </Field>
            <Field
              label="Website address"
              htmlFor="sub_dom"
              help={domainState ? <span className={styles[domainState.tone]}>{domainState.text}</span> : pageUrl ? pageUrl.replace('https://', '') : 'Pick a short name for your own website.'}
            >
              <div className={styles.affix}>
                <input
                  className={ui.input}
                  id="sub_dom"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  readOnly={dom === 102}
                  placeholder="mystore"
                />
                <span className={styles.affixIcon}>
                  {dom === 102 ? <Spinner /> : dom === 200 ? <FiCheckCircle className={styles.ok} /> : dom === 404 || dom === 403 ? <FiXCircle className={styles.bad} /> : null}
                </span>
              </div>
            </Field>
            <Field label="Phone number" htmlFor="number">
              <input className={ui.input} id="number" name="number" inputMode="tel" value={formData.number === 'N/A' ? '' : formData.number || ''} onChange={onField} />
            </Field>
            <Field label="Email address" htmlFor="email">
              <input className={ui.input} type="email" id="email" name="email" value={formData.email === 'N/A' ? '' : formData.email || ''} onChange={onField} />
            </Field>
          </div>
          <div className={styles.formFoot}>
            <button type="submit" className={cx(ui.btn, ui.btnPrimary)} disabled={saving || dom === 102 || uploading}>
              {saving && <Spinner />} Save changes
            </button>
          </div>
        </form>
      )}

      {/* Store info */}
      {tab === 'store' && (
        <form onSubmit={saveInfo}>
          {!infoLoaded && <div className={styles.loadingRow}><Spinner /> Loading store info…</div>}

          <section className={ui.panel}>
            <div className={ui.panelHead}>
              <div>
                <h3 className={ui.panelTitle}><FiFileText size={15} /> About your store</h3>
                <p className={styles.hint}>Shown in the About tab of your store page.</p>
              </div>
              {storeInfoUrl && (
                <a className={cx(ui.btn, ui.btnSm)} href={storeInfoUrl} target="_blank" rel="noopener noreferrer">
                  <FiExternalLink size={13} /> Preview
                </a>
              )}
            </div>
            <div className={ui.panelBody}>
              <Field label="Description" htmlFor="description" help={`${info.description.length}/${DESC_MAX}`}>
                <textarea
                  className={cx(ui.textarea, styles.textarea)}
                  id="description"
                  rows={5}
                  maxLength={DESC_MAX}
                  value={info.description}
                  onChange={(e) => setInfoField('description', e.target.value)}
                  placeholder="What you sell, what makes your store different, and how you serve customers."
                />
              </Field>
            </div>
          </section>

          <section className={ui.panel}>
            <div className={ui.panelHead}>
              <div>
                <h3 className={ui.panelTitle}><FiBriefcase size={15} /> Business</h3>
                <p className={styles.hint}>Helps customers trust your store. Your GSTIN is never shown publicly.</p>
              </div>
            </div>
            <div className={cx(ui.panelBody, styles.formGrid)}>
              <Field label="Business type" htmlFor="business_type">
                <select className={ui.select} id="business_type" value={info.business_type} onChange={(e) => setInfoField('business_type', e.target.value)}>
                  {BUSINESS_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </Field>
              <Field label="What you sell" htmlFor="business_category">
                <input className={ui.input} id="business_category" value={info.business_category} onChange={(e) => setInfoField('business_category', e.target.value)} placeholder="e.g. Home decor, Electronics" maxLength={80} />
              </Field>
              <Field label="Established in" htmlFor="established_year">
                <input className={ui.input} id="established_year" inputMode="numeric" maxLength={4} value={info.established_year} onChange={(e) => setInfoField('established_year', e.target.value.replace(/\D/g, ''))} placeholder="2019" />
              </Field>
              <Field label="GSTIN (optional)" htmlFor="gstin">
                <input className={ui.input} id="gstin" maxLength={15} value={info.gstin} onChange={(e) => setInfoField('gstin', e.target.value.toUpperCase())} placeholder="22AAAAA0000A1Z5" />
              </Field>
            </div>
          </section>

          <section className={ui.panel}>
            <div className={ui.panelHead}>
              <div>
                <h3 className={ui.panelTitle}><FiMapPin size={15} /> Location</h3>
                <p className={styles.hint}>Customers can open it in Google Maps.</p>
              </div>
              <Toggle checked={info.online_only} onChange={(v) => setInfoField('online_only', v)} label="Online only" />
            </div>
            {info.online_only ? (
              <div className={cx(ui.panelBody, styles.muted)}>Your store page says you sell online only, with no shop to visit.</div>
            ) : (
              <div className={cx(ui.panelBody, styles.formGrid)}>
                <Field label="Address" htmlFor="address" wide>
                  <input className={ui.input} id="address" value={info.location.address} onChange={(e) => setLocation('address', e.target.value)} placeholder="Building, street, area" maxLength={200} />
                </Field>
                <Field label="District / city" htmlFor="district">
                  <input className={ui.input} id="district" value={info.location.district} onChange={(e) => setLocation('district', e.target.value)} maxLength={60} />
                </Field>
                <Field label="State" htmlFor="state">
                  <input className={ui.input} id="state" value={info.location.state} onChange={(e) => setLocation('state', e.target.value)} maxLength={60} />
                </Field>
                <Field label="Pincode" htmlFor="pincode">
                  <input className={ui.input} id="pincode" inputMode="numeric" maxLength={6} value={info.location.pincode} onChange={(e) => setLocation('pincode', e.target.value.replace(/\D/g, ''))} />
                </Field>
                <Field label="Google Maps link" htmlFor="map_url">
                  <input className={ui.input} id="map_url" type="url" value={info.location.url} onChange={(e) => setLocation('url', e.target.value.trim())} placeholder="https://maps.google.com/…" />
                </Field>
              </div>
            )}
          </section>

          <section className={ui.panel}>
            <div className={ui.panelHead}>
              <div>
                <h3 className={ui.panelTitle}><FiClock size={15} /> Business hours</h3>
                <p className={styles.hint}>India time. Customers see whether you are open now.</p>
              </div>
              <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={copyMondayToAll}>Copy Monday to all days</button>
            </div>
            <div className={styles.hours}>
              {DAYS.map(([d, label]) => {
                const h = info.active_time[d] || {};
                return (
                  <div key={d} className={styles.hourRow} data-closed={Boolean(h.closed)}>
                    <span className={styles.dayName}>{label}</span>
                    <Toggle checked={!h.closed} onChange={(v) => setDay(d, 'closed', !v)} label={h.closed ? 'Closed' : 'Open'} />
                    <div className={styles.times}>
                      <input className={ui.input} type="time" aria-label={`${label} opens`} value={h.open || ''} disabled={h.closed} onChange={(e) => setDay(d, 'open', e.target.value)} />
                      <span className={styles.to}>to</span>
                      <input className={ui.input} type="time" aria-label={`${label} closes`} value={h.close || ''} disabled={h.closed} onChange={(e) => setDay(d, 'close', e.target.value)} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={ui.panel}>
            <div className={ui.panelHead}>
              <div>
                <h3 className={ui.panelTitle}>Contact on store page</h3>
                <p className={styles.hint}>Off by default. Customers can always reach you through chat.</p>
              </div>
              <Toggle checked={info.show_contact} onChange={(v) => setInfoField('show_contact', v)} label="Show" />
            </div>
            {info.show_contact && (
              <div className={cx(ui.panelBody, styles.formGrid)}>
                <Field label="Public phone" htmlFor="public_phone">
                  <input className={ui.input} id="public_phone" inputMode="tel" value={info.public_phone} onChange={(e) => setInfoField('public_phone', e.target.value)} maxLength={15} />
                </Field>
                <Field label="Public email" htmlFor="public_email">
                  <input className={ui.input} id="public_email" type="email" value={info.public_email} onChange={(e) => setInfoField('public_email', e.target.value)} maxLength={120} />
                </Field>
              </div>
            )}
          </section>

          <div className={styles.stickySave} data-dirty={infoDirty}>
            <span>{infoDirty ? 'You have unsaved changes' : 'No unsaved changes'}</span>
            <button type="submit" className={cx(ui.btn, ui.btnPrimary)} disabled={infoSaving || !infoDirty}>
              {infoSaving && <Spinner />} Save store info
            </button>
          </div>
        </form>
      )}

      {/* Privacy */}
      {tab === 'privacy' && (
        <section className={ui.panel}>
          <div className={ui.panelHead}>
            <div>
              <h3 className={ui.panelTitle}>Account visibility</h3>
              <p className={styles.hint}>Who can see your profile and products.</p>
            </div>
          </div>
          <div className={cx(ui.panelBody, styles.choices)}>
            {[
              ['publicAccount', 'Public', 'Anyone can see your profile and products. Recommended for selling.'],
              ['privateAccount', 'Private', 'Only followers you approve can see your profile and products.'],
            ].map(([value, title, text]) => (
              <label key={value} className={styles.choice} data-checked={visibility === value}>
                <input type="radio" name="visibility" checked={visibility === value} onChange={() => changeVisibility(value)} />
                <span>
                  <strong>{title}</strong>
                  <small>{text}</small>
                </span>
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Security */}
      {tab === 'security' && (
        <section className={ui.panel}>
          <div className={ui.panelHead}>
            <div>
              <h3 className={ui.panelTitle}>Sessions</h3>
              <p className={styles.hint}>Sign out every device that uses this account. Uploads running on other devices stop.</p>
            </div>
          </div>
          <div className={ui.panelBody}>
            <button type="button" className={cx(ui.btn, ui.btnDanger)} onClick={logoutAllDevices} disabled={revokingAll || !onLogout}>
              {revokingAll && <Spinner />} Log out from all devices
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

function Field({ label, htmlFor, help, wide, children }) {
  return (
    <div className={cx(styles.field, wide && styles.wide)}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {help && <small className={styles.help}>{help}</small>}
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <label className={styles.toggle}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className={styles.track} aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
