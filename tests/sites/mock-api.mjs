// In-memory stand-in for api.aajteq.com, for the browser tests (tests/e2e). Implements only what the seller
// website and the Website Studio call. Designs go through the REAL server sanitiser
// (../server-aajteq/api/seller/storefront/site-schema.js) when that repo is next to this one.
//
//   node tests/mock-api.mjs            (port 4100; PORT=… to change)
// Test helpers: GET /__state (what was saved / published), POST /__reset
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
let sanitize = (c) => ({ ok: true, config: c });
let problemsOf = () => [];
try {
  const schema = require(path.join(here, '../../../server-aajteq/api/seller/storefront/site-schema.js'));
  sanitize = schema.sanitize_site_config;
  problemsOf = schema.site_publish_problems;
} catch { /* sanitiser not available: store as sent */ }

const PORT = Number(process.env.PORT || 4100);
const TOKEN = 'test-auth-token';
const IMG = (n) => `https://images.test/p${n}.webp`;

function fresh() {
  const products = Array.from({ length: 10 }, (_, i) => ({
    id: 101 + i,
    title: ['Steel water bottle', 'Cotton bedsheet', 'Ceramic mug set', 'LED desk lamp', 'Kitchen knife set', 'Yoga mat', 'Wall clock', 'Storage basket', 'Table runner', 'Scented candle'][i],
    image: IMG(i + 1),
    images: [IMG(i + 1)],
    category: i % 3 === 0 ? 'Home & Kitchen' : i % 3 === 1 ? 'Fitness' : 'Gifts Novelties',
    price: 999 + i * 100,
    discount: 400,
    prepaid_rate: 549 + i * 50,
    cod_rate: 579 + i * 50,
    quantity: i === 4 ? 0 : 10,
    isAvailable: 'active',
    createdAt: new Date(Date.UTC(2026, 11, 20 - i)).toISOString(),
  }));
  return {
    seller: { seller_id: 7, sub_dom: 'zailiopvtltd', name: 'Zailio Pvt Ltd', logo: '', banner: 'https://images.test/banner.webp', bio: 'Useful things for every home, delivered across India.' },
    draft: null, revision: 0, published: null, version: 0, published_at: null, versions: [], saves: [], visits: 0,
    products,
  };
}
let S = fresh();

const previewToken = () => `7.${S.revision}.${'x'.repeat(32)}`;
const categories = () => {
  const m = new Map();
  S.products.filter((p) => p.quantity > 0).forEach((p) => m.set(p.category, (m.get(p.category) || 0) + 1));
  return [...m.entries()].map(([name, count]) => ({ name, count }));
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    ...headers,
  });
  res.end(body === undefined ? '' : JSON.stringify(body));
}
const ok = (res, data, status = 200) => send(res, status, { status: true, data: { status: true, ...data } });
const fail = (res, message, status = 200, extra = {}) => send(res, status, { status: true, data: { status: false, message, ...extra } });

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks);
  if ((req.headers['content-type'] || '').includes('application/json')) { try { return JSON.parse(raw.toString() || '{}'); } catch { return {}; } }
  return { raw };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  if (req.method === 'OPTIONS') return send(res, 204);
  const body = req.method === 'POST' ? await readBody(req) : {};
  const authed = req.headers.authorization === `Bearer ${TOKEN}`;
  const p = url.pathname;

  if (p === '/__state') return send(res, 200, S);
  if (p === '/__reset') { S = fresh(); return send(res, 200, { ok: true }); }

  if (p === '/storefront/site' && req.method === 'GET') {
    if (url.searchParams.get('id') !== S.seller.sub_dom && url.searchParams.get('id') !== '7') return fail(res, 'Store not found');
    const preview = url.searchParams.get('preview') === previewToken();
    return ok(res, {
      preview,
      store: { ...S.seller, desc: S.seller.bio, store_url: `${S.seller.sub_dom}.aajteq.com`, products_count: S.products.length },
      config: preview ? S.draft : S.published,
      version: S.version,
      published_at: S.published_at,
      products: S.products.filter((x) => x.quantity > 0 || true),
      categories: categories(),
    });
  }
  if (p === '/storefront/visit') { S.visits += 1; return send(res, 204); }

  if (p.startsWith('/seller/') && !authed) return fail(res, 'Invalid [Auth] [95]');
  if (p === '/seller/login') return ok(res, { session_id: 'sess', store: { name: S.seller.name }, seller: { seller_id: 7, sub_dom: S.seller.sub_dom } });
  if (p === '/seller/storefront/studio') {
    if (body.lite) return ok(res, { store: S.seller });
    return ok(res, { draft: S.draft, revision: S.revision, published: Boolean(S.published), published_engine: S.published?.engine || null, version: S.version, preview_token: previewToken(), store: S.seller, products: S.products, categories: categories() });
  }
  if (p === '/seller/storefront/save') {
    if (body.revision !== S.revision && body.force !== true) return fail(res, 'This design was changed in another window.', 409, { conflict: true, revision: S.revision });
    const v = sanitize(body.config);
    if (!v.ok) return fail(res, v.message);
    S.draft = v.config;
    S.revision += 1;
    S.saves.push({ at: Date.now(), revision: S.revision, config: v.config });
    return ok(res, { revision: S.revision, preview_token: previewToken() });
  }
  if (p === '/seller/storefront/publish') {
    if (!S.draft) return fail(res, 'There is no saved design to publish yet.');
    const problems = problemsOf(S.draft);
    if (problems.length) return fail(res, problems[0], 200, { problems });
    S.version += 1;
    S.published = structuredClone(S.draft);
    S.published_at = new Date().toISOString();
    S.versions.unshift({ version: S.version, published_at: S.published_at, config: structuredClone(S.draft) });
    S.versions = S.versions.slice(0, 10);
    return ok(res, { version: S.version, publishedAt: S.published_at });
  }
  if (p === '/seller/storefront/versions') return ok(res, { versions: S.versions.map((v) => ({ version: v.version, published_at: v.published_at, live: v.version === S.version })) });
  if (p === '/seller/storefront/versions/restore') {
    const v = S.versions.find((x) => x.version === Number(body.version));
    if (!v) return fail(res, 'This version is no longer kept.');
    S.draft = structuredClone(v.config);
    S.revision += 1;
    if (body.publish) { S.version += 1; S.published = structuredClone(v.config); S.published_at = new Date().toISOString(); S.versions.unshift({ version: S.version, published_at: S.published_at, config: structuredClone(v.config) }); }
    return ok(res, { draft: S.draft, revision: S.revision, preview_token: previewToken(), ...(body.publish ? { version: S.version } : {}) });
  }
  if (p === '/api/get_url') {
    if (!authed) return send(res, 403, { message: 'Internal server error' });
    return send(res, 200, { url: `https://images.test/upload-${Date.now()}.webp` });
  }
  return send(res, 404, { message: 'Not found' });
});

server.listen(PORT, '127.0.0.1', () => console.log(`mock api on http://127.0.0.1:${PORT}`));
