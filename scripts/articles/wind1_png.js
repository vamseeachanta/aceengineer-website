// Render the standalone SVGs at their intrinsic sharing size, without a web server.
const { chromium } = require('@playwright/test');
const { pathToFileURL } = require('node:url');

async function render(paths) {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 2000 } });
    for (const path of paths) {
      await page.goto(pathToFileURL(path).href);
      await page.locator('svg').screenshot({ path: path.replace(/\.svg$/, '.png') });
    }
  } finally {
    await browser.close();
  }
}

render(process.argv.slice(2)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
