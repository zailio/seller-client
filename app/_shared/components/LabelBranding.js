'use client';

// Warehouse → Labels: the seller's label icon and a sample of their real shipping label.
// The sample is drawn by the server with the same code as real labels (demo customer,
// demo barcode, the seller's own name, warehouse and icon).
//
// Customer privacy: seller labels never print the customer's phone or street address —
// only the name, district and state (with state code). The courier reads the full
// address from the AWB.
import { useCallback, useEffect, useRef, useState } from 'react';
import { FiExternalLink, FiImage, FiRefreshCw, FiTrash2, FiUpload } from 'react-icons/fi';
import config from '../../../utils/config';
import LabelViewer, { PdfPreview } from '../../../components/LabelViewer';
import ui from '../ui/ui.module.css';
import { Badge, Spinner, cx } from '../ui/parts';
import styles from './css/labelBranding.module.css';

const SIZES = [
    { value: '4x6', label: '4×6 in (thermal)' },
    { value: 'a4', label: 'A4 (4 per sheet)' },
];
const PAYMENTS = [
    { value: 'cod', label: 'COD order' },
    { value: 'prepaid', label: 'Prepaid order' },
];
const MAX_ICON_BYTES = 5 * 1024 * 1024;

// the server builds dl_url with a fixed protocol, so fetch the file from the API we talk to
async function fetchPdf(fileName) {
    const res = await fetch(`${config.SERVER_URL}/api/pdf/${encodeURIComponent(fileName)}.pdf`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`PDF download failed (${res.status})`);
    const bytes = await res.arrayBuffer();
    const head = new TextDecoder().decode(new Uint8Array(bytes, 0, Math.min(5, bytes.byteLength)));
    if (head !== '%PDF-') throw new Error('Server did not return a PDF');
    return new Blob([bytes], { type: 'application/pdf' });
}

