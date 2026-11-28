/** @jest-environment jsdom */
'use strict';

// Independent test definition: two synthetic rows (2020, 2) and (2021, 5).
// The increase is 5 - 2 = 3 events; the test limit 4 lies between the rows.
// These inputs are not observed data and must never appear in a built page.
const fs = require('fs');
const path = require('path');
const fixture = require('./fixtures/data-chart.json');
const chart = require('../../assets/js/data-chart');
const { validateCsv, loadChartBundles, renderChart, expandCharts } = require('../../scripts/data-charts');
const fresh = () => JSON.parse(JSON.stringify(fixture));

test('one quantity maps exactly to one x variable, without recalculation', () => {
  const { traces, layout } = chart.plotSpec(fixture);
  expect(traces).toHaveLength(1);
  expect(traces[0].x).toEqual([2020, 2021]);
  expect(traces[0].y).toEqual([2, 5]);
  expect(layout.yaxis.title.text).toBe('Synthetic count (events)');
  expect(layout.xaxis.title.text).toBe('Calendar year (year)');
  expect(traces[0].customdata[1]).toEqual(['events', 2021, fixture.source.name]);
  expect(traces[0].hovertemplate).toContain('%{y}');
  expect(traces[0].hovertemplate).toContain('%{customdata[0]}');
  expect(traces[0].hovertemplate).toContain('%{customdata[2]}');
});

test('limits are horizontal and carry their supplied citation', () => {
  const { layout } = chart.plotSpec(fixture);
  expect(layout.shapes[0]).toMatchObject({ y0: 4, y1: 4, xref: 'paper', x0: 0, x1: 1 });
  expect(layout.shapes[0].line.dash).toBe('dash');
  expect(layout.annotations[0].text).toContain(fixture.limits[0].citation);
  const data = fresh(); data.limits = [];
  expect(chart.plotSpec(data).layout.shapes).toEqual([]);
});

test.each(['unit', 'headline', 'quantity', 'text_alternative', 'id', 'csv'])('rejects missing %s', key => {
  const data = fresh(); delete data[key];
  expect(() => chart.validateBundle(data)).toThrow(key);
});

test.each(['name', 'url', 'date', 'date_kind', 'retrieved_at', 'input_sha256'])('rejects missing source.%s', key => {
  const data = fresh(); delete data.source[key];
  expect(() => chart.validateBundle(data)).toThrow(key);
});

test.each([
  data => { data.source = null; },
  data => { data.source.url = 'javascript:alert(1)'; },
  data => { data.source.date = '2021-02-30'; },
  data => { data.source.retrieved_at = 'yesterday'; },
  data => { data.source.retrieved_at = '2022-01-01T00:00:00+02:00'; },
  data => { data.source.retrieved_at = '2022-01-01T24:00:00Z'; },
  data => { data.source.input_sha256 = 'unknown'; },
  data => { data.csv = '../private.csv'; },
  data => { data.series = []; },
  data => { data.series[0].value = null; },
  data => { data.series[0].value = Infinity; },
  data => { data.series[0].year = 'unknown'; },
  data => { data.series[0].x = {}; },
  data => { data.series[1].x = data.series[0].x; },
  data => { delete data.limits[0].citation; },
  data => { data.limits[0].value = NaN; },
  data => { data.x.unit = ''; }
])('rejects malformed contract case %#', mutate => {
  const data = fresh(); mutate(data);
  expect(() => chart.validateBundle(data)).toThrow();
});

const csv = 'x,value,year,unit\r\n2020,2,2020,events\r\n2021,5,2021,events\r\n';
test('paired CSV preserves values, order, years and units', () => {
  expect(() => validateCsv(fixture, csv)).not.toThrow();
  for (const changed of [csv.replace(',5,', ',6,'), csv.replace('events', 'hours'), csv.replace('2021,5,2021', '2021,5,2020'), csv.replace('2020,2,2020,events\r\n', '')]) {
    expect(() => validateCsv(fixture, changed)).toThrow(/CSV/);
  }
});

