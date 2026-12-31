// VMS — scan rules, order lookup and formatting. No React, no browser APIs here, so
// node --test can load it (utils/__tests__/vms.test.mjs).
//
// Same rules as the seller app (../sellers lib/vms/scan_log.dart, camera_panel.dart).

/** Which barcode of the shipping label was scanned. */
export const SCAN_ORDER_ID = 'orderId';
export const SCAN_AWB = 'awb';

/**
 * Our order ids are short numbers (the label's "Order ID" Code 128 barcode, optionally
 * written `#ORD-123`). Courier AWBs / tracking ids are longer (Delhivery: 13–14 digits)
 * or contain letters.
 */
export const isOrderIdCode = (code) => /^#?(ORD-?)?\d{1,9}$/i.test(String(code || '').trim());

export const digits = (s) => String(s ?? '').replace(/\D/g, '');

export const scanKind = (code) => (isOrderIdCode(code) ? SCAN_ORDER_ID : SCAN_AWB);

/* ───────────── what a video shows: the parcel being packed, or a returned (RTO) parcel opened ───────────── */

export const KIND_PACKING = 'packing';
export const KIND_RTO = 'rto';
export const KINDS = [KIND_PACKING, KIND_RTO];

export const kindOf = (v) => (String(v ?? '') === KIND_RTO ? KIND_RTO : KIND_PACKING);

/**
 * Per kind: CDN folder (`https://cdn.aajteq.com/<folder>/<cdn id>`), the field prefix of
 * POST /seller/sales/order (`vms_*` / `rto_*`), and the lookup flag (`vms: true` / `rto: true`).
 */
export const KIND = Object.freeze({
    [KIND_PACKING]: { folder: 'vms', prefix: 'vms', flag: 'vms', label: 'Packing', file: 'VMS', uploadUrl: 'https://cdn.aajteq.com/vms/upload' },
    [KIND_RTO]: { folder: 'rto_vms', prefix: 'rto', flag: 'rto', label: 'RTO', file: 'RTO', uploadUrl: 'https://cdn.aajteq.com/rto_vms/upload' },
});
export const kindInfo = (k) => KIND[kindOf(k)];

/* ───────────── what a scan found (plain object: { code, scannedAt, order, … }) ───────────── */

const obj = (v) => (v && typeof v === 'object' ? v : {});
const text = (v) => {
    const t = String(v ?? '').trim();
    return t && t !== 'null' ? t : null;
};
const date = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

/** The order's video of `kind` already on the CDN (`vms_url` / `rto_url`), or null. */
export const videoUrlOf = (order, kind) => {
    const u = text(order?.[`${kindInfo(kind).prefix}_url`]);
    return u && u.startsWith('https://') ? u : null;
};
/** `kind`'s CDN id / start time / upload access (`vms_*` or `rto_*`). */
export const cdnIdOf = (order, kind) => text(order?.[`${kindInfo(kind).prefix}_cdn_id`]);
export const startedOf = (order, kind) => date(order?.[`${kindInfo(kind).prefix}_started`]);
export const uploadOf = (order, kind) => {
    const u = order?.[`${kindInfo(kind).prefix}_upload`];
    return u && typeof u === 'object' ? { ...u } : null;
};

/**
 * The scan report: product, pieces, amount, customer name, district and state, AWB.
 * Only the customer's name, district and state are ever shown — never phone or address.
 */
export const scanInfo = (scan) => {
    const order = scan?.order || null;
    const product = obj(order?.product);
    const customer = obj(order?.customer);
    const breakdown = obj(order?.breakdown);
    const kind = scanKind(scan?.code);
    const district = text(customer.district);
    const state = text(customer.state);
    const q = order?.quantity ?? breakdown.quantity ?? order?.items;
    const qn = q == null ? null : Number.parseInt(q, 10);
    return {
        kind,
        image: product.image ? String(product.image) : null,
        productTitle: String(product.title ?? ''),
        sku: text(product.sku),
        customerName: String(customer.name ?? '—'),
        district,
        state,
        place: [district, state].filter(Boolean).join(', '),
        quantity: Number.isFinite(qn) ? qn : null,
        amount: order?.sold_price ?? breakdown.sold_price ?? order?.amount ?? order?.total ?? null,
        paymentType: text(order?.payment_type)?.toUpperCase() || null,
        status: text(order?.status),
        visibleStatus: text(order?.visible_status),
        orderLabel: String(order?.order_label ?? order?.id ?? scan?.code ?? '').replace('#', ''),
        orderedAt: order?.created_at ?? null,
        orderId: orderIdOf(scan),
        trackingId: trackingIdOf(scan),
        vmsCdnId: cdnIdOf(order, KIND_PACKING),
        vmsStarted: startedOf(order, KIND_PACKING),
        vmsUpload: uploadOf(order, KIND_PACKING),
    };
};

