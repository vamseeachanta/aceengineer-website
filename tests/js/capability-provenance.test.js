const fs = require('fs');
const path = require('path');
const { loadRegistry } = require('../../scripts/validate-capabilities');
const { hydrateRegistry } = require('../../scripts/hf-fetch');
const { datasetJsonLd } = require('../../scripts/render-capabilities');
const {
  checkPage, checkDist, dataLiterals, drilldownData, hubChartCheck, SNAPSHOT_DIR,
} = require('../../scripts/check-capability-provenance');

// Issue #103: figures on a capability page come from the registry, not the page source.
const dist = path.join(__dirname, '../../dist/capabilities');
const read = page => fs.readFileSync(path.join(dist, page), 'utf8');
const PAGE = 'field-explorer.html';

let registry;
beforeAll(async () => {
  registry = await hydrateRegistry(loadRegistry(), { snapshotDir: SNAPSHOT_DIR });
});
const check = (page, html, extra = {}) => checkPage({ page, html, registry, ...extra });

// Replace that must take effect, so a markup change cannot turn a test into a no-op.
function edit(html, from, to) {
  const out = html.replace(from, () => to);
  expect(out).not.toBe(html);
  return out;
}
const addToMain = (html, block) => edit(html, '</main>', `${block}</main>`);
const numericTable = '<table><tr><th>Year</th><th>Oil</th></tr>' +
  Array.from({ length: 6 }, (_, i) => `<tr><td>${2020 + i}</td><td>${i * 1.5}</td></tr>`).join('') + '</table>';

test('every built capability page passes, with no network access', async () => {
  const realFetch = global.fetch;
  global.fetch = () => { throw new Error('the gate must run offline'); };
  try {
    const { pages, errors } = await checkDist();
    expect(errors).toEqual([]);
    expect(pages).toEqual(expect.arrayContaining([PAGE, 'dc-drilldown.html', 'index.html']));
  } finally {
    global.fetch = realFetch;
  }
});