test.each([
  ['0xDF', 223], ['1e3', 1000], [' 223', 223], ['+223', 223],
  ['223.00000000000000001', 223]
])('rejects CSV value %j even when Number rounds or coerces it to %d', (field, value) => {
  const data = fresh();
  data.series[0].value = value;
  expect(() => validateCsv(data, csv.replace(',2,', `,${field},`))).toThrow(/CSV/);
});

test('years require plain decimals and equivalent decimal values retain the full supported range', () => {
  expect(() => validateCsv(fixture, csv.replace(',2020,events', ',+2020,events'))).toThrow(/CSV/);
  for (const [value, field] of [[223, '223.00'], [-0.0000001, '-0.00000010'], [1e21, '1000000000000000000000']]) {
    const data = fresh();
    data.series[0].value = value;
    expect(() => validateCsv(data, csv.replace(',2,', `,${field},`))).not.toThrow();
  }
});

test('numeric x values also use plain decimal syntax', () => {
  const data = fresh();
  data.series[0].x = 1e-7;
  expect(() => validateCsv(data, csv.replace('2020,2', '1e-7,2'))).toThrow(/CSV/);
  expect(() => validateCsv(data, csv.replace('2020,2', '0.0000001,2'))).not.toThrow();
});

test('CSV supports quoted categories and escaped quotes', () => {
  const data = fresh(); data.series[0].x = 'A, "quoted"';
  expect(() => validateCsv(data, csv.replace('2020,2', '"A, ""quoted""",2'))).not.toThrow();
  expect(() => validateCsv(data, csv.replace('2020,2', '"unclosed,2'))).toThrow(/CSV/);
});

test('furniture includes provenance, CSV, a text alternative and readable table', () => {
  document.body.innerHTML = renderChart(fixture, '/assets/data/charts/synthetic-counts.json');
  expect(document.querySelector('h2').textContent).toBe(fixture.headline);
  expect(document.body.textContent).toContain(fixture.source.retrieved_at);
  expect(document.body.textContent).toContain(fixture.source.date);
  expect(document.querySelector('a[download]').getAttribute('href')).toBe('/assets/data/charts/synthetic-counts.csv');
  expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
  expect(document.querySelector('table').textContent).toContain('events');
  expect(document.querySelector('[data-chart-plot]').hasAttribute('tabindex')).toBe(false);
  expect(document.body.textContent).toContain(fixture.text_alternative);
});

test('source and headline markup are escaped in HTML and Plotly text', () => {
  const data = fresh(); data.headline = '</script><img src=x onerror=alert(1)>';
  data.source.name = '<b>unsafe</b>';
  data.limits[0].citation = '<svg onload=alert(1)>';
  document.body.innerHTML = renderChart(data, '/assets/data/charts/synthetic-counts.json');
  expect(document.querySelector('img, svg, b')).toBeNull();
  expect(JSON.parse(document.querySelector('script[type="application/json"]').textContent)).toEqual(data);
  expect(chart.plotSpec(data).traces[0].customdata[0][2]).toBe('&lt;b&gt;unsafe&lt;/b&gt;');
  expect(chart.plotSpec(data).layout.annotations[0].text).toContain('&lt;svg');
  data.series[0].x = '<b>category</b>'; data.series[1].x = 'other';
  expect(chart.plotSpec(data).traces[0].x[0]).toBe('&lt;b&gt;category&lt;/b&gt;');
});

test('keyboard traversal exposes the same point details and stops at endpoints', async () => {
  document.body.innerHTML = renderChart(fixture, '/assets/data/charts/synthetic-counts.json');
  const root = document.querySelector('[data-chart-bundle]');
  const Plotly = { newPlot: jest.fn().mockResolvedValue(), Fx: { hover: jest.fn() } };
  await chart.render(root, fixture, Plotly);
  const plot = root.querySelector('[data-chart-plot]');
  plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(root.querySelector('[data-chart-status]').textContent).toContain('5 events');
  expect(root.querySelector('[data-chart-status]').textContent).toContain('2021');
  expect(root.querySelector('[data-chart-status]').textContent).toContain(fixture.source.name);
  expect(Plotly.Fx.hover).toHaveBeenLastCalledWith(plot, [{ curveNumber: 0, pointNumber: 1 }]);
  root.querySelector('[data-chart-next]').click();
  expect(Plotly.Fx.hover).toHaveBeenLastCalledWith(plot, [{ curveNumber: 0, pointNumber: 1 }]);
  plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  expect(root.querySelector('[data-chart-status]').textContent).toContain('2 events');
});

