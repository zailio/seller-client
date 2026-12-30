// Run: node --test 'utils/__tests__/*.test.mjs'
// resolveRoute decides which dashboard addresses are real screens (200) and which are a 404.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveRoute, buildPath } from '../../app/_dashboard/route.js';

const NAV = ['dashboard', 'orders', 'wallet', 'profile'];

test('home and real screens resolve', () => {
    assert.deepEqual(resolveRoute([], NAV), { view: 'dashboard', sub: '' });
    assert.deepEqual(resolveRoute(undefined, NAV), { view: 'dashboard', sub: '' });
    assert.deepEqual(resolveRoute(['orders'], NAV), { view: 'orders', sub: '' });
    assert.deepEqual(resolveRoute(['Orders', 'Confirmed'], NAV), { view: 'orders', sub: 'confirmed' });
    assert.deepEqual(resolveRoute(['notifications', 'orders'], NAV), { view: 'notifications', sub: 'orders' });
});

test('unknown addresses are null (404)', () => {
    assert.equal(resolveRoute(['terms-of-service'], NAV), null);
    assert.equal(resolveRoute(['seller-form'], NAV), null);
    assert.equal(resolveRoute(['orders', 'a', 'b'], NAV), null);
    assert.equal(resolveRoute(['orders', '<script>'], NAV), null);
    assert.equal(resolveRoute(['orders', 'a b'], NAV), null);
    assert.equal(resolveRoute(['vms'], NAV), null, 'a screen outside this role\'s menu');
});

test('canonical paths', () => {
    assert.equal(buildPath('', resolveRoute([], NAV), NAV), '/');
    assert.equal(buildPath('', resolveRoute(['dashboard'], NAV), NAV), '/');
    assert.equal(buildPath('', resolveRoute(['orders', 'confirmed'], NAV), NAV), '/orders/confirmed');
    assert.equal(buildPath('/seller', resolveRoute([], NAV), NAV), '/seller');
});
