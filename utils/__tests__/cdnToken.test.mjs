// Run: node --test 'utils/__tests__/*.test.mjs'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCdnToken, REFRESH_BEFORE_SECONDS } from '../cdnToken.js';

const now = () => Math.floor(Date.now() / 1000);
const cdnWith = (secondsLeft, token = 'tok-old') => ({
    token, base_url: 'https://cdn.example', active_until: now() + secondsLeft,
    scope: ['reel:upload'], limits: { max_video_bytes: 209715200, max_uploads_per_hour: 30 },
});

// fake fetch: counts calls, answers after a short delay
function fakeFetch(answer) {
    const calls = [];
    const fn = async (url, init) => {
        calls.push({ url, init });
        await new Promise((r) => setTimeout(r, 20));
        if (answer instanceof Error) throw answer;
        const { status = 200, body } = typeof answer === 'function' ? answer() : answer;
        return { ok: status >= 200 && status < 300, status, json: async () => body };
    };
    fn.calls = calls;
    return fn;
}

const make = (initial, fetchImpl, extra = {}) => createCdnToken({
    initial, auth: 'AUTH', getSession: () => 'SESSION', fetchImpl, serverUrl: 'https://api.example', ...extra,
});

test('get() with plenty of time left makes no request', async () => {
    const f = fakeFetch({ body: {} });
    const t = make(cdnWith(3600), f);
    const c = await t.get();
    assert.equal(c.token, 'tok-old');
    assert.equal(f.calls.length, 0);
});

test('5 parallel get() with 100 s left → exactly ONE /seller/cdn-token call', async () => {
    const f = fakeFetch({ body: { status: true, data: { status: true, cdn: cdnWith(3600, 'tok-new') } } });
    const t = make(cdnWith(100), f);
    const results = await Promise.all([t.get(), t.get(), t.get(), t.get(), t.get()]);
    assert.equal(f.calls.length, 1);
    assert.ok(results.every((c) => c.token === 'tok-new'));
    assert.equal(f.calls[0].url, 'https://api.example/seller/cdn-token');
    assert.equal(f.calls[0].init.headers.Authorization, 'Bearer AUTH');
    assert.deepEqual(JSON.parse(f.calls[0].init.body), { session_id: 'SESSION' });
    assert.ok(t.secondsLeft() > REFRESH_BEFORE_SECONDS);
});

test('no cdn (feature off) → get() returns null, no request', async () => {
    const f = fakeFetch({ body: {} });
    const t = make(null, f);
    assert.equal(await t.get(), null);
    assert.equal(f.calls.length, 0);
});

test('401 on refresh → onRevoked called, token cleared', async () => {
    let revoked = 0;
    const f = fakeFetch({ status: 401, body: { status: true, data: { status: false, message: 'x' } } });
    const t = make(cdnWith(10), f, { onRevoked: () => { revoked++; } });
    assert.equal(await t.get(), null);
    assert.equal(revoked, 1);
    assert.equal(t.peek(), null);
});

test('code "seller_blocked" → onRevoked', async () => {
    let revoked = 0;
    const f = fakeFetch({ status: 200, body: { status: true, data: { status: false, code: 'seller_blocked' } } });
    const t = make(cdnWith(10), f, { onRevoked: () => { revoked++; } });
    assert.equal(await t.refresh(), null);
    assert.equal(revoked, 1);
});

test('503 or data.cdn null → feature off, null stored, onChange(null)', async () => {
    const changes = [];
    const t1 = make(cdnWith(10), fakeFetch({ status: 503, body: {} }), { onChange: (c) => changes.push(c) });
    assert.equal(await t1.refresh(), null);
    const t2 = make(cdnWith(10), fakeFetch({ body: { status: true, data: { status: true, cdn: null } } }));
    assert.equal(await t2.refresh(), null);
    assert.deepEqual(changes, [null]);
});

test('network error keeps a still-valid token, throws when expired (no token in the message)', async () => {
    const t1 = make(cdnWith(100), fakeFetch(new TypeError('fetch failed')));
    assert.equal((await t1.get()).token, 'tok-old');
    const t2 = make(cdnWith(-5, 'secret-token'), fakeFetch(new TypeError('fetch failed')));
    await assert.rejects(t2.get(), (e) => e.code === 'refresh_failed' && !e.message.includes('secret-token'));
});

test('after a refresh settles, a later refresh makes a new call', async () => {
    const f = fakeFetch({ body: { status: true, data: { status: true, cdn: cdnWith(3600, 'tok-new') } } });
    const t = make(cdnWith(100), f);
    await t.refresh();
    await t.refresh();
    assert.equal(f.calls.length, 2);
});

test('clear() forgets the token', async () => {
    const t = make(cdnWith(3600), fakeFetch({ body: {} }));
    t.clear();
    assert.equal(t.peek(), null);
    assert.equal(await t.get(), null);
});