test.each(['unavailable', 'rejected'])('keeps the fallback when Plotly is %s', async failure => {
  document.body.innerHTML = renderChart(fixture);
  const root = document.querySelector('[data-chart-bundle]');
  const Plotly = failure === 'unavailable' ? {} : { newPlot: jest.fn().mockRejectedValue(new Error()), Fx: { hover: jest.fn() } };
  await chart.mount(root, { Plotly });
  if (failure === 'rejected') expect(Plotly.newPlot).toHaveBeenCalled();
  expect(root.querySelector('[data-chart-status]').textContent).toContain('Use the table');
  expect(root.querySelector('[data-chart-plot]').hidden).toBe(true);
  expect(root.querySelector('[data-chart-plot]').hasAttribute('tabindex')).toBe(false);
  expect(root.querySelector('[data-chart-help]').hidden).toBe(true);
  expect(root.querySelectorAll('tbody tr')).toHaveLength(2);
});

test.each([
  ['missing', ''],
  ['malformed', '<script type="application/json" data-chart-json>{</script>']
])('hides the legacy keyboard UI when embedded JSON is %s', async (_, embedded) => {
  // The previous renderer marked the instructions only with a chart-specific id.
  document.body.innerHTML = `<section data-chart-bundle="/assets/data/charts/synthetic-counts.json">
    <p id="synthetic-counts-help">Focus the chart and use Left, Right, Home or End to read points.</p>
    <div data-chart-plot tabindex="0" role="img" aria-describedby="synthetic-counts-help"></div>
    <button data-chart-previous hidden>Previous point</button>
    <button data-chart-next hidden>Next point</button>
    <p data-chart-status role="status"></p>${embedded}
  </section>`;
  const root = document.querySelector('[data-chart-bundle]');
  const controls = root.querySelectorAll('button');
  if (embedded) controls.forEach(button => { button.hidden = false; });
  await chart.mount(root);
  const plot = root.querySelector('[data-chart-plot]');
  expect(plot.hidden).toBe(true);
  expect(plot.hasAttribute('tabindex')).toBe(false);
  expect(root.querySelector('#synthetic-counts-help').hidden).toBe(true);
  controls.forEach(button => expect(button.hidden).toBe(true));
  const status = root.querySelector('[data-chart-status]');
  expect(status.hidden).toBe(false);
  expect(status.textContent).toContain('Use the table and Download CSV');
});

test('mount plots the embedded values without a bundle request', async () => {
  document.body.innerHTML = renderChart(fixture);
  const root = document.querySelector('[data-chart-bundle]');
  const newPlot = jest.fn().mockResolvedValue();
  const originalFetch = window.fetch;
  window.fetch = jest.fn();
  try {
    await chart.mount(root, { Plotly: { newPlot, Fx: { hover: jest.fn() } } });
    expect(window.fetch).not.toHaveBeenCalled();
    expect(newPlot.mock.calls[0][1][0].y).toEqual(fixture.series.map(row => row.value));
  } finally {
    window.fetch = originalFetch;
  }
});

test('plot focus and keyboard instructions wait for successful initialization', async () => {
  document.body.innerHTML = renderChart(fixture);
  const root = document.querySelector('[data-chart-bundle]');
  const plot = root.querySelector('[data-chart-plot]');
  const help = root.querySelector('[data-chart-help]');
  let finish;
  const pendingPlot = new Promise(resolve => { finish = resolve; });
  const rendering = chart.render(root, fixture, { newPlot: () => pendingPlot, Fx: { hover: jest.fn() } });
  expect(plot.hidden).toBe(true);
  expect(plot.hasAttribute('tabindex')).toBe(false);
  expect(help.hidden).toBe(true);
  finish();
  await rendering;
  expect(plot.hidden).toBe(false);
  expect(plot.tabIndex).toBe(0);
  expect(help.hidden).toBe(false);
  expect(root.getAttribute('data-chart-ready')).toBe('true');
  expect(root.querySelector('[data-chart-next]').hidden).toBe(false);
});

