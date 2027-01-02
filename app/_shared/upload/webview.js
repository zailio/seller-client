// components/WebViewTab.jsx
// Seller-written HTML / CSS / JS shown on the product page (website + app).
// Saved with the product (`webview` in /seller/upload and /seller/upload/update-product);
// server: business/product-webview.js. The preview builds the same page customers get.
'use client';

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FiVolume2, FiVolumeX } from 'react-icons/fi';
import shared from './css/extra.module.css';
import styles from './css/webview.module.css';
import { webDocument } from '../../../utils/webDocument';

const MAX_BYTES = 150 * 1024; // per field, same limit as the server
const FIELDS = [
    { key: 'html', label: 'HTML' },
    { key: 'css', label: 'CSS' },
    { key: 'js', label: 'JS' },
];

export const EMPTY_WEBVIEW = Object.freeze({ html: '', css: '', js: '', is_active: true, has_sound: false });

// Uses the --wv-* tokens, so it matches the site / app in light and dark.
const STARTER = {
    html: `<div class="card">
  <h3>Size guide</h3>
  <table>
    <tr><th>Size</th><th>Chest (in)</th><th>Length (in)</th></tr>
    <tr><td>S</td><td>36</td><td>27</td></tr>
    <tr><td>M</td><td>38</td><td>28</td></tr>
    <tr><td>L</td><td>40</td><td>29</td></tr>
  </table>
  <p class="note">Measured flat. Allow ±0.5 in.</p>
</div>`,
    css: `.card{border:1px solid var(--wv-border);border-radius:12px;padding:12px;background:var(--wv-surface)}
h3{margin:0 0 8px;font-size:15px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{padding:6px 4px;text-align:left;border-bottom:1px solid var(--wv-border)}
th{color:var(--wv-muted);font-weight:600}
.note{margin:8px 0 0;font-size:12px;color:var(--wv-muted)}`,
    js: '',
};

const bytes = (text) => new Blob([text || '']).size;
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

