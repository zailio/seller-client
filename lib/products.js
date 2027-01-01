// Product rows from the API -> the slim shape the website renders.
//   The customer price is prepaid_rate (same as everywhere on AajTeq: ../client lib/seo/product.js
//   sellingPrice = prepaid_rate ?? discount ?? price). `discount` is NOT a customer price. MRP = price.
import { safeImage } from './links';

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

export const sellingPrice = (p) => num(p.prepaid_rate) ?? num(p.discount) ?? num(p.price) ?? 0;

export function isAvailable(p) {
  const active = p.isAvailable === 'active' || p.isAvailable === true;
  const qty = num(p.quantity);
  return active && (qty === null ? true : qty > 0);
}

const firstImage = (img) => {
  const list = Array.isArray(img) ? img : [img];
  // the API pads missing pictures with its fallback image; that is not a product photo
  return list.map((u) => safeImage(u)).find((u) => u && !u.includes('/api/fallback/')) || '';
};

export function slimProduct(p) {
  if (!p || p.id === undefined || p.id === null) return null;
  const price = sellingPrice(p);
  const mrp = num(p.price) ?? price;
  return {
    id: p.id,
    title: String(p.title || '').slice(0, 200),
    image: firstImage(p.images?.length ? p.images : p.image),
    price,
    mrp: mrp > price ? mrp : price,
    in_stock: isAvailable(p),
    category: String(p.category || '').trim(),
    created_at: p.createdAt || p.created_at || null,
  };
}

export const slimProducts = (list) => {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map(slimProduct).filter((p) => p && !seen.has(p.id) && seen.add(p.id));
};

/** [{ name, count }] in order of first appearance (newest products first). */
export function categoriesOf(products) {
  const map = new Map();
  products.forEach((p) => { if (p.category && p.category !== 'not availble') map.set(p.category, (map.get(p.category) || 0) + 1); });
  return [...map.entries()].map(([name, count]) => ({ name, count }));
}

export const percentOff = (price, mrp) => (mrp > price && mrp > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0);
export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Products for a Products section (real data only). */
export function selectProducts(products, settings = {}) {
  const limit = Math.min(24, Math.max(1, Number(settings.limit) || 8));
  let list;
  if (settings.source === 'manual') {
    const by = new Map(products.map((p) => [String(p.id), p]));
    list = (settings.product_ids || []).map((id) => by.get(String(id))).filter(Boolean);
  } else if (settings.source === 'category') {
    const c = String(settings.category || '').toLowerCase().trim();
    list = products.filter((p) => p.category.toLowerCase() === c);
  } else {
    list = [...products].sort((a, b) => (new Date(b.created_at || 0) - new Date(a.created_at || 0)) || (Number(b.id) - Number(a.id)));
  }
  if (settings.sort === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
  if (settings.sort === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
  return list.slice(0, limit);
}
