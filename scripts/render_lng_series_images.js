// Render Figure 1 of each LNG series part as a 1080 x 1350 PNG (4:5) for posts.
// Usage: node scripts/render_lng_series_images.js <output folder> [--gray]
// Needs Playwright (a dev dependency) and an installed Chrome. Reads content/blog.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('@playwright/test');

const root = path.resolve(__dirname, '..');
const PARTS = [
  'lng-export-terminals-megaproject-cost-and-constraints',
  'what-an-lng-export-terminal-costs',
  'what-gets-an-lng-terminal-built',
  'where-us-lng-goes-and-what-a-cargo-is-worth',
  'how-many-years-of-exports-pay-back-an-lng-terminal',
];

(async () => {
  const out = path.resolve(process.argv[2]);
  const filter = process.argv.includes('--gray') ? 'html{filter:grayscale(1)}' : '';
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 360, height: 450 }, deviceScaleFactor: 3, colorScheme: 'light' });
  for (const [i, slug] of PARTS.entries()) {
    const html = fs.readFileSync(path.join(root, 'content/blog', `${slug}.html`), 'utf8');
    const css = html.match(/<style>\n#ae-lng-series[\s\S]*?<\/style>/)[0];
    const svg = html.match(/<svg class="chart info"[\s\S]*?<\/svg>/)[0];
    await page.setContent(`<!doctype html><meta charset="utf-8">${css}<style>html,body{margin:0}${filter}
#ae-lng-series{width:360px;height:450px;background:#fff}#ae-lng-series svg.info{border:0;width:360px;height:426px}
.foot{height:24px;padding:0 12px;display:flex;justify-content:space-between;align-items:center;background:#0b3d5c;color:#fff;font:600 11px "Segoe UI",Helvetica,Arial,sans-serif}</style>
<div id="ae-lng-series" data-theme="light">${svg}<div class="foot"><span>AceEngineer</span><span>LNG export terminals, Part ${i + 1} of the series</span></div></div>`);
    await page.screenshot({ path: path.join(out, `part-${i + 1}.png`) });
  }
  await browser.close();
})();
