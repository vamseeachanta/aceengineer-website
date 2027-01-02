'use strict';

const { test, expect } = require('@playwright/test');

const sample = '/data/_article-parts/';

test('tabbing and hovering give the same tooltip as the page, including after a scroll', async ({ page }) => {
  await page.goto(sample);
  const marks = page.locator('[data-ap-tip]:visible');
  const tip = page.getByRole('tooltip');
  // Three ranges, three dates, six bubbles, eighteen readings and three parts.
  await expect(marks).toHaveCount(33);
  const expected = await marks.evaluateAll(nodes => nodes.map(n =>
    (document.getElementById(n.getAttribute('aria-labelledby')) || n).textContent.trim().replace(/\s+/g, ' ')));
  for (const [i, label] of expected.entries()) {
    await page.keyboard.press('Tab');
    // The history selector, annual list and appendix link are also tab stops.
    while (await page.locator(':focus:is(input, summary, a)').count()) await page.keyboard.press('Tab');
    await expect(marks.nth(i)).toBeFocused();
    await expect(tip).toHaveText(label);
    await expect(tip).toBeInViewport({ ratio: 1 });
  }
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await page.locator('.ap-worked').hover();
  await expect(tip).toHaveText('4 East Basin · Basin, 2024 · 48 L/s · Worked case');
});

test.describe('static article', () => {
  test.use({ javaScriptEnabled: false });
  test('lists, window selection, links and printed appendix work without JavaScript', async ({ page }) => {
    await page.goto(sample);
    for (const kind of ['range', 'timeline', 'bubble', 'schematic', 'series']) {
      await expect(page.locator(`.ap-${kind} li`).first()).toBeVisible();
    }
    await expect(page.locator('.ap-history label strong')).toHaveText(['37.78 L/s', '42.67 L/s', '46 L/s']);
    await page.locator('.ap-history input:checked').focus();
    for (const n of [20, 10, 5]) {
      if (n !== 20) await page.keyboard.press('ArrowRight');
      await expect(page.locator('.ap-window:visible')).toHaveCount(1);
      const panel = page.locator(`.ap-w${n}`);
      await expect(panel).toBeVisible();
      const years = panel.locator('.ap-axis span');
      await expect(years.last()).toHaveText('2025');
      expect((await years.last().boundingBox()).height).toBeLessThan(30);
      await panel.locator('summary').click();
      await expect(panel.locator('li:visible')).toHaveCount(n);
      await page.locator('.ap-history input:checked').focus();
    }
    await expect(page.locator('.ap-series [aria-current="page"]')).toContainText('This part');
    for (const link of await page.locator('.ap-series a').all()) {
      const href = await link.getAttribute('href');
      await link.press('Enter');
      await expect(page.locator(href)).toBeInViewport();
    }
    const body = page.locator('.ap-appendix p');
    await expect(body).toBeHidden();
    await page.locator('a[href="#appendix-a"]').press('Enter');
    await expect(body).toBeVisible();
    await page.locator('.ap-appendix summary').press('Space');
    await expect(body).toBeHidden();
    await page.emulateMedia({ media: 'print' });
    await expect(body).toBeVisible();
  });
});

test('text fits and has 4.5 to 1 contrast with redundant cues for colour', async ({ page }) => {
  await page.goto(sample);
  await page.locator('.ap-range li').first().focus();
  const result = await page.evaluate(() => {
    function luminance(rgb) {
      const [r, g, b] = rgb.match(/\d+/g).map(v => v / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      return .05 + .2126 * r + .7152 * g + .0722 * b;
    }
    const ratios = [];
    for (const el of document.querySelectorAll('main *, .ap-tip')) {
      if (!el.getClientRects().length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      let surface = el;
      while (surface.parentElement && getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)') surface = surface.parentElement;
      const svg = el.matches('text');
      const ink = luminance(svg ? getComputedStyle(el).fill : getComputedStyle(el).color);
      const paper = luminance(svg ? getComputedStyle(el.previousElementSibling).fill : getComputedStyle(surface).backgroundColor);
      ratios.push(Math.max(ink, paper) / Math.min(ink, paper));
    }
    return { overflow: document.documentElement.scrollWidth - innerWidth, min: Math.min(...ratios), count: ratios.length };
  });
  expect(result.overflow).toBe(0);
  expect(result.count).toBeGreaterThan(40);
  expect(result.min).toBeGreaterThanOrEqual(4.5);
  await expect(page.locator('.ap-w20 .ap-moving')).not.toHaveCSS('stroke-dasharray', 'none');
  expect(await page.locator('.ap-worked').evaluate(e => getComputedStyle(e, '::before').outlineStyle)).toBe('double');
});
