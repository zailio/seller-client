// Run: node --test 'utils/__tests__/*.test.mjs'
// VMS packing videos: library (one video per order, per account), CDN uploads with the
// per-order token, the order lookup sent to /seller/sales/order, scan rules and the
// scanner capture. Mirrors ../sellers test/vms_test.dart.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createVmsLibrary, createUploader, memoryBackend, fromRemote, remotePage, playsFromCdn } from '../../app/_shared/vms/library.js';
import {
    UPLOAD, MATCH_FINISH, MATCH_REPEAT, MATCH_OTHER, KIND_RTO, createSession, isOrderIdCode, lookupScan, overlayClock, scanInfo, videoFileName, clockLabel, uploadLook,
} from '../../app/_shared/vms/logic.js';
import { createScanCapture, createLineSplitter, keyChar } from '../../app/_shared/vms/scanner.js';

const CDN_ID = 'vms_0c2bf9f85000b9078cd44af1.mp4';
const RTO_ID = 'rto_1d3ca0a96111c0189de55bf2.mp4';
const NOW = Date.parse('2026-12-29T08:00:00.000Z');

// fake api.aajteq.com (post) + cdn.aajteq.com (send) that record every request
function servers() {
    const s = { posts: [], sends: [], cdn: [], tokensIssued: 0 };
    s.post = async (path, body) => {
        s.posts.push({ path, body });
        s.tokensIssued += 1;
        return {
            ok: true,
            httpStatus: 200,
            data: {
                status: true,
                order: {
                    id: 1234,
                    tracking_id: '1490800012345',
                    vms_cdn_id: CDN_ID,
                    vms_started: '2026-12-29T06:55:18.245Z',
                    vms_upload: { url: 'https://cdn.aajteq.com/vms/upload', token: `fresh-${s.tokensIssued}`, expires_at: '2099-01-01T00:00:00.000Z' },
                    ...(body.rto ? {
                        rto_cdn_id: RTO_ID,
                        rto_started: '2026-12-30T06:55:18.245Z',
                        rto_upload: { url: 'https://cdn.aajteq.com/rto_vms/upload', token: `rto-${s.tokensIssued}`, expires_at: '2099-01-01T00:00:00.000Z' },
                    } : {}),
                },
            },
        };
    };
    s.send = async (req) => {
        s.sends.push(req);
        req.onProgress?.(0.5);
        req.onProgress?.(1);
        const folder = req.fields.kind === 'rto' ? 'rto_vms' : 'vms';
        const [status, body] = s.cdn.length ? s.cdn.shift()
            : [201, { status: true, data: { status: true, video: { id: req.fields.id, url: `https://cdn.aajteq.com/${folder}/${req.fields.id}` } } }];
        return { status, body: JSON.stringify(body) };
    };
    return s;
}

let backend;
let lib;
let up;
let srv;
let n = 0;

const video = (o = {}) => ({
    key: `VMS_${o.orderId || '1234'}_${o.name || 'a'}_${(n += 1)}`,
    orderId: '1234',
    awb: '1490800012345',
    cdnId: CDN_ID,
    recordedAt: '2026-12-29T07:00:00.000Z',
    durationMs: 42000,
    size: 300 * 1024,
    mime: 'video/mp4',
    fileName: 'VMS_1234.mp4',
    ticket: { url: 'https://cdn.aajteq.com/vms/upload', token: 'tok-1', expires_at: '2099-01-01T00:00:00.000Z' },
    state: UPLOAD.waiting,
    progress: 0,
    attempts: 0,
    ...o,
});
const blob = () => new Blob([new Uint8Array(300 * 1024).fill(9)], { type: 'video/mp4' });

beforeEach(() => {
    backend = memoryBackend();
    lib = createVmsLibrary({ backend, channelName: `t-${Math.random()}` });
    lib.setOwner('seller:1');
    srv = servers();
    up = createUploader({ library: lib, send: srv.send, now: () => NOW, locks: {}, head: async () => srv.headOk ?? false });
    up.attach(srv.post);
});