describe('embedded data fails', () => {
  test.each([PAGE, 'index.html'])('a pasted table on %s', page => {
    expect(check(page, addToMain(read(page), numericTable)))
      .toEqual([expect.stringMatching(/table .* figures that do not match/)]);
  });

  test('counts both the measurement and uncertainty in each cell', () => {
    const rows = [1, 2, 3, 4, 5, 6].map(n => `<tr><td>${100 * n} ± ${n}</td></tr>`);
    expect(check('index.html', `<table>${rows.join('')}</table>`))
      .toEqual([expect.stringMatching(/table .* has 12 figures/)]);
  });

  test('counts figures that a line break separates in a cell', () => {
    const rows = [1, 2, 3, 4, 5, 6].map(n => `<tr><td>${100 * n}<br>${n}</td></tr>`);
    expect(check('index.html', `<table>${rows.join('')}</table>`))
      .toEqual([expect.stringMatching(/table .* has 12 figures/)]);
  });

  test('counts figures in definition lists inside cells', () => {
    const rows = [0, 1, 2, 3, 4, 5].map(i => `<tr><td><dl><dt>${2020 + i}</dt><dd>${100 * (i + 1)}</dd></dl></td></tr>`);
    expect(check('index.html', addToMain(read('index.html'), `<table>${rows.join('')}</table>`)))
      .toEqual([expect.stringMatching(/table .* has 12 figures/)]);
  });

  test('a transform that halves a registered bar fails', () => {
    const svg = read(PAGE).match(/<svg[\s\S]*?<\/svg>/)[0];
    const bar = svg.match(/<rect[^>]*width="460"[^>]*>/)[0];
    const html = edit(read(PAGE), bar, bar.replace('<rect', '<rect transform="translate(80 0) scale(.5 1)"'));
    expect(check(PAGE, html)).toEqual([expect.stringMatching(/chart/)]);
  });

  test.each(['rect', 'circle'])('counts unlabeled SVG marks (%s)', tag => {
    const chart = n => '<svg>' + Array.from({ length: n }, (_, i) => tag === 'rect'
      ? `<rect width="${10 * (i + 1)}" height="8" y="${10 * i}"/>`
      : `<circle cx="${10 * i}" cy="${i}" r="2"/>`).join('') + '</svg>';
    expect(check('index.html', chart(9))).toEqual([]);
    expect(check('index.html', chart(12))).toEqual([expect.stringMatching(/chart with 12 figures/)]);
  });

  test('a page that is not in the registry', () => {
    expect(check('pasted.html', `<main>${numericTable}</main>`)).toHaveLength(1);
  });

  test('one figure changed in a registered table', () => {
    const first = read(PAGE).match(/<td[^>]*>(\d[\d,.]*)<\/td>/);
    const html = edit(read(PAGE), first[0], first[0].replace(`>${first[1]}<`, '>987654321<'));
    expect(check(PAGE, html)).toEqual([expect.stringMatching(/table/)]);
  });

  test('one label changed in a registered chart', () => {
    const svg = read(PAGE).match(/<svg[\s\S]*?<\/svg>/)[0];
    const html = edit(read(PAGE), svg, edit(svg, /<text[^>]*>[^<]*<\/text>/, '<text>Elsewhere</text>'));
    expect(check(PAGE, html)).toEqual([expect.stringMatching(/chart/)]);
  });

  test('a registered chart must keep each country beside its field count', () => {
    const moved = edit(read(PAGE), /y="25"(?=[^>]*>USA<)/, 'y="59"');
    const swapped = edit(moved, /y="59"(?=[^>]*>UK<)/, 'y="25"');
    expect(check(PAGE, swapped)).toEqual([expect.stringMatching(/chart/)]);
  });

  test('relative label offsets cannot swap the country field counts', () => {
    const usa = edit(read(PAGE), /y="25"(?=[^>]*>USA<)/, 'y="25" dy="34"');
    const swapped = edit(usa, /y="59"(?=[^>]*>UK<)/, 'y="59" dy="-34"');
    expect(check(PAGE, swapped)).toEqual([expect.stringMatching(/chart/)]);
  });

  test('a group transform cannot move one country onto the other', () => {
    const wrap = (html, label, dy) => edit(html, new RegExp(`<text[^>]*>${label}</text>`),
      html.match(new RegExp(`<text[^>]*>${label}</text>`))[0].replace(/^/, `<g transform="translate(0 ${dy})">`) + '</g>');
    const plain = s => s.replace(/<g transform="translate\(0 -?34\)">/g, '').replace(/(>(USA|UK)<\/text>)<\/g>/g, '$1');
    const swapped = wrap(wrap(read(PAGE), 'USA', 34), 'UK', -34);
    expect(plain(swapped)).toBe(read(PAGE));
    expect(check(PAGE, swapped)).toEqual([expect.stringMatching(/chart/)]);
  });

  test.each(['NaN,', 'Number.NaN,', 'Infinity,', '-Infinity,', 'Number.POSITIVE_INFINITY,', 'void 0,', '/* Q2 */', '// Q2 2026\n'])('ten observations around %j', gap => {
    const series = end => `<script>const oil=[1,2,3,4,5,${gap}6,7,8,9${end}];</script>`;
    expect(check('index.html', series(''))).toEqual([]);
    expect(check('index.html', series(',10'))).toEqual([expect.stringMatching(/inline script embeds 10 figures/)]);
  });

  test.each([
    ['array', 'const d = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10.5];'],
    ['objects', `const d = [${Array(5).fill('{year: 2020, "oil": -1.5e3}').join(',')}];`],
    ['inside a function', 'function f() { return [1,2,3,4,5,6,7,8,9,10]; }'],
  ])('figures in an inline script: %s', (_, code) => {
    expect(check(PAGE, addToMain(read(PAGE), `<script>${code}</script>`)))
      .toEqual([expect.stringMatching(/inline script embeds/)]);
  });

  test('figures in a JSON data block', () => {
    const block = '<script type="application/json">[1,2,3,4,5,6,7,8,9,10]</script>';
    expect(check(PAGE, addToMain(read(PAGE), block))).toHaveLength(1);
  });

  test.each([
    ['axis', '+100 days', '+200 days'],
    ['accessible description', '+119 days', '+190 days'],
    ['label', '+119 · open', '+118 · open'],
    ['bar length', 'width="357"', 'width="300"'],
    ['development name', '>Buckskin</text>', '>Julia</text>'],
    ['count of the rest', '4 others', '5 others'],
    ['subtraction direction', 'wed − article', 'article − wed'],
  ])('a changed %s in the hand-drawn hub chart', (_, from, to) => {
    const page = 'dc-qaqc-hub.html';
    const extra = { hubChart: hubChartCheck() };
    expect(check(page, read(page), extra)).toEqual([]);
    expect(check(page, edit(read(page), from, to), extra)).toEqual([expect.stringMatching(/chart/)]);
  });

  const HUB = 'dc-qaqc-hub.html';
  const hubCheck = html => check(HUB, html, { hubChart: hubChartCheck() });

  test('a wrong hub scale that takes the chart below ten figures still fails', () => {
    const html = edit(read(HUB), '+100 days', '+200d');
    expect(hubCheck(html)).toEqual([expect.stringMatching(/hub delta chart \(1 found\) does not match/)]);
  });

  test.each([
    ['no hub chart', html => edit(html, 'aria-label="Delta bars:', 'aria-label="Bars:')],
    ['two hub charts', html => edit(html, '</main>', `${html.match(/<svg[^>]*Delta bars[\s\S]*?<\/svg>/)[0]}</main>`)],
  ])('a hub page with %s fails', (_, change) => {
    expect(hubCheck(change(read(HUB)))).toEqual(expect.arrayContaining([expect.stringMatching(/hub delta chart/)]));
  });

  test.each([
    ['dy swaps two developments', html => edit(edit(html, 'y="32">Jack St Malo', 'y="32" dy="24">Jack St Malo'),
      'y="56">Buckskin', 'y="56" dy="-24">Buckskin')],
    ['dx moves the scale label', html => edit(html, 'x="440" y="216"', 'x="440" dx="-150" y="216"')],
    ['a transform scales a bar', html => edit(html, 'width="357"', 'width="357" transform="scale(.5 1)"')],
    ['a group transform moves a name', html => edit(html, '<text x="142" y="32">Jack St Malo</text>',
      '<g transform="translate(0 24)"><text x="142" y="32">Jack St Malo</text></g>')],
    ['a tspan moves a label', html => edit(html, '>+52 · recovered bore<', '><tspan dy="24">+52 · recovered bore</tspan><')],
    ['a style moves a label', html => edit(html, 'x="515" y="32"', 'x="515" y="32" style="transform:translateY(24px)"')],
  ])('the hub chart refuses moved elements: %s', (_, change) => {
    expect(hubCheck(read(HUB))).toEqual([]);
    expect(hubCheck(change(read(HUB)))).toEqual([expect.stringMatching(/hub delta chart/)]);
  });

  test.each([
    ['a delta that is not wed − article', r => ({ ...r, dc_days_article: r.dc_days_article + 1 })],
    ['a null wed total', r => ({ ...r, dc_days_wed: null })],
    ['a missing article total', ({ dc_days_article, ...r }) => r],
    ['a text wed total', r => ({ ...r, dc_days_wed: String(r.dc_days_wed) })],
    ['a boolean article total', r => ({ ...r, dc_days_article: true })],
  ])('the hub chart fails against a snapshot with %s', (_, change) => {
    const page = 'dc-qaqc-hub.html';
    const file = path.join(SNAPSHOT_DIR, 'aceengineer__worldenergydata-explorer__dc_development_summary.json');
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || require('os').tmpdir(), 'hub-'));
    try {
      const write = rows => fs.writeFileSync(path.join(dir, path.basename(file)), JSON.stringify({ ...snapshot, rows }));
      write(snapshot.rows);
      expect(check(page, read(page), { hubChart: hubChartCheck(dir) })).toEqual([]);
      write(snapshot.rows.map(r => (r.development === 'Jack St Malo' ? change(r) : r)));
      expect(check(page, read(page), { hubChart: hubChartCheck(dir) })).toEqual([expect.stringMatching(/chart/)]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('drill-down data that differs from the snapshot', () => {
    const page = 'dc-drilldown.html';
    const sourcedScriptData = drilldownData();
    expect(check(page, read(page), { sourcedScriptData })).toEqual([]);
    const html = edit(read(page), /"drill":\d+/, '"drill":99999');
    expect(check(page, html, { sourcedScriptData })).toEqual([expect.stringMatching(/inline script/)]);
  });
});

test('a small table and ordinary code are not treated as data', () => {
  const small = '<table><tr><th>Limit</th><td>1.0</td></tr></table>';
  const code = '<script>for (let i = 0; i < 10; i++) { draw(i * 2, 3, 4, 5, 6, 7, 8, 9, 10, 11); }</script>';
  expect(check(PAGE, addToMain(read(PAGE), small + code))).toEqual([]);
  expect(dataLiterals('if (a[1]) { b(); } x = [1, [2, 3]];')).toEqual(['[1]', '[1, [2, 3]]']);
});

describe('contentUrl', () => {
  const url = 'https://huggingface.co/datasets/aceengineer/worldenergydata-explorer';
  const withUrl = next => edit(read(PAGE), `"contentUrl": "${url}"`, `"contentUrl": "${next}"`);

  test.each(['index.html', PAGE])('checks a nested Dataset on %s', page => {
    const doc = {
      '@type': 'WebPage',
      mainEntity: {
        '@type': 'Dataset',
        distribution: { '@type': 'DataDownload', contentUrl: 'https://huggingface.co/datasets/aceengineer/no-such-dataset' },
      },
    };
    const html = addToMain(read(page), `<script type="application/ld+json">${JSON.stringify(doc)}</script>`);
    expect(check(page, html)).toEqual([expect.stringMatching(/no-such-dataset is not a dataset/)]);
  });

  test.each([
    ['https://schema.org/Dataset', 'distribution', 'contentUrl'],
    ['http://schema.org/Dataset', 'distribution', 'contentUrl'],
    ['schema:Dataset', 'schema:distribution', 'https://schema.org/contentUrl'],
    [['Thing', 'https://schema.org/Dataset'], 'https://schema.org/distribution', 'contentUrl'],
  ])('checks a nested Dataset typed %j', (type, dist, content) => {
    for (const page of ['index.html', PAGE]) {
      const doc = {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        mainEntity: { '@type': type, [dist]: { '@type': 'DataDownload', [content]: 'https://huggingface.co/datasets/aceengineer/no-such-dataset' } },
      };
      const html = addToMain(read(page), `<script type="application/ld+json">${JSON.stringify(doc)}</script>`);
      expect(check(page, html)).toEqual([expect.stringMatching(/no-such-dataset is not a dataset/)]);
    }
  });

  test('skips a null distribution entry and checks the rest', () => {
    const doc = { '@type': 'WebPage', mainEntity: { '@type': 'Dataset', distribution: [null, { contentUrl: 'https://huggingface.co/datasets/aceengineer/no-such-dataset' }] } };
    const html = addToMain(read('index.html'), `<script type="application/ld+json">${JSON.stringify(doc)}</script>`);
    expect(check('index.html', html)).toEqual([expect.stringMatching(/no-such-dataset is not a dataset/)]);
  });

  test('fails for a dataset that does not exist', () => {
    expect(check(PAGE, withUrl('https://huggingface.co/datasets/aceengineer/no-such-dataset')))
      .toEqual([expect.stringMatching(/not a dataset in config/)]);
  });

  test('fails for another capability\'s dataset', () => {
    expect(check(PAGE, withUrl('https://huggingface.co/datasets/aceengineer/digitalmodel-corrosion')))
      .toEqual([expect.stringMatching(/not this page's dataset/)]);
  });

  test('fails when the registered dataset has no snapshot', () => {
    const ghost = 'aceengineer/no-such-dataset';
    const capabilities = [{ id: 'ghost', status: 'live', hf_dataset: ghost, tables: [{ config: 'a', data: null }] }];
    const html = `<script type="application/ld+json">{"@type":"Dataset","distribution":{"contentUrl":"https://huggingface.co/datasets/${ghost}"}}</script>`;
    expect(checkPage({ page: 'ghost.html', html, registry: { capabilities } }))
      .toEqual([expect.stringMatching(/no snapshot/)]);
  });

  test('is left out for a pending capability whose dataset is not published', () => {
    const cap = { id: 'soon', title: 'Soon', summary: 's', status: 'pending', hf_dataset: 'aceengineer/soon', tables: [{ config: 'a', data: null }] };
    const html = datasetJsonLd(cap);
    expect(html).not.toContain('contentUrl');
    expect(checkPage({ page: 'soon.html', html, registry: { capabilities: [cap] } })).toEqual([]);
  });

  test('fails when a live page declares none', () => {
    expect(check(PAGE, edit(read(PAGE), '"contentUrl"', '"other"')))
      .toEqual([expect.stringMatching(/declares no Dataset/)]);
  });
});
