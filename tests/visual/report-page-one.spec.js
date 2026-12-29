// ABOUTME: Print check of the calculation report (PRO-164): page 1 of every recorded case and
// ABOUTME: tool example fits one A4 page in Chromium, and the appendix starts on page 2.
'use strict';

// The blocking check is the layout budget in tests/js/mcp-report.test.js, which runs without a
// browser. This spec measures the real print layout in the Playwright container of the visual job.
const { test, expect } = require('@playwright/test');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { renderReport } = require('../../scripts/mcp-report');
const { asLocalResult } = require('../../scripts/mcp/report-code');
const { cases } = require('../js/fixtures/mcp-golden');

const PAGE_MM = 297 - 12 - 13; // A4 less the report's top and bottom page margins
const TEXT_WIDTH_PX = Math.round((210 - 28) / 25.4 * 96);

function saved(name, args) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const reply = createHandler({ env: {} })({ method: 'POST', headers: { 'content-type': 'application/json' }, body });
  return asLocalResult(JSON.parse(reply.body).result.structuredContent, args);
}

test('page 1 of every report fits one A4 page and the appendix starts on page 2', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'Print layout does not depend on the screen viewport.');
  test.setTimeout(120_000);
  await page.setViewportSize({ width: TEXT_WIDTH_PX, height: 1000 });
  await page.emulateMedia({ media: 'print' });
  const list = cases.filter(c => c.outcome).map(c => [c.tool, c.arguments])
    .concat(TOOLS.map(t => [t.name, t.example]));
  const over = [];
  for (const [name, args] of list) {
    await page.setContent(renderReport(JSON.stringify(saved(name, args))));
    const { height, breaks } = await page.evaluate(() => ({
      height: document.querySelector('article.page-one').getBoundingClientRect().height * 25.4 / 96,
      breaks: getComputedStyle(document.querySelector('article.appendix')).breakBefore,
    }));
    if (height > PAGE_MM) over.push(`${name}: ${height.toFixed(1)} mm`);
    expect(breaks).toBe('page');
  }
  expect(over).toEqual([]);
});