describe('library', () => {
    test('re-recording an order keeps only the new video', async () => {
        const first = await lib.save(video({ name: 'first' }), blob());
        await lib.save(video({ orderId: '999', name: 'other' }), blob());
        const second = await lib.save(video({ name: 'second' }), blob());
        assert.equal(lib.list().length, 2);
        assert.equal(lib.byOrder('1234').key, second.key);
        assert.equal(backend._files.has(first.key), false); // old file deleted
        assert.equal(backend._files.has(second.key), true);
    });

    test('the list survives a reload; a cut-off upload is sent again', async () => {
        await lib.save(video({ state: UPLOAD.uploading, progress: 0.5 }), blob());
        const again = createVmsLibrary({ backend, channelName: `t-${Math.random()}` });
        again.setOwner('seller:1');
        await again.load();
        const back = again.byOrder('1234');
        assert.equal(back.state, UPLOAD.waiting);
        assert.equal(back.cdnId, CDN_ID);
        assert.equal(back.ticket.token, 'tok-1');
    });

    test('an entry whose file was cleared by the browser drops out', async () => {
        const v = await lib.save(video(), blob());
        backend._files.delete(v.key);
        await lib.load({ force: true });
        assert.deepEqual(lib.list(), []);
    });

    test('many updates at once never break the store', async () => {
        const v = await lib.save(video(), blob());
        await Promise.all(Array.from({ length: 40 }, (_, i) => lib.update(v.key, (e) => ({ ...e, attempts: i }))));
        await lib.load({ force: true });
        assert.equal(lib.byOrder('1234').attempts, 39);
    });

    test('an old upload never overwrites a newer recording', async () => {
        const old = await lib.save(video({ name: 'old' }), blob());
        await lib.save(video({ name: 'new' }), blob());
        await lib.update(old.key, (e) => ({ ...e, state: UPLOAD.done }));
        assert.equal(lib.byOrder('1234').state, UPLOAD.waiting);
    });

    test('another account on the same browser sees none of the videos', async () => {
        await lib.save(video(), blob());
        lib.setOwner('seller:2');
        assert.deepEqual(lib.list(), []);
        assert.equal(lib.byOrder('1234'), null);
        await lib.save(video({ name: 'theirs' }), blob()); // same order id, other account
        lib.setOwner('seller:1');
        assert.equal(lib.list().length, 1); // not replaced by the other account's video
    });
});