/** The order's id (digits), or null. */
export function orderIdOf(scan) {
    const order = scan?.order;
    const id = order?.id ?? order?.order_id;
    if (id != null) return digits(id);
    if (scanKind(scan?.code) === SCAN_ORDER_ID) return digits(scan.code);
    const l = digits(order?.order_label ?? '');
    return l || null;
}

/** The courier AWB / tracking id of the order (null before shipping). */
export function trackingIdOf(scan) {
    const order = scan?.order;
    const t = order?.tracking_id ?? order?.waybill ?? order?.awb;
    const s = String(t ?? '').trim();
    if (s) return s;
    return scanKind(scan?.code) === SCAN_AWB && order ? String(scan.code).trim() : null;
}

const noAwbOrder = (code) => `No order found for AWB ${code}. Start with the "Order ID" barcode on the label.`;

/**
 * Looks the scan's order up by order id or by AWB; never throws.
 * `post(path, body)` resolves like utils/sellerApi.js sellerPost: { ok, httpStatus, data }.
 *
 * Packing scan: `vms: true` reserves the CDN id (vms_cdn_id) and the start time
 * (vms_started) for an Order ID; an AWB lookup creates them by itself. Never both ids.
 * kind RTO: `rto: true` — reserves rto_cdn_id / rto_started and returns rto_upload.
 * details: the plain order-details call ({ order_id }), which reserves nothing — for the
 * report of an order that already has a video.
 */
export async function lookupScan(post, scan, { kind = KIND_PACKING, details = false } = {}) {
    const code = String(scan.code).trim();
    const byOrder = scanKind(code) === SCAN_ORDER_ID;
    const rto = kindOf(kind) === KIND_RTO;
    const body = !byOrder ? { tracking_id: code, ...(rto ? { rto: true } : {}) }
        : details ? { order_id: code }
            : { order_id: code, [kindInfo(kind).flag]: true };
    let r;
    try {
        r = await post('/seller/sales/order', body);
    } catch (_) {
        return { ...scan, loading: false, error: 'Network problem. Check your connection.' };
    }
    if (!r.ok) {
        if (!byOrder && (r.data?.message === 'Order not found.' || r.httpStatus === 404)) {
            return { ...scan, loading: false, error: noAwbOrder(code) };
        }
        return { ...scan, loading: false, error: r.data?.message || 'Order not found.' };
    }
    const o = r.data?.order;
    if (!o || typeof o !== 'object') return { ...scan, loading: false, error: 'Order not found.' };
    // an AWB lookup must return the order that carries exactly that AWB (a server
    // without AWB lookup could answer with another order)
    const t = String(o.tracking_id ?? '').trim();
    if (!byOrder && t.toUpperCase() !== code.toUpperCase()) return { ...scan, loading: false, error: noAwbOrder(code) };
    return { ...scan, loading: false, error: null, order: { ...o } };
}

/* ───────────── one packing video: first scan → other barcode of the same order ───────────── */

export const MATCH_FINISH = 'finish'; // the other barcode of the same order: stop and save
export const MATCH_REPEAT = 'repeat'; // the same barcode again (a double scan): ignored
export const MATCH_OTHER = 'otherOrder'; // another order's barcode: rejected, recording goes on

/** A second scan of the start barcode within this time is a double scan. */
export const DOUBLE_SCAN_MS = 3000;

/**
 * Started by the first scan (Order ID or AWB), finished by the *other* barcode of the
 * same order — AWB → Order ID, Order ID → AWB. An order without an AWB yet finishes
 * with its Order ID again.
 *
 * An RTO video (a returned parcel being opened) is started from the scan report
 * ("Record RTO order") and finished by either barcode of the same order, or by
 * "Finish RTO video".
 */