export default function LabelBranding({ auth, session, addNotification }) {
    const [icon, setIcon] = useState(null);
    const [iconLoading, setIconLoading] = useState(true);
    const [iconBusy, setIconBusy] = useState(false);
    const fileRef = useRef(null);

    const [size, setSize] = useState('4x6');
    const [payment, setPayment] = useState('cod');
    const [sample, setSample] = useState(null); // { blob, fileName }
    const [sampleLoading, setSampleLoading] = useState(true);
    const [sampleError, setSampleError] = useState(null);
    const [viewing, setViewing] = useState(false);
    const gen = useRef(0);

    const post = useCallback(async (path, body) => {
        const res = await fetch(`${config.SERVER_URL}/seller/${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` },
            body: JSON.stringify({ session_id: session, ...body }),
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const json = await res.json();
        if (!json?.data?.status) throw new Error(typeof json?.data?.message === 'string' ? json.data.message : 'Request failed');
        return json.data;
    }, [auth, session]);

    const loadSample = useCallback(async () => {
        const mine = ++gen.current;
        setSampleLoading(true);
        setSampleError(null);
        try {
            const data = await post('label-sample', { label_size: size, payment_type: payment });
            const blob = await fetchPdf(data.fileName);
            if (mine !== gen.current) return;
            setSample({ blob, fileName: data.fileName });
            if ('label_icon' in data) setIcon(data.label_icon || null);
        } catch (e) {
            if (mine === gen.current) setSampleError(e.message || 'Could not load the sample label');
        } finally {
            if (mine === gen.current) setSampleLoading(false);
        }
    }, [post, size, payment]);

    useEffect(() => {
        let alive = true;
        post('label-branding')
            .then((data) => { if (alive) setIcon(data.label_icon || null); })
            .catch(() => { /* shown as "no icon"; the sample still loads */ })
            .finally(() => { if (alive) setIconLoading(false); });
        return () => { alive = false; };
    }, [post]);

    useEffect(() => { loadSample(); }, [loadSample]);

    const uploadIcon = async (file) => {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            addNotification({ h2: 'Not an image', desc: 'Choose a PNG, JPG or WebP image.', tag: 'error' });
            return;
        }
        if (file.size > MAX_ICON_BYTES) {
            addNotification({ h2: 'Image too large', desc: 'Choose an image under 5 MB.', tag: 'error' });
            return;
        }
        setIconBusy(true);
        try {
            const form = new FormData();
            form.append('session_id', session);
            form.append('image', file);
            const res = await fetch(`${config.SERVER_URL}/seller/label-icon`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${auth}` },
                body: form,
            });
            if (!res.ok) throw new Error(`Upload failed (${res.status})`);
            const json = await res.json();
            if (!json?.data?.status) throw new Error(json?.data?.message || 'Upload failed');
            setIcon(json.data.label_icon || null);
            addNotification({ h2: 'Label icon saved', desc: 'It now prints at the bottom of every shipping label.', tag: 'done' });
            loadSample();
        } catch (e) {
            addNotification({ h2: 'Upload failed', desc: e.message, tag: 'error' });
        } finally {
            setIconBusy(false);
            if (fileRef.current) fileRef.current.value = '';
        }
    };

    const removeIcon = async () => {
        if (!window.confirm('Remove label icon? New labels will print without your icon.')) return;
        setIconBusy(true);
        try {
            await post('label-icon/remove');
            setIcon(null);
            addNotification({ h2: 'Label icon removed', tag: 'done' });
            loadSample();
        } catch (e) {
            addNotification({ h2: 'Could not remove', desc: e.message, tag: 'error' });
        } finally {
            setIconBusy(false);
        }
    };

    return (
        <div className={cx(ui.page, styles.wrap)}>
            <div className={styles.grid}>
                <section className={ui.panel}>
                    <div className={ui.panelHead}>
                        <h3 className={ui.panelTitle}>Your shipping label</h3>
                        <Badge tone="info">Sample</Badge>
                    </div>
                    <div className={ui.panelBody}>
                        <div className={styles.controls}>
                            <div className={ui.chips} role="group" aria-label="Label size">
                                {SIZES.map((o) => (
                                    <button key={o.value} type="button" className={cx(ui.chip, size === o.value && ui.chipActive)} onClick={() => setSize(o.value)}>{o.label}</button>
                                ))}
                            </div>
                            <div className={ui.chips} role="group" aria-label="Payment type">
                                {PAYMENTS.map((o) => (
                                    <button key={o.value} type="button" className={cx(ui.chip, payment === o.value && ui.chipActive)} onClick={() => setPayment(o.value)}>{o.label}</button>
                                ))}
                            </div>
                        </div>

                        <div className={cx(styles.preview, size === 'a4' ? styles.previewA4 : styles.previewThermal)}>
                            {sampleError && !sample
                                ? <div className={styles.previewError}>{sampleError}</div>
                                : sample && <PdfPreview blob={sample.blob} className={styles.pdf} />}
                            {sampleLoading && <div className={styles.previewBusy}><Spinner size={20} /></div>}
                        </div>

                        <div className={styles.actions}>
                            <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={loadSample} disabled={sampleLoading}>
                                <FiRefreshCw size={13} /> Refresh
                            </button>
                            <button type="button" className={cx(ui.btn, ui.btnSm)} onClick={() => setViewing(true)} disabled={!sample}>
                                <FiExternalLink size={13} /> Open / print
                            </button>
                        </div>
                        <p className={styles.note}>
                            Drawn by the same code as your real labels, with your name, warehouse and icon.
                            The customer, address and barcode are demo values. Labels show the customer&apos;s
                            name, district and state (with state code) only — never their phone number or
                            full address.
                        </p>
                    </div>
                </section>

                <section className={ui.panel}>
                    <div className={ui.panelHead}>
                        <h3 className={ui.panelTitle}>Label icon</h3>
                    </div>
                    <div className={ui.panelBody}>
                        <p className={styles.note} style={{ marginTop: 0 }}>
                            Printed at the bottom of every shipping label, between the order barcode and
                            the package count. Thermal labels print it in black &amp; white. A wide logo
                            on a transparent background (PNG) looks best.
                        </p>
                        <div className={styles.iconBox}>
                            {iconLoading
                                ? <Spinner size={18} />
                                : icon
                                    ? <img src={icon} alt="Label icon" className={styles.iconImg} />
                                    : <span className={styles.iconEmpty}><FiImage size={22} /> No icon yet</span>}
                        </div>
                        <div className={styles.actions}>
                            {icon && (
                                <button type="button" className={cx(ui.btn, ui.btnSm, ui.btnDanger)} onClick={removeIcon} disabled={iconBusy}>
                                    <FiTrash2 size={13} /> Remove
                                </button>
                            )}
                            <button type="button" className={cx(ui.btn, ui.btnSm, ui.btnPrimary)} onClick={() => fileRef.current?.click()} disabled={iconBusy || iconLoading}>
                                {iconBusy ? <Spinner size={13} /> : <FiUpload size={13} />} {icon ? 'Change' : 'Upload icon'}
                            </button>
                            <input
                                ref={fileRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                hidden
                                onChange={(e) => uploadIcon(e.target.files?.[0])}
                            />
                        </div>
                    </div>
                </section>
            </div>

            {viewing && sample && (
                <LabelViewer
                    blob={sample.blob}
                    fileName={sample.fileName}
                    title={`Sample label · ${size === 'a4' ? 'A4' : '4×6'}`}
                    onClose={() => setViewing(false)}
                    addNotification={addNotification}
                />
            )}
        </div>
    );
}
