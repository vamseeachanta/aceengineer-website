// Render Figure 1 of the BP Gulf of America article as a 1080 x 1350 PNG for its post.
// Usage: node scripts/render_bp_gulf_image.js
// Needs Playwright (a dev dependency) and an installed Chrome.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const page = path.join(root, 'content/blog/bp-gulf-of-america-value-five-platforms-two-hubs.html');
const out = path.join(root, '.planning/dhc1/packages/2027-BP-GULF/post.png');

(async () => {
  const html = fs.readFileSync(page, 'utf8');
  const css = html.match(/<style>\n#ae-bp-gulf-value[\s\S]*?<\/style>/)[0];
  const svg = html.match(/<svg class="info"[\s\S]*?<\/svg>/)[0];
  const browser = await chromium.launch({ channel: 'chrome' });
  const tab = await browser.newPage({ viewport: { width: 360, height: 450 }, deviceScaleFactor: 3 });
  await tab.setContent(`<!doctype html><meta charset="utf-8">${css}<style>html,body{margin:0}
#ae-bp-gulf-value{width:360px;height:450px;margin:0;padding:0}#ae-bp-gulf-value svg.info{border:0;width:360px;height:426px}
.foot{height:24px;padding:0 12px;display:flex;justify-content:space-between;align-items:center;background:#0b3d5c;color:#fff;font:600 11px "Segoe UI",Helvetica,Arial,sans-serif}</style>
<div id="ae-bp-gulf-value">${svg}<div class="foot"><span>AceEngineer</span><span>Public data. Not investment advice.</span></div></div>`);
  await tab.screenshot({ path: out });
  await browser.close();
})();
