'use strict';

const { test, expect } = require('@playwright/test');

test('the newsletter edition preserves headings, shared chrome and a mobile layout', async ({ page }) => {
  await page.goto('/newsletter/issue-001-energy-street/');
  await expect(page).toHaveTitle('The Deckhand Chronicles: Energy Street, Issue 1');
  await expect(page.locator('h1')).toHaveText('The Deckhand Chronicles');
  await expect(page.locator('nav.navbar')).toBeVisible();
  await expect(page.locator('body > footer.footer-section')).toBeVisible();
  await expect(page.locator('#newsletter-edition a')).toHaveCount(10);
  const structure = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map(node => node.id);
    return { uniqueIds: new Set(ids).size === ids.length,
      fits: document.documentElement.scrollWidth <= window.innerWidth };
  });
  expect(structure).toEqual({ uniqueIds: true, fits: true });
});

test('the superseded route redirects to the current edition', async ({ page }) => {
  await page.goto('/newsletter/issue-001/');
  await expect(page).toHaveURL(/\/newsletter\/issue-001-energy-street\/$/);
  await expect(page.locator('h1')).toHaveText('The Deckhand Chronicles');
});

test('the model comparison table keeps its last column readable', async ({ page }) => {
  await page.goto('/newsletter/topics/why-the-model-you-use-matters/');
  const table = page.getByRole('table', { name: /^Table 1\./ });
  const lastColumn = table.getByRole('columnheader', { name: 'Source', exact: true });
  const viewportWidth = page.viewportSize().width;
  const documentWidth = () => page.evaluate(() => document.documentElement.scrollWidth);

  await table.getByRole('columnheader').first().scrollIntoViewIfNeeded();
  expect(await documentWidth()).toBeLessThanOrEqual(viewportWidth);
  if (viewportWidth < 768) {
    await expect(table).toHaveCSS('overflow-x', 'auto');
    const dimensions = await table.evaluate(node => [node.clientWidth, node.scrollWidth]);
    expect(dimensions[1]).toBeGreaterThan(dimensions[0]);
    const before = await lastColumn.boundingBox();
    expect(before.x + before.width).toBeGreaterThan(viewportWidth);
    await table.evaluate(node => { node.scrollLeft = node.scrollWidth; });
    expect(await table.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  } else {
    await expect(table).toHaveCSS('display', 'table');
  }
  await expect(lastColumn).toBeInViewport({ ratio: 1 });
  expect(await documentWidth()).toBeLessThanOrEqual(viewportWidth);
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
});
