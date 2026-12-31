// ABOUTME: Visual-regression baselines for the representative page set (issue #101).
// ABOUTME: Viewport-height page shots plus targeted element shots — deliberately not
// ABOUTME: full-page, to bound committed PNG weight and localise failures.
'use strict';

const { test, expect } = require('@playwright/test');
const { changedFiles, selectShot } = require('./selection');
const changes = changedFiles();

// Shared-chrome element shots. A broken nav or footer partial then fails once per page
// with a small readable diff, instead of showing up as a shifted full-page image.
//
// The standalone drilldown has its own footer and omits the site nav.
// The selector covers both its footer and the shared partial.
const NAV = { name: 'nav', selector: 'nav.navbar' };
const FOOTER = { name: 'footer', selector: 'body > footer' };
const servicePages = require('js-yaml').load(require('fs').readFileSync('brand/copy.yaml', 'utf8')).home.services;

// Thirteen pages: six service destinations and seven representative site pages.
const PAGES = [
  ...servicePages.map(service => ({
    id: service.page.split('/').pop().replace('.html', ''),
    path: '/' + service.page,
    why: 'received outputs and service detail',
    elements: [NAV, FOOTER, { name: 'detail', selector: 'main > .container' }],
  })),
  {
    id: 'home',
    path: '/index.html',
    why: 'the reposition target',
    elements: [NAV, FOOTER, { name: 'hero', selector: 'main section:first-of-type' }],
  },
  {
    id: 'capabilities-index',
    path: '/capabilities/index.html',
    why: 'the browse surface #99 takes 5 -> 57',
    elements: [
      NAV,
      FOOTER,
      // Was `main section.hero-section` until #109 replaced the dark marketing hero
      // with a light theme hero matching the homepage. Positional now, like `home`.
      { name: 'hero', selector: 'main section:first-of-type' },
      // Capture the section heading along with the capability grid.
      { name: 'card-grid', selector: 'main section:nth-of-type(2)' },
    ],
  },
  {
    id: 'capability-detail',
    path: '/capabilities/field-explorer.html',
    why: 'HF-hydrated detail page; catches #83 regressions',
    elements: [NAV, FOOTER],
  },
  {
    id: 'capability-drilldown',
    path: '/capabilities/dc-drilldown.html',
    why: 'drilldown layout, structurally unlike the detail page',
    // No nav on this page today — see the note above NAV/FOOTER.
    elements: [FOOTER],
  },
  {
    id: 'report',
    path: '/reports/sloshing/validation.html',
    why: 'report page; the one backing: release capability',
    elements: [NAV, FOOTER],
  },
  {
    id: 'not-found',
    // A missing URL, not /404.html directly — this is what a visitor actually hits,
    // and it proves the 404 page is served with a 404 rather than just existing.
    path: '/no-such-page-visual-regression',
    why: 'minimal chrome; isolates nav/footer partial breakage',
    elements: [NAV, FOOTER],
  },
  {
    // Keep the existing snapshot filename. The shared footer is checked in theme.test.js.
    id: 'no-footer-page',
    path: '/energy.html',
    why: 'energy page navigation and main content placement',
    elements: [NAV],
  },
];

// Kill the two things that make screenshots flaky without telling you why.
async function settle(page) {
  // 1. Web fonts: a shot taken mid-swap catches fallback metrics.
  await page.evaluate(() => document.fonts && document.fonts.ready);
  // 2. Lazy images below the fold never resolve if we never scroll, but scrolling
  //    changes the viewport shot — so force eager loading in place instead.
  await page.evaluate(() => {
    document.querySelectorAll('img[loading="lazy"]').forEach((img) => {
      img.loading = 'eager';
    });
  });
  await page.waitForLoadState('networkidle');
}

for (const p of PAGES) {
  test.describe(`${p.id} — ${p.why}`, () => {
    function screenshot(title, name, check) {
      const selected = selectShot(changes, p, name);
      if (!selected) return;
      test(title, async ({ page }, info) => {
        test.skip(!selected(info.project.name));
        const res = await page.goto(p.path);
        // Exercise the real missing URL rather than requesting 404.html directly.
        const expected = p.id === 'not-found' ? 404 : 200;
        expect(res.status(), `${p.path} should return ${expected}`).toBe(expected);
        await settle(page);
        await check(page, `${name}.png`);
      });
    }

    screenshot('viewport', p.id, async (page, png) => {
      // Viewport-height, not fullPage: bounded PNG weight (#101 decision B).
      await expect(page).toHaveScreenshot(png);
    });

    for (const el of p.elements) {
      screenshot(`element: ${el.name}`, `${p.id}-${el.name}`, async (page, png) => {
        const locator = page.locator(el.selector).first();
        await expect(
          locator,
          `${p.path} is missing ${el.name} (${el.selector}) — that is itself the regression`
        ).toBeVisible();
        await expect(locator).toHaveScreenshot(png);
      });
    }
  });
}
