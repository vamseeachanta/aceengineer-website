const { test, expect } = require('@playwright/test');

test('the standards hero, CTA and footer keep light text on navy', async ({ page }) => {
  await page.goto('/standards/api-579-fitness-for-service.html');
  const light = await page.evaluate(() => getComputedStyle(document.querySelector('.hero-section')).color);
  expect(light).toBe('rgb(255, 255, 255)');
  for (const selector of ['.section-eyebrow', '.section-eyebrow a', '.hero-title',
    '.hero-description', '.cta-section h2', '.footer-section h2']) {
    await expect(page.locator(selector).first()).toHaveCSS('color', light);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
});

test('the capability grid and title resize together', async ({ page }) => {
  await page.goto('/capabilities/');
  let lastSize = 0;
  for (const [width, columns] of [[375, 1], [800, 2], [1280, 3]]) {
    await page.setViewportSize({ width, height: 800 });
    const firstRow = await page.locator('.capability-card').evaluateAll(cards =>
      cards.filter(card => card.getBoundingClientRect().top === cards[0].getBoundingClientRect().top).length);
    expect(firstRow).toBe(columns);
    const size = await page.locator('main h1').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    expect(size).toBeGreaterThan(lastSize);
    lastSize = size;
  }
});