test('built page embeds the table rows and text alternative in the same bundle', () => {
  const page = new DOMParser().parseFromString(fs.readFileSync('dist/data/_example/index.html', 'utf8'), 'text/html');
  const root = page.querySelector('[data-chart-bundle]');
  const bundle = JSON.parse(root.querySelector('script[type="application/json"]').textContent);
  const rows = Array.from(root.querySelectorAll('tbody tr'), tr => Array.from(tr.cells, td => td.textContent));
  expect(rows).toEqual(bundle.series.map(({ x, value, year }) => [x, value, year].map(String)));
  expect(root.querySelector('[id$="-alternative"]').textContent).toBe(bundle.text_alternative);
});

test('built fallback shows the source, download and table and hides the keyboard UI', () => {
  const page = new DOMParser().parseFromString(fs.readFileSync('dist/data/_example/index.html', 'utf8'), 'text/html');
  const root = page.querySelector('[data-chart-bundle]');
  for (const selector of ['table', 'a[download]', 'a[href^="https://"]']) {
    expect(root.querySelector(selector).closest('[hidden]')).toBeNull();
  }
  expect(root.querySelector('[data-chart-plot]').hidden).toBe(true);
  expect(root.querySelector('[data-chart-plot]').hasAttribute('tabindex')).toBe(false);
  expect(root.querySelector('[id$="-help"]').hidden).toBe(true);
});

test('pages without a chart retain their exact markup', async () => {
  const html = '<!DOCTYPE html><INPUT disabled><p>Existing page</p>';
  expect(await expandCharts(html, new Map())).toBe(html);
});

test('build expands only registered local bundles and rejects duplicate chart IDs', async () => {
  const bundles = new Map([['/assets/data/charts/synthetic-counts.json', fixture]]);
  const html = '<data-chart src="/assets/data/charts/synthetic-counts.json"></data-chart>';
  expect(await expandCharts(html, bundles)).toContain('<table');
  await expect(expandCharts('<data-chart src="https://example.org/x.json"></data-chart>', bundles)).rejects.toThrow();
  await expect(expandCharts(html + html, bundles)).rejects.toThrow(/duplicate/i);
});

test('committed sample matches the cited BSEE calendar-year cards', () => {
  // BSEE, Offshore Incident Statistics, 2023 CY and 2024 CY, Injuries cards.
  // Independently transcribed: 203 and 223 injuries; subtraction: 223 - 203 = 20.
  // The cards state no geographic scope; this is not an exposure rate.
  const bundles = loadChartBundles();
  const data = bundles.get('/assets/data/charts/bsee-injuries.json');
  expect(data.series).toEqual([{ x: 2023, value: 203, year: 2023 }, { x: 2024, value: 223, year: 2024 }]);
  expect(data.source).toMatchObject({
    retrieved_at: '2026-11-28T18:18:03Z',
    input_sha256: 'e9241e56facffd022f3d99c3188e664da3dd963b86f988130650f5c85ff3c067'
  });
  expect(data.source).not.toHaveProperty('snapshot');
  const snapshotPath = 'data/sources/bsee/offshore-incident-statistics-2026-11-28T181803Z.html';
  const snapshot = new DOMParser().parseFromString(fs.readFileSync(snapshotPath, 'utf8'), 'text/html');
  for (const { year, value } of data.series) {
    const button = Array.from(snapshot.querySelectorAll('button[aria-controls]')).find(el => el.textContent.trim() === `${year} CY`);
    const panel = snapshot.getElementById(button.getAttribute('aria-controls'));
    const card = Array.from(panel.querySelectorAll('h4')).find(el => el.textContent.trim() === 'Injuries');
    expect(card.nextElementSibling.textContent.trim()).toBe(String(value));
  }
  expect(fs.existsSync('dist/data/sources')).toBe(false);
  expect(data.source.date_kind).toBe('reporting-period-end');
  expect(data.limits).toEqual([]);
  expect(fs.readFileSync(path.join(__dirname, '../../content/data/_example/index.html'), 'utf8')).not.toContain('synthetic-counts');
});
