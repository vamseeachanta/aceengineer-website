'use strict';

const { test, expect } = require('@playwright/test');

const widths = [375, 768, 1024, 1100, 1210, 1219, 1220, 1279, 1280, 1440];
const qualityTargets = ['solutions/', 'case-studies/', 'calculators/', 'platform.html', 'proof.html'];

for (const width of widths) {
  test(`navigation stays compact and every quality target is reachable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/index.html');
    await page.evaluate(() => document.fonts.ready);
    const nav = page.locator('nav.navbar');
    const toggle = nav.getByRole('button', { name: 'Toggle navigation' });
    const measure = () => nav.evaluate(node => {
      const box = node.getBoundingClientRect();
      const links = [...node.querySelectorAll('ul a, summary')].filter(a => a.getClientRects().length);
      const items = [...node.querySelectorAll('.navbar-nav > li')].filter(item => item.getClientRects().length);
      return { height: box.height, rows: new Set(items.map(item => item.getBoundingClientRect().top)).size,
        fits: links.every(a => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }) };
    });
    const closed = await measure();
    console.log(JSON.stringify({ width, ...closed }));
    expect(closed.height).toBeGreaterThanOrEqual(50);
    expect(closed.height).toBeLessThanOrEqual(57);
    expect(closed.rows).toBeLessThanOrEqual(1);
    expect(closed.fits).toBe(true);
    if (width < 1280) {
      await expect(toggle).toBeVisible();
      await expect(nav.locator('summary').first()).toBeHidden();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(nav.locator('#myNavbar')).toHaveClass(/\bin\b/);
    } else {
      await expect(toggle).toBeHidden();
    }
    await nav.locator('summary', { hasText: 'Capabilities' }).press('Enter');
    const services = nav.getByRole('link', { name: 'Services', exact: true });
    await expect(services).toBeVisible();
    await expect(services).toHaveAttribute('href', 'capabilities/');
    for (const target of qualityTargets) {
      const link = nav.locator(`a[href="${target}"]`);
      const group = nav.locator('details').filter({ has: page.locator(`a[href="${target}"]`) });
      if (await group.count() && !(await link.isVisible())) await group.locator('summary').press('Space');
      await expect(link).toBeVisible();
      const footer = page.locator(`footer .footer-links a[href="${target}"]`);
      await expect(link).toHaveText(await footer.textContent());
    }
    expect((await measure()).fits).toBe(true);
    if (width < 1280) {
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(nav.locator('summary').first()).toBeHidden();
      expect((await measure()).height).toBeLessThanOrEqual(57);
    }
  });
}

test('Escape closes a group and restores keyboard focus to its summary', async ({ page }) => {
  await page.goto('/reports/');
  const nav = page.locator('nav.theme-nav');
  const toggle = nav.getByRole('button', { name: 'Toggle navigation' });
  if (await toggle.isVisible()) await toggle.press('Enter');
  const reports = nav.locator('summary', { hasText: 'Reports' });
  await reports.press('Enter');
  await page.keyboard.press('Tab');
  await expect(nav.locator('[aria-current="page"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(reports).toBeFocused();
  await expect(nav.locator('[aria-current="page"]')).toBeHidden();
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('keyboard users can follow both direct and grouped links', async ({ page }) => {
    await page.goto('/');
    const nav = page.locator('nav.theme-nav');
    await expect(nav.locator('.navbar-toggle')).toBeHidden();
    await expect(nav.getByRole('link', { name: 'Calculators' })).toBeVisible();
    await nav.locator('summary', { hasText: 'Reports' }).press('Space');
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('link', { name: 'Engineering reports' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/reports\/$/);
    await expect(nav.locator('[aria-current="page"]')).toHaveText('Engineering reports');
  });
});