describe('upload to the CDN', () => {
    test('sends the file with the order token; stores the CDN url', async () => {
        await lib.save(video(), blob());
        await up.uploadPending();
        const v = lib.byOrder('1234');
        assert.equal(v.state, UPLOAD.done);
        assert.equal(v.url, `https://cdn.aajteq.com/vms/${CDN_ID}`);
        assert.equal(v.progress, 1);
        const req = srv.sends[0];
        assert.equal(srv.sends.length, 1);
        assert.equal(req.url, 'https://cdn.aajteq.com/vms/upload');
        assert.equal(req.token, 'tok-1');
        assert.equal(req.filename, CDN_ID);
        assert.deepEqual(req.fields, { id: CDN_ID, kind: 'packing', duration_ms: '42000', recorded_at: '2026-12-29T07:00:00.000Z' });
    });

    test('once the CDN has it, the browser copy is deleted and it plays from the CDN', async () => {
        const v = await lib.save(video(), blob());
        await up.uploadPending();
        const done = lib.byOrder('1234');
        assert.equal(done.local, false);
        assert.ok(playsFromCdn(done));
        assert.equal(backend._files.has(v.key), false);
        assert.deepEqual(uploadLook(done), ['Uploaded', 'success']);
        // survives a reload without its file
        await lib.load({ force: true });
        assert.equal(lib.byOrder('1234').url, `https://cdn.aajteq.com/vms/${CDN_ID}`);
    });

    test('202 processing: the browser copy stays until the CDN serves the video', async () => {
        srv.cdn.push([202, { status: true, data: { status: true, video: { id: CDN_ID, url: `https://cdn.aajteq.com/vms/${CDN_ID}`, processing: true } } }]);
        const v = await lib.save(video(), blob());
        await up.uploadPending();
        assert.equal(lib.byOrder('1234').local, true);
        assert.deepEqual(uploadLook(lib.byOrder('1234')), ['Processing on the CDN', 'info']);
        assert.equal(backend._files.has(v.key), true);
        srv.headOk = true;
        await up.uploadPending();
        assert.equal(lib.byOrder('1234').local, false);
        assert.equal(backend._files.has(v.key), false);
        assert.equal(srv.sends.length, 1); // not sent again
    });

    test('expired token: renewed from sales/order once, then sent', async () => {
        srv.cdn.push([401, { status: true, message: 'Upload token expired', error_code: 'token_expired', data: { status: false, message: 'Upload token expired' } }]);
        await lib.save(video(), blob());
        await up.uploadPending();
        assert.equal(lib.byOrder('1234').state, UPLOAD.done);
        assert.equal(srv.sends.length, 2);
        assert.equal(srv.sends[1].token, 'fresh-1');
        // the renewal is the packing request with vms: true
        assert.deepEqual(srv.posts, [{ path: '/seller/sales/order', body: { order_id: '1234', vms: true } }]);
    });

    test('a token about to expire is renewed before sending', async () => {
        await lib.save(video({ ticket: { url: 'https://cdn.aajteq.com/vms/upload', token: 'old', expires_at: '2026-12-29T08:01:00.000Z' } }), blob());
        await up.uploadPending();
        assert.equal(srv.sends.length, 1);
        assert.equal(srv.sends[0].token, 'fresh-1');
        assert.equal(lib.byOrder('1234').state, UPLOAD.done);
    });

    test('no CDN id from the server: kept in this browser only', async () => {
        await lib.save(video({ cdnId: null }), blob());
        await up.uploadPending();
        assert.equal(lib.byOrder('1234').state, UPLOAD.unavailable);
        assert.equal(srv.sends.length, 0);
    });

    test('a WebM recording is never sent (the CDN takes MP4 / MOV only)', async () => {
        await lib.save(video({ mime: 'video/webm' }), blob());
        await up.uploadPending();
        assert.equal(lib.byOrder('1234').state, UPLOAD.unavailable);
        assert.equal(srv.sends.length, 0);
    });

    test('a failure is tried once per run, then again on the next', async () => {
        srv.cdn.push([500, { status: false, data: { status: false, message: 'Processing failed' } }]);
        srv.cdn.push([500, { status: false, data: { status: false, message: 'Processing failed' } }]);
        await lib.save(video(), blob());
        await up.uploadPending();
        let v = lib.byOrder('1234');
        assert.equal(v.state, UPLOAD.failed);
        assert.equal(v.attempts, 1);
        assert.equal(v.error, 'Processing failed');
        await up.uploadPending();
        v = lib.byOrder('1234');
        assert.equal(v.attempts, 2);
        await up.uploadPending(); // CDN works again
        assert.equal(lib.byOrder('1234').state, UPLOAD.done);
        assert.equal(srv.sends.length, 3);
    });

    test('a network error fails without throwing', async () => {
        up = createUploader({ library: lib, send: async () => ({ status: 0, body: '', network: true }), now: () => NOW, locks: {} });
        await lib.save(video(), blob());
        await up.uploadPending();
        const v = lib.byOrder('1234');
        assert.equal(v.state, UPLOAD.failed);
        assert.match(v.error, /Network problem/);
    });

    test('a re-recorded order uploads to the same CDN id', async () => {
        await lib.save(video({ name: 'first' }), blob());
        await up.uploadPending();
        await lib.save(video({ name: 'second' }), blob());
        await up.uploadPending();
        assert.equal(srv.sends.length, 2);
        assert.ok(srv.sends.every((r) => r.fields.id === CDN_ID));
        assert.equal(lib.list().length, 1);
        assert.equal(lib.list()[0].state, UPLOAD.done);
    });
});

describe('order lookup', () => {
    test('Order ID scan sends vms: true; AWB scan sends tracking_id only', async () => {
        await lookupScan(srv.post, { code: '1234', scannedAt: new Date() });
        await lookupScan(srv.post, { code: '1490800012345', scannedAt: new Date() });
        assert.deepEqual(srv.posts[0].body, { order_id: '1234', vms: true });
        assert.deepEqual(srv.posts[1].body, { tracking_id: '1490800012345' });
    });

    test('the CDN id, start time and upload token are read', async () => {
        const r = await lookupScan(srv.post, { code: '1234', scannedAt: new Date() });
        const info = scanInfo(r);
        assert.equal(info.vmsCdnId, CDN_ID);
        assert.equal(info.vmsStarted.toISOString(), '2026-12-29T06:55:18.245Z');
        assert.equal(info.vmsUpload.token, 'fresh-1');
        assert.equal(info.orderId, '1234');
        assert.equal(info.trackingId, '1490800012345');
    });

    test('an AWB lookup answered with another order is refused', async () => {
        const r = await lookupScan(srv.post, { code: 'XX999', scannedAt: new Date() });
        assert.equal(r.order, undefined);
        assert.match(r.error, /No order found for AWB XX999/);
    });

    test('a server error is shown, never thrown', async () => {
        const r = await lookupScan(async () => ({ ok: false, httpStatus: 403, data: { status: false, message: 'Not your order.' } }), { code: '55', scannedAt: new Date() });
        assert.equal(r.error, 'Not your order.');
    });

    test('the video clock runs from the server start time', () => {
        const server = new Date('2026-12-29T06:55:18.000Z');
        const rec = new Date('2026-12-29T12:30:00.000Z');
        const now = new Date(rec.getTime() + 75000);
        assert.equal(overlayClock(server, rec, now).getTime(), server.getTime() + 75000);
        // older server without vms_started: the computer's clock
        assert.equal(overlayClock(null, rec, now).getTime(), now.getTime());
    });
});