// The page as customers see it, sized to its content.
function Preview({ value, theme }) {
    const frame = useRef(null);
    const [height, setHeight] = useState(0);
    // Same switch buyers get when the page has sound: 'off' | 'on' | 'blocked'.
    const [sound, setSound] = useState('off');
    const [doc, setDoc] = useState('');

    // Rebuild a moment after typing stops, not on every key.
    useEffect(() => {
        const timer = setTimeout(() => { setDoc(webDocument(value, { fit: 'content', theme })); setSound('off'); }, 350);
        return () => clearTimeout(timer);
    }, [value, theme]);

    useEffect(() => {
        const onMessage = (e) => {
            if (e.source !== frame.current?.contentWindow) return;
            if (e.data?.wv === 'sound' && ['on', 'off', 'blocked'].includes(e.data.value)) return setSound(e.data.value);
            if (e.data?.wv !== 'height') return;
            const h = Number(e.data.value);
            if (Number.isFinite(h) && h >= 0) setHeight(h);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, []);

    return (
        <div className={styles.phone} data-theme={theme}>
            <div className={styles.phone_card}>
                <div className={styles.phone_head}>
                    <span className={styles.phone_accent} />
                    From the seller · <b>Your shop</b>
                    {value.has_sound && value.html.trim() && (
                        <button
                            type="button"
                            className={styles.sound_btn}
                            onClick={() => {
                                const on = sound === 'off';
                                setSound(on ? 'blocked' : 'off');
                                frame.current?.contentWindow?.postMessage({ wv: 'sound', value: on }, '*');
                            }}
                        >
                            {sound === 'off'
                                ? <><FiVolume2 size={14} aria-hidden="true" /> Sound on</>
                                : <><FiVolumeX size={14} aria-hidden="true" /> Sound off</>}
                        </button>
                    )}
                </div>
                {value.has_sound && sound === 'blocked' && <p className={styles.sound_hint}>Tap the section below to start the sound</p>}
                <div className={styles.phone_body}>
                    {value.html.trim()
                        ? <iframe ref={frame} title="Web view preview" sandbox="allow-scripts" allow="autoplay" srcDoc={doc} style={{ height: height || 160 }} className={styles.frame} />
                        : <p className={styles.empty}>Write some HTML to see the preview.</p>}
                </div>
            </div>
        </div>
    );
}

const WebViewTab = memo(({ value = EMPTY_WEBVIEW, onChange, addNotification }) => {
    const [field, setField] = useState('html');
    const [theme, setTheme] = useState('light');
    const sizes = useMemo(() => Object.fromEntries(FIELDS.map(({ key }) => [key, bytes(value[key])])), [value]);

    const set = (patch) => onChange({ ...value, ...patch });

    const onCode = (e) => {
        const text = e.target.value;
        if (bytes(text) > MAX_BYTES) {
            addNotification({ h2: 'Too large', desc: `Each field can be at most ${kb(MAX_BYTES)}.`, tag: 'error' });
            return;
        }
        set({ [field]: text });
    };

    // Tab inserts two spaces instead of leaving the editor.
    const onKeyDown = (e) => {
        if (e.key !== 'Tab') return;
        e.preventDefault();
        const el = e.target;
        const { selectionStart: start, selectionEnd: end } = el;
        set({ [field]: `${el.value.slice(0, start)}  ${el.value.slice(end)}` });
        requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = start + 2; });
    };

    const applyStarter = () => {
        if ((value.html || value.css || value.js) && !window.confirm('Replace your current code with the starter?')) return;
        set(STARTER);
    };

    return (
        <div className={`${shared.form_section} ${styles.section}`}>
            <h2 className={styles.title}>Web View</h2>
            <p className={styles.intro}>
                Add your own section to the product page — size charts, how-to guides, comparison tables.
                Use <code>var(--wv-fg)</code>, <code>--wv-muted</code>, <code>--wv-accent</code>, <code>--wv-surface</code> and
                <code>--wv-border</code> so it matches the light and dark themes. Links open in the browser.
            </p>

            <div className={styles.toolbar}>
                <label className={shared.switch} htmlFor="webview_active">
                    <input id="webview_active" type="checkbox" checked={value.is_active !== false} onChange={(e) => set({ is_active: e.target.checked })} />
                    <span className={shared.switch_track}><span className={shared.switch_thumb} /></span>
                    <span className={shared.switch_text}>{value.is_active !== false ? 'Shown on product page' : 'Hidden'}</span>
                </label>
                <label className={shared.switch} htmlFor="webview_sound" title="Buyers see a Sound on button; video / audio stay muted until they tap it">
                    <input id="webview_sound" type="checkbox" checked={value.has_sound === true} onChange={(e) => set({ has_sound: e.target.checked })} />
                    <span className={shared.switch_track}><span className={shared.switch_thumb} /></span>
                    <span className={shared.switch_text}>{value.has_sound ? 'Has sound (buyers tap Sound on)' : 'No sound'}</span>
                </label>
                <button type="button" className={styles.ghost} onClick={applyStarter}>Use starter</button>
                {(value.html || value.css || value.js) && (
                    <button type="button" className={styles.ghost} onClick={() => set({ html: '', css: '', js: '' })}>Clear</button>
                )}
            </div>

            <div className={styles.layout}>
                <div className={styles.editor}>
                    <div className={styles.code_tabs} role="tablist">
                        {FIELDS.map(({ key, label }) => (
                            <button
                                key={key}
                                type="button"
                                role="tab"
                                aria-selected={field === key}
                                className={`${styles.code_tab} ${field === key ? styles.code_tab_active : ''}`}
                                onClick={() => setField(key)}
                            >
                                {label}
                                {sizes[key] > 0 && <small>{kb(sizes[key])}</small>}
                            </button>
                        ))}
                    </div>
                    <textarea
                        key={field}
                        className={styles.code}
                        value={value[field]}
                        onChange={onCode}
                        onKeyDown={onKeyDown}
                        spellCheck={false}
                        autoCapitalize="off"
                        autoCorrect="off"
                        placeholder={field === 'html' ? '<div class="card">…</div>' : field === 'css' ? '.card { … }' : '// optional'}
                        aria-label={`${field.toUpperCase()} code`}
                    />
                </div>

                <div className={styles.preview}>
                    <div className={styles.preview_head}>
                        <span>Preview</span>
                        <div className={styles.theme_switch}>
                            {['light', 'dark'].map((t) => (
                                <button key={t} type="button" className={theme === t ? styles.theme_active : ''} onClick={() => setTheme(t)}>
                                    {t === 'light' ? 'Light' : 'Dark'}
                                </button>
                            ))}
                        </div>
                    </div>
                    <Preview value={value} theme={theme} />
                </div>
            </div>
        </div>
    );
});

WebViewTab.displayName = 'WebViewTab';
export default WebViewTab;
