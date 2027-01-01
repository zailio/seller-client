import { test, expect } from '@playwright/test';
import { offline, reset, SUB } from './helpers';

test.beforeEach(async ({ request }) => { await reset(request); });

test('default website from store info: hero, categories, products linking to aajteq.com', async ({ page }) => {
  await offline(page);
  await page.goto(`/s/${SUB}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Welcome to Zailio Pvt Ltd' })).toBeVisible();
  await expect(page).toHaveTitle('Zailio Pvt Ltd – Shop on AajTeq');
  // never published -> not indexable
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  const card = page.locator('a[href="https://aajteq.com/product/101"]');
  await expect(card).toContainText('Steel water bottle');
  await expect(card).toContainText('₹549'); // prepaid_rate, not `discount`
  await expect(card).toContainText('₹999'); // MRP
  await expect(card).toContainText('45% off');
  await expect(card).toContainText('View product');
  await expect(page.locator('a[href="https://aajteq.com/product/105"]')).toContainText('Sold out');
  const cat = page.locator('a[href^="https://aajteq.com/store-info/zailiopvtltd?category=Home"]');
  await expect(cat.locator('img')).toHaveAttribute('src', 'https://aajteq.com/categories/home_kitchen.webp');
  await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
  expect(await page.locator('[data-edit]').count()).toBe(0); // no editing markup on the public site
});

test('phone width: no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await offline(page);
  await page.goto(`/s/${SUB}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible();
});

test('404 in the store theme with links home and to all products', async ({ page }) => {
  await offline(page);
  const res = await page.goto(`/s/${SUB}/does-not-exist`);
  expect(res.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'This page does not exist' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'All products on AajTeq' })).toHaveAttribute('href', `https://aajteq.com/store-info/${SUB}`);
  await expect(page.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', `/s/${SUB}`);
});

test('studio without login cookies explains where to open it', async ({ page }) => {
  await page.goto('/studio');
  await expect(page.getByRole('heading', { name: 'Open the Website Studio from your seller dashboard' })).toBeVisible();
});
