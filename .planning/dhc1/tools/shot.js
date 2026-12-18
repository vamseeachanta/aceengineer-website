// Screenshot an HTML file at an exact 1280 x 720 viewport with system Chrome.
// Usage: NODE_PATH=<website node_modules> node shot.js <in.html> <out.png>
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  await page.goto('file://' + require('path').resolve(process.argv[2]));
  await page.screenshot({ path: process.argv[3] });
  await browser.close();
})();