describe('scan rules', () => {
    const start = (code, order) => createSession({ code, order }, new Date(0));
    const order = { id: 1234, tracking_id: '1490800012345' };

    test('Order ID vs AWB codes', () => {
        assert.ok(isOrderIdCode('1234'));
        assert.ok(isOrderIdCode('#ORD-1234'));
        assert.ok(!isOrderIdCode('1490800012345'));
        assert.ok(!isOrderIdCode('AB12345'));
    });

    test('started with the Order ID: the AWB finishes, the Order ID again is a repeat', () => {
        const s = start('1234', order);
        assert.equal(s.finishLabel, 'AWB');
        assert.equal(s.match('1234', new Date(60000)), MATCH_REPEAT);
        assert.equal(s.match('1490800012345', new Date(60000)), MATCH_FINISH);
        assert.equal(s.match('#ORD-1234', new Date(60000)), MATCH_REPEAT);
        assert.equal(s.match('777', new Date(60000)), MATCH_OTHER);
    });

    test('started with the AWB: the Order ID finishes', () => {
        const s = start('1490800012345', order);
        assert.equal(s.finishLabel, 'Order ID');
        assert.equal(s.match('1490800012345', new Date(60000)), MATCH_REPEAT);
        assert.equal(s.match('#ORD-1234', new Date(60000)), MATCH_FINISH);
    });

    test('no AWB yet: the Order ID finishes, but not as a double scan', () => {
        const s = start('1234', { id: 1234 });
        assert.equal(s.finishLabel, 'Order ID');
        assert.equal(s.match('1234', new Date(1000)), MATCH_REPEAT); // within 3 s
        assert.equal(s.match('1234', new Date(5000)), MATCH_FINISH);
    });

    test('file name has order, AWB and time', () => {
        assert.equal(videoFileName('1234', '1490800012345', new Date(2026, 11, 29, 12, 5, 9)), 'VMS_1234_1490800012345_20261229_120509.mp4');
        assert.equal(videoFileName('1234', null, new Date(2026, 11, 29, 0, 0, 0), 'webm'), 'VMS_1234_20261229_000000.webm');
    });

    test('clock label like the burned-in clock', () => {
        assert.equal(clockLabel(new Date(2026, 11, 29, 12, 25, 18)), '29 Dec 2026, 12:25:18 PM');
        assert.equal(clockLabel(new Date(2026, 11, 29, 0, 5, 1)), '29 Dec 2026, 12:05:01 AM');
    });
});