export function createSession(start, startedAt = new Date(), videoKind = KIND_PACKING) {
    const info = scanInfo(start);
    const orderId = info.orderId || '';
    const trackingId = info.trackingId;
    const startedWith = info.kind;
    const rto = kindOf(videoKind) === KIND_RTO;
    const finishWith = startedWith === SCAN_AWB ? SCAN_ORDER_ID : trackingId ? SCAN_AWB : SCAN_ORDER_ID;
    const kindOfCode = (code) => {
        const c = String(code).trim();
        if (isOrderIdCode(c) && orderId && digits(c) === orderId) return SCAN_ORDER_ID;
        if (trackingId && c.toUpperCase() === trackingId.toUpperCase()) return SCAN_AWB;
        return null;
    };
    return {
        start,
        startedAt,
        info,
        orderId,
        trackingId,
        startedWith,
        finishWith,
        videoKind: rto ? KIND_RTO : KIND_PACKING,
        rto,
        finishLabel: rto ? (trackingId ? 'AWB or Order ID' : 'Order ID') : finishWith === SCAN_ORDER_ID ? 'Order ID' : 'AWB',
        kindOf: kindOfCode,
        match(code, at = new Date()) {
            const k = kindOfCode(code);
            if (k == null) return MATCH_OTHER;
            // RTO: either barcode finishes it; not one straight after the start
            if (rto) return at - startedAt < DOUBLE_SCAN_MS ? MATCH_REPEAT : MATCH_FINISH;
            if (k !== finishWith) return MATCH_REPEAT;
            // finishing with the same barcode (order without AWB): not a double scan
            if (k === startedWith && at - startedAt < DOUBLE_SCAN_MS) return MATCH_REPEAT;
            return MATCH_FINISH;
        },
    };
}

/* ───────────── recording ───────────── */

/** Brand on every packing video (top-left; burned in by the CDN). */
export const VMS_BRAND = 'AAJTEQ';

/**
 * The time shown on the video: the server start time plus the seconds recorded so far
 * (the device clock only when the server sent none).
 */
export const overlayClock = (serverStart, recStart, now) =>
    new Date((serverStart ?? recStart).getTime() + (now.getTime() - recStart.getTime()));

const pad = (n, w = 2) => String(n).padStart(w, '0');

/** `VMS_<order id>_<AWB>_<yyyyMMdd_HHmmss>.mp4` (RTO videos: `RTO_…`), so a video can be found by order or AWB. */
export function videoFileName(orderId, awb, at, ext = 'mp4', kind = KIND_PACKING) {
    const safe = (v) => String(v ?? '').trim().replace(/[^A-Za-z0-9-]/g, '');
    const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}_${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`;
    return `${[kindInfo(kind).file, safe(orderId), safe(awb), stamp].filter(Boolean).join('_')}.${ext}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hour12 = (d) => {
    const h = d.getHours() % 12 || 12;
    return { h: pad(h), ap: d.getHours() < 12 ? 'AM' : 'PM' };
};

/** "29 Dec 2026, 12:25:18 PM" (local time), like the burned-in clock. */
export function clockLabel(d) {
    const { h, ap } = hour12(d);
    return `${pad(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ap}`;
}

/** "29 Dec, 12:25 PM" */
export function shortStamp(d) {
    const { h, ap } = hour12(d);
    return `${pad(d.getDate())} ${MONTHS[d.getMonth()]}, ${h}:${pad(d.getMinutes())} ${ap}`;
}

/** "12:25:18 PM" */
export function timeLabel(d) {
    const { h, ap } = hour12(d);
    return `${h}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${ap}`;
}

export function formatDuration(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
}

export function formatSize(bytes) {
    if (bytes >= 2 ** 30) return `${(bytes / 2 ** 30).toFixed(1)} GB`;
    if (bytes >= 2 ** 20) return `${(bytes / 2 ** 20).toFixed(1)} MB`;
    if (bytes >= 2 ** 10) return `${(bytes / 2 ** 10).toFixed(0)} KB`;
    return `${bytes} B`;
}

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ───────────── upload state of one video ───────────── */

export const UPLOAD = Object.freeze({
    waiting: 'waiting', // saved in this browser, waiting to be sent
    uploading: 'uploading',
    done: 'done', // on the CDN at video.url (local: the browser copy is kept until the CDN serves it)
    failed: 'failed', // retried later or by hand
    unavailable: 'unavailable', // the server gave no upload access (no vms_cdn_id / vms_upload)
});

/** [label, tone] for the badge (tones of ../ui/parts Badge). */
export function uploadLook(v) {
    switch (v.state) {
        case UPLOAD.done: return v.local === false ? ['Uploaded', 'success'] : ['Processing on the CDN', 'info'];
        case UPLOAD.uploading: return [`Uploading ${Math.round((v.progress || 0) * 100)}%`, 'info'];
        case UPLOAD.failed: return ['Upload failed', 'danger'];
        case UPLOAD.unavailable: return ['In this browser only', 'warning'];
        default: return ['Waiting to upload', 'neutral'];
    }
}
