import { test, expect } from '@playwright/test';
import { openStudio, reset, saved, state, preview, offline, SUB, API } from './helpers';

test.beforeEach(async ({ request }) => { await reset(request); });

test('edit a heading by tapping it; one autosave with the change', async ({ page, context, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStudio(page, context);
  // a brand-new store starts from the default design and saves it as the draft
  let draft = await saved(page, request);
  expect(draft.engine).toBe('seller-site-v1');
  const before = (await state(request)).saves.length;

  await preview(page).getByRole('heading', { name: 'Welcome to Zailio Pvt Ltd' }).click();
  const input = page.locator('[data-field="slides.heading"] input');
  await expect(input).toBeFocused();
  await input.fill('Fresh picks for your home');
  await expect(preview(page).getByRole('heading', { name: 'Fresh picks for your home' })).toBeVisible();
  await expect(page.locator('[data-save-state]')).toHaveAttribute('data-save-state', 'dirty');
  draft = await saved(page, request);
  expect(draft.sections[0].settings.slides[0].heading).toBe('Fresh picks for your home');
  // typing the whole heading was ONE request, not one per keystroke
  expect((await state(request)).saves.length).toBe(before + 1);
  // links in the preview never navigate in edit mode
  await preview(page).locator('a[href="https://aajteq.com/product/101"]').click();
  await expect(page).toHaveURL(/\/studio$/);
});

test('add, move, hide and delete a section; undo brings it back', async ({ page, context, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStudio(page, context);
  await saved(page, request);
  const nav = page.locator('aside[aria-label="Sections"]');
  // select the last section, then add an FAQ after it
  await nav.getByRole('button', { name: /^Trust badges/ }).click();
  await nav.getByRole('button', { name: 'Add section' }).click();
  await page.locator('[data-preset="faq"]').click();
  await expect(preview(page).getByRole('heading', { name: 'Frequently asked questions' })).toBeVisible();
  let draft = await saved(page, request);
  expect(draft.sections.map((s) => s.type)).toEqual(['hero', 'categories', 'products', 'trust_badges', 'faq']);
  expect(draft.sections[4].settings.sample).toBe(true);

  // the chip on the selected section: move up, hide
  const chip = preview(page).locator('[data-edit-chip]');
  await chip.getByRole('button', { name: 'Move up' }).click();
  draft = await saved(page, request);
  expect(draft.sections.map((s) => s.type)).toEqual(['hero', 'categories', 'products', 'faq', 'trust_badges']);
  await chip.getByRole('button', { name: 'Hide section' }).click();
  await expect(preview(page).locator('[data-section-type="faq"][data-edit-hidden]')).toBeVisible(); // faded, still editable
  draft = await saved(page, request);
  expect(draft.sections.find((s) => s.type === 'faq').enabled).toBe(false);

  await chip.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete this section?' }).getByRole('button', { name: 'Delete' }).click();
  await expect(preview(page).locator('[data-section-type="faq"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo', exact: true }).first().click();
  await expect(preview(page).locator('[data-section-type="faq"]')).toHaveCount(1);
  draft = await saved(page, request);
  expect(draft.sections.some((s) => s.type === 'faq')).toBe(true);
});

test('spacing mode on desktop: bands, − / + / remove, panel steppers, undo, publish shows it live', async ({ page, context, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStudio(page, context);
  await saved(page, request);
  await page.getByRole('radio', { name: 'Spacing' }).click();
  const products = preview(page).locator('[data-sp-wrap="latest"]');
  await expect(products.locator('[data-sp-band]')).toHaveCount(8);
  // chip is hidden in spacing mode
  await expect(preview(page).locator('[data-edit-chip]')).toHaveCount(0);

  // padding top: "Auto" -> + starts from the real computed value (56px comfortable) -> 64
  const padTop = products.locator('[data-edit-action="sp-pick"][data-sp-side="pad_top"]');
  await padTop.click({ position: { x: 300, y: 10 } });
  const tool = products.locator('[data-sp-tool]');
  await expect(tool).toContainText('Auto');
  await tool.getByRole('button', { name: /More space/ }).click();
  await expect(tool).toContainText('64px');
  await tool.getByRole('button', { name: /More space/ }).click();
  await expect(tool).toContainText('72px');
  let draft = await saved(page, request);
  expect(draft.sections[2].settings.appearance.pad_top).toBe(72);

  // undo merges the quick taps into one step
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(tool).toContainText('Auto');

  // margin below = gap to the next section: a 0 tab; + then remove
  const mb = products.locator('[data-edit-action="sp-pick"][data-sp-side="margin_bottom"]');
  await mb.click();
  const mtool = products.locator('[data-sp-tool]');
  await mtool.getByRole('button', { name: /More space/ }).click();
  await mtool.getByRole('button', { name: /More space/ }).click();
  await mtool.getByRole('button', { name: /More space/ }).click();
  await expect(mtool).toContainText('24px');
  await mtool.getByRole('button', { name: /Remove space/ }).click();
  await expect(mtool).toContainText('0px');
  await page.keyboard.press('Escape');
  await expect(products.locator('[data-sp-tool]')).toHaveCount(0);

  // the panel's steppers
  const panel = page.locator('aside[aria-label="Settings"]');
  await expect(panel.getByRole('heading', { name: /Spacing · Products/ })).toBeVisible();
  const below = panel.locator('[data-field="appearance.margin_bottom"]');
  await below.getByRole('button', { name: 'More Below' }).click();
  await below.getByRole('button', { name: 'More Below' }).click();
  await expect(below.locator('input')).toHaveValue('16');
  const left = panel.locator('[data-field="appearance.pad_left"] input');
  await left.fill('40');
  draft = await saved(page, request);
  expect(draft.sections[2].settings.appearance.margin_bottom).toBe(16);
  expect(draft.sections[2].settings.appearance.pad_left).toBe(40);
  // the band is drawn at its real size
  await expect(products.locator('[data-sp-side="margin_bottom"]')).toHaveCSS('height', '16px');

  // publish -> the public page has the new spacing at once
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.locator('[data-publish-now]').click();
  await expect(page.getByText(/Your website is live/)).toBeVisible();
  const pub = await page.context().newPage();
  await offline(pub);
  await pub.goto(`/s/${SUB}`);
  const sec = pub.locator('section[data-section-id="latest"]');
  await expect(sec).toHaveCSS('margin-bottom', '16px');
  await expect(sec).toHaveCSS('padding-left', '40px');
  await expect(pub.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/); // direct /s/ address is never indexed
});

test('spacing mode on a phone', async ({ page, context, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openStudio(page, context);
  await saved(page, request);
  // the top bar fits at 390px
  const overflow = await page.evaluate(() => document.querySelector('header').scrollWidth - document.querySelector('header').clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Edit your website' }).click();
  await page.getByRole('button', { name: 'Spacing mode' }).click();
  const hero = preview(page).locator('[data-sp-wrap]').first();
  await hero.locator('[data-sp-side="margin_bottom"]').click();
  await hero.locator('[data-sp-tool]').getByRole('button', { name: /More space/ }).click();
  await expect(hero.locator('[data-sp-tool]')).toContainText('8px');
  const draft = await saved(page, request);
  expect(draft.sections[0].settings.appearance.margin_bottom).toBe(8);
  // the hint opens the Spacing editor in a bottom sheet
  await page.getByRole('button', { name: /All spacing of/ }).click();
  await expect(page.locator('aside[aria-label="Settings"] [data-field="appearance.margin_bottom"] input')).toHaveValue('8');
});

test('a save from another window shows the conflict banner', async ({ page, context, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStudio(page, context);
  await saved(page, request);
  const s = await state(request);
  await request.post(`${API}/seller/storefront/save`, { headers: { Authorization: 'Bearer test-auth-token', 'Content-Type': 'application/json' }, data: { config: s.draft, revision: s.revision } });
  await preview(page).getByRole('heading', { name: 'Welcome to Zailio Pvt Ltd' }).click();
  await page.locator('[data-field="slides.heading"] input').fill('Changed here');
  await expect(page.locator('[role="alert"]').filter({ hasText: 'changed in another window' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep mine' }).click();
  const draft = await saved(page, request);
  expect(draft.sections[0].settings.slides[0].heading).toBe('Changed here');
});