describe('scanner capture', () => {
    const keys = (cap, text, target = { tagName: 'BODY' }) => [...text].map((k) => cap.handleKey({ key: k, target }));
    const manual = () => {
        let pending = null;
        return { setTimer: (fn) => { pending = fn; return 1; }, clearTimer: () => { pending = null; }, fire: () => pending?.() };
    };

    test('a code ended with Enter is one scan', () => {
        const got = [];
        const t = manual();
        const cap = createScanCapture((c) => got.push(c), t);
        keys(cap, '1490800012345');
        assert.equal(cap.handleKey({ key: 'Enter', target: {} }), true);
        assert.deepEqual(got, ['1490800012345']);
    });

    test('a scanner without a suffix ends the code after a pause', () => {
        const got = [];
        const t = manual();
        const cap = createScanCapture((c) => got.push(c), t);
        keys(cap, '1234');
        t.fire();
        assert.deepEqual(got, ['1234']);
    });

    test('typing in a text field, shortcuts and short presses are left alone', () => {
        const got = [];
        const t = manual();
        const cap = createScanCapture((c) => got.push(c), t);
        assert.deepEqual(keys(cap, '1234', { tagName: 'INPUT' }), [false, false, false, false]);
        assert.equal(cap.handleKey({ key: 'c', ctrlKey: true, target: {} }), false);
        assert.equal(cap.handleKey({ key: 'Enter', target: {} }), false); // nothing buffered: Enter still works
        assert.equal(cap.handleKey({ key: ' ', target: {} }), false); // Space still presses a button
        keys(cap, 'ab');
        cap.handleKey({ key: 'Enter', target: {} });
        assert.deepEqual(got, []);
    });

    test('laptops: the camera dropdown or zoom slider keeps the focus, the scan still counts', () => {
        const got = [];
        const cap = createScanCapture((c) => got.push(c), manual());
        assert.deepEqual(keys(cap, '1234', { tagName: 'SELECT' }), [true, true, true, true]);
        cap.handleKey({ key: 'Enter', target: { tagName: 'SELECT' } });
        keys(cap, '5678', { tagName: 'INPUT', type: 'range' });
        cap.handleKey({ key: 'Enter', target: { tagName: 'INPUT', type: 'range' } });
        assert.deepEqual(got, ['1234', '5678']);
    });

    test('laptops: keypad digits with NumLock off, an input language, AltGr', () => {
        assert.equal(keyChar({ key: 'End', code: 'Numpad1' }), '1');
        assert.equal(keyChar({ key: 'Insert', code: 'Numpad0' }), '0');
        assert.equal(keyChar({ key: 'Process', code: 'KeyA', shiftKey: true }), 'A');
        assert.equal(keyChar({ key: 'Process', code: 'Digit7' }), '7');
        assert.equal(keyChar({ key: 'ArrowDown', code: 'ArrowDown' }), '');
        const got = [];
        const cap = createScanCapture((c) => got.push(c), manual());
        for (const code of ['Numpad1', 'Numpad2', 'Numpad3']) cap.handleKey({ key: 'End', code, target: {} });
        cap.handleKey({ key: '-', ctrlKey: true, altKey: true, getModifierState: (m) => m === 'AltGraph', target: {} });
        cap.handleKey({ key: 'Enter', code: 'NumpadEnter', target: {} });
        assert.deepEqual(got, ['123-']);
    });

    test('USB-COM scanners: codes end with CR and/or LF, split across reads', () => {
        const got = [];
        const feed = createLineSplitter((c) => got.push(c));
        feed('14908000');
        feed('12345\r\n12');
        feed('34\n\r\nab\r');
        assert.deepEqual(got, ['1490800012345', '1234']);
    });
});

describe('RTO videos', () => {
    test('the RTO lookup sends rto: true (never vms); details sends neither', async () => {
        await lookupScan(srv.post, { code: '1234', scannedAt: new Date() }, { kind: KIND_RTO });
        await lookupScan(srv.post, { code: '1490800012345', scannedAt: new Date() }, { kind: KIND_RTO });
        await lookupScan(srv.post, { code: '1234', scannedAt: new Date() }, { details: true });
        assert.deepEqual(srv.posts.map((p) => p.body), [
            { order_id: '1234', rto: true },
            { tracking_id: '1490800012345', rto: true },
            { order_id: '1234' },
        ]);
    });

    test('an order keeps one packing and one RTO video', async () => {
        await lib.save(video({ name: 'pack' }), blob());
        await lib.save(video({ name: 'rto1', kind: KIND_RTO, cdnId: RTO_ID }), blob());
        const rto2 = await lib.save(video({ name: 'rto2', kind: KIND_RTO, cdnId: RTO_ID }), blob());
        assert.equal(lib.list().length, 2);
        assert.equal(lib.byOrder('1234', KIND_RTO).key, rto2.key);
        assert.equal(lib.byOrder('1234').kind, 'packing');
        assert.equal(lib.of(KIND_RTO).length, 1);
    });

    test('an RTO video uploads to rto_vms with kind rto, and renews with rto: true', async () => {
        srv.cdn.push([401, { error_code: 'token_expired', data: { status: false, message: 'Upload token expired' } }]);
        await lib.save(video({ kind: KIND_RTO, cdnId: RTO_ID, ticket: { url: 'https://cdn.aajteq.com/rto_vms/upload', token: 'r-1', expires_at: '2099-01-01T00:00:00.000Z' } }), blob());
        await up.uploadPending();
        const v = lib.byOrder('1234', KIND_RTO);
        assert.equal(v.state, UPLOAD.done);
        assert.equal(v.url, `https://cdn.aajteq.com/rto_vms/${RTO_ID}`);
        assert.equal(srv.sends[0].fields.kind, 'rto');
        assert.equal(srv.sends[0].url, 'https://cdn.aajteq.com/rto_vms/upload');
        assert.deepEqual(srv.posts, [{ path: '/seller/sales/order', body: { order_id: '1234', rto: true } }]);
        assert.equal(srv.sends[1].token, 'rto-1');
    });

    test('RTO session: either barcode finishes it, but not straight after the start', () => {
        const s = createSession({ code: '1234', order: { id: 1234, tracking_id: '1490800012345' } }, new Date(0), KIND_RTO);
        assert.equal(s.finishLabel, 'AWB or Order ID');
        assert.equal(s.match('1234', new Date(1000)), MATCH_REPEAT);
        assert.equal(s.match('1234', new Date(5000)), MATCH_FINISH);
        assert.equal(s.match('1490800012345', new Date(5000)), MATCH_FINISH);
        assert.equal(s.match('777', new Date(5000)), MATCH_OTHER);
    });

    test('RTO file names start with RTO_', () => {
        assert.equal(videoFileName('1234', null, new Date(2026, 11, 30, 9, 0, 0), 'mp4', KIND_RTO), 'RTO_1234_20261230_090000.mp4');
    });
});

