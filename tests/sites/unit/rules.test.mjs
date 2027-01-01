import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveLink, safeImage } from '../../../lib/links.js';
import { slimProduct } from '../../../lib/products.js';
import { normalizeConfig, defaultConfig } from '../../../lib/schema.js';
import { convertLegacy } from '../../../lib/legacy.js';

test('links: unsafe dropped, paths go to aajteq.com, anchors stay', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//evil.com', 'vbscript:x', 'blob:x', 'file:///etc']) assert.equal(resolveLink(bad), null);
  assert.equal(resolveLink('/offers').href, 'https://aajteq.com/offers');
  assert.equal(resolveLink('#faq').kind, 'anchor');
  assert.equal(resolveLink('https://example.com').newTab, true);
  assert.equal(resolveLink('https://aajteq.com/x').newTab, false);
  assert.equal(safeImage('data:image/png;base64,AA'), '');
  assert.equal(safeImage('http://x.com/a.png'), '');
});

test('price: prepaid_rate is the customer price, MRP = price', () => {
  const p = slimProduct({ id: 1, title: 'x', price: 999, discount: 400, prepaid_rate: 549, isAvailable: 'active', quantity: 0, image: ['https://i/a.webp'] });
  assert.equal(p.price, 549);
  assert.equal(p.mrp, 999);
  assert.equal(p.in_stock, false);
});

test('normalise drops unknown section types; old designs convert', () => {
  const c = normalizeConfig({ engine: 'seller-site-v1', sections: [{ id: 'a', type: 'liquid' }, { id: 'b', type: 'faq', settings: {} }] });
  assert.deepEqual(c.sections.map((s) => s.type), ['faq']);
  const old = convertLegacy({ version: 1, sections: [], brand: { name: 'Old', whatsapp: '919876543210' }, theme: { primary: '#ff0000' } }, { sub: 'x' });
  assert.equal(old.engine, 'seller-site-v1');
  assert.equal(old.brand.name, 'Old');
  assert.equal(old.theme.colors.primary, '#ff0000');
  assert.equal(defaultConfig({ name: 'S', sub: 'x' }).sections[0].type, 'hero');
});
