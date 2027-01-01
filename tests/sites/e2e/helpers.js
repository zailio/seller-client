import { expect } from '@playwright/test';

export const API = 'http://127.0.0.1:4100';
export const SUB = 'zailiopvtltd';
// 1×1 PNG for every remote picture (the tests never touch the network)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export async function offline(page) {
  await page.route(/images\.test|aajteq\.com\/categories/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await page.route(/fonts\.(googleapis|gstatic)\.com|googletagmanager|facebook\.net/, (r) => r.abort());
}

export async function reset(request) {
  await request.post(`${API}/__reset`);
}

export const state = async (request) => (await request.get(`${API}/__state`)).json();

export async function signIn(context) {
  await context.addCookies([
    { name: 'AUTH-T', value: 'test-auth-token', domain: '127.0.0.1', path: '/' },
    { name: 'seller-token', value: 'sess', domain: '127.0.0.1', path: '/' },
  ]);
}

/** Opens the Studio and waits for the preview. */
export async function openStudio(page, context) {
  await signIn(context);
  await offline(page);
  await page.goto('/studio');
  await expect(page.locator('[data-preview] [data-section-id]').first()).toBeVisible();
}

/** Waits until the autosave finished, returns the last saved design. */
export async function saved(page, request) {
  await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'saved', { timeout: 10_000 });
  const s = await state(request);
  return s.draft;
}

export const preview = (page) => page.locator('[data-preview]');