describe('uploaded videos from the server', () => {
    const row = (o = {}) => ({ kind: 'packing', order_id: 1234, tracking_id: '1490800012345', cdn_id: CDN_ID, url: `https://cdn.aajteq.com/vms/${CDN_ID}`, uploaded_at: '2026-12-29T07:01:00.000Z', duration_ms: 61000, size: 3000, product: { title: 'Lamp' }, customer: { name: 'Anand' }, ...o });

    test('a server row becomes a CDN-only entry', () => {
        const v = fromRemote(row({ kind: 'rto', cdn_id: RTO_ID, url: undefined }), 'seller:1');
        assert.equal(v.kind, KIND_RTO);
        assert.equal(v.orderId, '1234');
        assert.equal(v.url, `https://cdn.aajteq.com/rto_vms/${RTO_ID}`);
        assert.equal(v.local, false);
        assert.equal(v.state, UPLOAD.done);
        assert.equal(v.customerName, 'Anand');
    });

    test('merged into the list; a waiting re-recording here is kept', async () => {
        await lib.mergeRemote([fromRemote(row({ order_id: 55 }), 'seller:1')]);
        await lib.save(video({ name: 'new' }), blob()); // order 1234, waiting
        await lib.mergeRemote([fromRemote(row(), 'seller:1')]);
        assert.equal(lib.byOrder('55').local, false);
        assert.equal(lib.byOrder('1234').state, UPLOAD.waiting);
        // survives a reload (no file needed)
        await lib.load({ force: true });
        assert.equal(lib.list().length, 2);
    });

    test('the list request asks for kind rto; rows of the other kind are dropped', async () => {
        const posts = [];
        const post = async (path, body) => {
            posts.push({ path, body });
            return { ok: true, httpStatus: 200, data: { status: true, videos: [row({ kind: 'rto', cdn_id: RTO_ID }), row({ order_id: 9 })], total_pages: 3 } };
        };
        const r = await remotePage(post, 2, { kind: KIND_RTO, owner: 'seller:1' });
        assert.deepEqual(posts[0], { path: '/seller/vms/list', body: { page: 2, page_size: 20, kind: 'rto' } });
        assert.equal(r.videos.length, 1);
        assert.equal(r.videos[0].kind, KIND_RTO);
        assert.equal(r.totalPages, 3);
    });

    test('a server without the list answers null (this browser only)', async () => {
        const r = await remotePage(async () => ({ ok: false, httpStatus: 404, data: { message: 'Request failed (404).' } }), 1);
        assert.equal(r, null);
    });
});

describe('scan report', () => {
    test('reads qty, amount, payment, district and state; never phone or address', () => {
        const info = scanInfo({
            code: '1234',
            order: {
                id: 1234, quantity: 2, sold_price: 799, payment_type: 'cod', status: 'processing',
                product: { title: 'Lamp', sku: 'LMP-1' },
                customer: { name: 'Anand', district: 'Ernakulam', state: 'Kerala', phone: '999', address: 'x' },
                vms_url: 'https://cdn.aajteq.com/vms/a.mp4',
            },
        });
        assert.equal(info.quantity, 2);
        assert.equal(info.amount, 799);
        assert.equal(info.paymentType, 'COD');
        assert.equal(info.place, 'Ernakulam, Kerala');
        assert.equal(info.sku, 'LMP-1');
        assert.equal(info.status, 'processing');
        assert.ok(!('phone' in info) && !('address' in info));
    });
});
