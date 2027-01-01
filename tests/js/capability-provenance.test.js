const fs = require('fs');
const path = require('path');
const { parseDocument, DomUtils } = require('htmlparser2');
const { loadRegistry } = require('../../scripts/validate-capabilities');
const { hydrateRegistry } = require('../../scripts/hf-fetch');
const { datasetJsonLd } = require('../../scripts/render-capabilities');
const {
  checkPage, checkDist, dataLiterals, drilldownData, hubChartCheck, hubChartMatches, SNAPSHOT_DIR,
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
  const out = html.replace(from, typeof to === 'function' ? to : () => to);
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

  test('counts attached units on each side of a table line break', () => {
    const rows = [1, 2, 3, 4, 5, 6].map(n => `<tr><td>${100 * n}mm<br>${n}mm</td></tr>`);
    const table = cells => check('index.html', addToMain(read('index.html'), `<table>${cells.join('')}</table>`));
    expect(table([...rows.slice(0, 4), '<tr><td>500mm</td></tr>'])).toEqual([]);
    expect(table(rows.slice(0, 5))).toEqual([expect.stringMatching(/table .* has 10 figures/)]);
    expect(table(rows)).toEqual([expect.stringMatching(/table .* has 12 figures/)]);
  });

  test('counts attached units on independently positioned SVG labels', () => {
    const spans = Array.from({ length: 10 }, (_, i) => `<tspan x="${4 + 45 * i}" y="30">${10 + i}mm</tspan>`);
    const chart = n => check('index.html', addToMain(read('index.html'),
      `<svg viewBox="0 0 500 60"><text>${spans.slice(0, n).join('')}</text></svg>`));
    expect(chart(9)).toEqual([]);
    expect(chart(10)).toEqual([expect.stringMatching(/chart with 10 figures/)]);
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

  const MARK = {
    rect: i => `<rect width="${10 * (i + 1)}" height="8" y="${10 * i}"/>`,
    circle: i => `<circle cx="${10 * i}" cy="${i}" r="2"/>`,
    line: i => `<line x1="0" x2="${10 * (i + 1)}" y1="${10 * i}" y2="${10 * i}" stroke-width="8"/>`,
    path: i => `<path d="M0 ${10 * i}h${10 * (i + 1)}v8h-${10 * (i + 1)}z"/>`,
    ellipse: i => `<ellipse cx="${10 * i}" cy="5" rx="${i + 1}" ry="2"/>`,
  };
  test.each(Object.keys(MARK))('counts unlabeled SVG marks (%s)', tag => {
    const chart = n => '<svg>' + Array.from({ length: n }, (_, i) => MARK[tag](i)).join('') + '</svg>';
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

  test.each([
    ['<th scope="col">Structure</th>', '<th scope="col" colspan="2">Structure</th>'],
    ['<td>4-leg jacket</td>', '<td rowspan="2">4-leg jacket</td>'],
  ])('a registered table rejects a span change from %s to %s', (from, to) => {
    const page = 'corrosion-control.html';
    expect(check(page, edit(read(page), from, to))).toEqual([expect.stringMatching(/table .* do not match/)]);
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
    ['SMIL swaps two developments', html => edit(edit(html, '>Jack St Malo</text>', '>Jack St Malo<set attributeName="y" to="56"/></text>'),
      '>Buckskin</text>', '>Buckskin<set attributeName="y" to="32"/></text>')],
    ['SMIL shortens a bar', html => edit(html, /<rect[^>]*width="357"[^>]*\/>/, m => `${m.slice(0, -2)}><set attributeName="width" to="150"/></rect>`)],
    ['animateTransform moves a label', html => edit(html, '>+119 · open</text>',
      '>+119 · open<animateTransform attributeName="transform" type="translate" to="0 24" fill="freeze"/></text>')],
    ['a foreignObject adds a value', html => edit(html, /D&amp;C days<\/text>\s*<\/g>/,
      m => `${m}<foreignObject x="300" y="185" width="200" height="20"><div>+500 days</div></foreignObject>`)],
    ['textLength stretches a label', html => edit(html, 'x="515" y="32"', 'x="515" y="32" textLength="80"')],
    ['a textPath moves a name', html => edit(html, '<text x="142" y="32">Jack St Malo</text>',
      '<path id="r2" d="M 0 56 H 142"/><text x="142" y="32"><textPath href="#r2">Jack St Malo</textPath></text>')],
    ['a third text on a row', html => edit(html, '+119 · open</text>', '+119 · open</text><text x="570" y="32">+219</text>')],
    ['a figure in the open note', html => edit(html, '>+119 · open<', '>+119 · open +219<')],
    ['a figure in a later note', html => edit(html, '>+119 · open<', '>+119 · open, article +219<')],
    ['a figure in a zero note', html => edit(html, '>0 · exact<', '>0 · exact (was +40)<')],
    ['figures in the bore note', html => edit(html, '>+52 · recovered bore<', '>+52 · recovered bore 2,056 vs 2,004<')],
    ['a digit-only note', html => edit(html, '>+24 · recompletion<', '>+24 · 7<')],
    ['Arabic-Indic digits in a note', html => edit(html, '>+119 · open<', '>+119 · open ٢١٩<')],
    ['fullwidth digits in a note', html => edit(html, '>+119 · open<', '>+119 · open ２１９<')],
    ['an empty note', html => edit(html, '>+119 · open<', '>+119 · <')],
    ['a second bar over a row', html => edit(html, /<rect[^>]*width="357"[^>]*\/>/, m => `${m}<rect x="150" y="22" width="450" height="13"/>`)],
    ['a bar on no row', html => edit(html, /<rect[^>]*width="357"[^>]*\/>/, m => `${m}<rect x="150" y="186" width="300" height="13"/>`)],
    ['a line drawn as a bar', html => edit(html, '<line x1="150" y1="14" x2="150" y2="196"/>',
      '<line x1="150" y1="14" x2="150" y2="196"/><line x1="150" y1="28" x2="600" y2="28" stroke-width="13"/>')],
    ['a moved axis line', html => edit(html, 'x1="150" y1="14" x2="150"', 'x1="300" y1="14" x2="300"')],
    ['a NaN bar width', html => edit(html, 'width="357"', 'width="NaN"')],
    ['a missing bar width', html => edit(html, 'width="357" ', '')],
    ['an exponent coordinate', html => edit(html, 'x="515" y="32"', 'x="515" y="3.2e1"')],
    ['a class on a label', html => edit(html, 'x="515" y="32"', 'x="515" y="32" class="shift"')],
    ['the open row called exact', html => edit(html, '>+119 · open<', '>+119 · exact<')],
    ['the open row called resolved', html => edit(html, '>+119 · open<', '>+119 · resolved<')],
    ['swapped open and recompletion notes', html => edit(edit(html, '>+119 · open<', '>+119 · recompletion<'),
      '>+24 · recompletion<', '>+24 · open<')],
    ['a named zero row called open', html => edit(html, '>0 · exact<', '>0 · open<')],
    ['the rest called recovered', html => edit(html, /(y="176"[^>]*>)0 · exact</, (_, t) => `${t}0 · recovered<`)],
    ['an end-anchored scale label', html => edit(html, '<text x="440" y="216">+100 days</text>',
      '</g><g font-family="Courier New" font-size="10" text-anchor="end"><text x="440" y="216">+100 days</text></g>' +
      '<g font-family="ui-monospace, monospace" font-size="10" fill="var(--ink-faint)">')],
    ['a middle-anchored value label', html => edit(html, 'font-size="10.5" font-weight="700"', 'font-size="10.5" font-weight="700" text-anchor="middle"')],
    ['start-anchored names', html => edit(html, 'fill="var(--ink-soft)" text-anchor="end"', 'fill="var(--ink-soft)"')],
  ])('the hub chart refuses %s', (_, change) => {
    expect(hubCheck(read(HUB))).toEqual([]);
    expect(hubCheck(change(read(HUB)))).toEqual([expect.stringMatching(/hub delta chart/)]);
  });

  test.each([
    ['a style transform halves a bar', html => edit(html, /<rect(?=[^>]*width="460")/, '<rect style="transform:translate(80px,0) scale(.5,1)"')],
    ['a set child lengthens a bar', html => edit(html, /<rect[^>]*width="425"[^>]*>/, m => `${m}<set attributeName="width" to="460"/>`)],
    ['style offsets swap two labels', html => edit(edit(html, /(<text[^>]*)(>USA<)/, (_, t, l) => `${t} style="transform:translateY(34px)"${l}`),
      /(<text[^>]*)(>UK<)/, (_, t, l) => `${t} style="transform:translateY(-34px)"${l}`)],
  ])('a registered chart refuses %s', (_, change) => {
    expect(check(PAGE, read(PAGE))).toEqual([]);
    expect(check(PAGE, change(read(PAGE)))).toEqual([expect.stringMatching(/chart/)]);
  });

  test('the scale label in its own start-anchored group still passes', () => {
    const html = edit(read(HUB), '<text x="440" y="216">+100 days</text>',
      '</g><g font-family="Courier New" font-size="10"><text x="440" y="216">+100 days</text></g>' +
      '<g font-family="ui-monospace, monospace" font-size="10" fill="var(--ink-faint)">');
    expect(hubCheck(html)).toEqual([]);
  });

  // Round 7 #1: a note names the current finding, not a word the status keeps as history.
  test.each([
    ['Buckskin called missing entirely', html => edit(html, '>+52 · recovered bore<', '>+52 · missing entirely<')],
    ['Buckskin called was missing', html => edit(html, '>+52 · recovered bore<', '>+52 · was missing entirely<')],
    ['Shenandoah called frozen', html => edit(html, '>+24 · recompletion<', '>+24 · frozen<')],
    ['Jack St Malo called suspect', html => edit(html, '>+119 · open<', '>+119 · suspect<')],
  ])('the hub chart refuses a note that is not the current finding: %s', (_, change) => {
    expect(hubCheck(read(HUB))).toEqual([]);
    expect(hubCheck(change(read(HUB)))).toEqual([expect.stringMatching(/hub delta chart/)]);
  });

  test('a status of "no longer open" does not support the note "open"', () => {
    const { rows } = JSON.parse(fs.readFileSync(path.join(SNAPSHOT_DIR,
      'aceengineer__worldenergydata-explorer__dc_development_summary.json'), 'utf8'));
    const svg = DomUtils.findOne(n => n.name === 'svg' && /^Delta bars:/.test(n.attribs['aria-label'] || ''),
      parseDocument(read(HUB)).children, true);
    expect(hubChartMatches(svg, rows)).toBe(true);
    const closed = rows.map(r => (r.development === 'Jack St Malo' ? { ...r, status: 'no longer open — +119 days' } : r));
    expect(hubChartMatches(svg, closed)).toBe(false);
  });

  // Round 7 #2: U+00A0 and the other non-ASCII spaces survive SVG white-space processing.
  test.each([
    ['ten nonbreaking spaces before the scale label', '&nbsp;'.repeat(10) + '+100 days'],
    ['a raw U+00A0 before the scale label', '\u00a0+100 days'],
    ['a figure space inside the scale label', '+100\u2007days'],
  ])('the hub chart refuses %s', (_, label) => {
    const html = edit(read(HUB), '<text x="440" y="216">+100 days</text>',
      `</g><g font-family="Courier New" font-size="10"><text x="440" y="216">${label}</text></g>` +
      '<g font-family="ui-monospace, monospace" font-size="10" fill="var(--ink-faint)">');
    expect(hubCheck(html)).toEqual([expect.stringMatching(/hub delta chart/)]);
  });

  test('the hub chart refuses a nonbreaking space in a name', () => {
    expect(hubCheck(edit(read(HUB), '>Jack St Malo<', '>&nbsp;Jack St Malo<')))
      .toEqual([expect.stringMatching(/hub delta chart/)]);
  });

  // Round 7 #3: an x, y, dx or dy list positions each character on its own (SVG 2, 11.2.1).
  test('a coordinate list that places ten two-digit values counts each digit', () => {
    const xs = n => Array.from({ length: n }, (_, i) => `${4 + 34 * i} ${11 + 34 * i}`).join(' ');
    const digits = n => Array.from({ length: n }, (_, i) => 10 + i).join('');
    const chart = (n, attr = 'x') => `<svg viewBox="0 0 420 60"><text font-family="Courier New" font-size="12" ` +
      `${attr}="${xs(n)}" y="30">${digits(n)}</text></svg>`;
    expect(check('index.html', addToMain(read('index.html'), chart(4)))).toEqual([]);
    for (const n of [10, 11, 12]) {
      expect(check('index.html', addToMain(read('index.html'), chart(n))))
        .toEqual([expect.stringMatching(new RegExp(`chart with ${2 * n} figures`))]);
    }
    for (const attr of ['dx', 'y', 'dy']) {
      expect(check('index.html', addToMain(read('index.html'), chart(10, attr)))).toHaveLength(1);
    }
    // The list on a text applies to the characters of its tspans too.
    const nested = `<svg viewBox="0 0 420 60"><text x="${xs(10)}" y="30"><tspan>${digits(10)}</tspan></text></svg>`;
    expect(check('index.html', addToMain(read('index.html'), nested))).toHaveLength(1);
  });

  test('a single coordinate still reads a label as one figure', () => {
    const chart = `<svg viewBox="0 0 420 60"><text x="4" y="30">10111213141516171819</text></svg>`;
    expect(check('index.html', addToMain(read('index.html'), chart))).toEqual([]);
  });

  test('ten separately positioned tspans in one SVG text are ten figures', () => {
    const spans = n => Array.from({ length: n }, (_, i) => `<tspan x="${4 + 34 * i}" y="30">${10 + i}</tspan>`).join('');
    const chart = n => `<svg viewBox="0 0 360 60"><text>${spans(n)}</text></svg>`;
    expect(check('index.html', addToMain(read('index.html'), chart(9)))).toEqual([]);
    for (const n of [10, 11, 12]) {
      expect(check('index.html', addToMain(read('index.html'), chart(n))))
        .toEqual([expect.stringMatching(new RegExp(`chart with ${n} figures`))]);
    }
  });

  test.each([
    ['a missing status', ({ status, ...r }) => r],
    ['a null status', r => ({ ...r, status: null })],
    ['a numeric status', r => ({ ...r, status: 119 })],
    ['a resolved status', r => ({ ...r, status: 'resolved' })],
    ['a NaN status', r => ({ ...r, status: NaN })],
    ['a Boolean status', r => ({ ...r, status: true })],
    ['an array status', r => ({ ...r, status: ['open'] })],
    ['a prototype-key status', r => ({ ...r, status: 'constructor' })],
    ['an empty status', r => ({ ...r, status: '' })],
    ['a no-longer-open status', r => ({ ...r, status: 'no longer open — +119 days' })],
    ['an open status only in its history', r => ({ ...r, status: 'closed (was open)' })],
    ['a status with a nonbreaking space', r => ({ ...r, status: '\u00a0open' })],
  ])('the hub open note fails against a snapshot with %s', (_, change) => {
    const file = path.join(SNAPSHOT_DIR, 'aceengineer__worldenergydata-explorer__dc_development_summary.json');
    const snapshot = JSON.parse(fs.readFileSync(file, 'utf8'));
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR || require('os').tmpdir(), 'hub-'));
    try {
      fs.writeFileSync(path.join(dir, path.basename(file)), JSON.stringify({
        ...snapshot, rows: snapshot.rows.map(r => (r.development === 'Jack St Malo' ? change(r) : r)),
      }));
      expect(hubCheck(read(HUB))).toEqual([]);
      expect(check(HUB, read(HUB), { hubChart: hubChartCheck(dir) })).toEqual([expect.stringMatching(/hub delta chart/)]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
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
  const bad = 'https://huggingface.co/datasets/aceengineer/no-such-dataset';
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

  test.each(['index.html', PAGE])('checks a nested Dataset distribution @set on %s', page => {
    const doc = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      mainEntity: {
        '@type': 'Dataset',
        distribution: { '@set': [{ '@type': 'DataDownload', contentUrl: bad }] },
      },
    };
    const html = addToMain(read(page), `<script type="application/ld+json">${JSON.stringify(doc)}</script>`);
    expect(check(page, html)).toEqual([expect.stringMatching(/no-such-dataset is not a dataset/)]);
  });

  test('a registered URL in an indexed contentUrl @set satisfies a live page', () => {
    const html = edit(read(PAGE), `"contentUrl": "${url}"`,
      `"contentUrl": {"@index": "download", "@set": [null, "${url}"]}`);
    expect(check(PAGE, html)).toEqual([]);
  });

  test('an invalid @set cannot hide a sibling contentUrl', () => {
    const doc = { '@type': 'Dataset', distribution: { '@set': [], contentUrl: bad } };
    const html = `<script type="application/ld+json">${JSON.stringify(doc)}</script>`;
    expect(check('index.html', html)).toEqual([expect.stringMatching(/invalid JSON-LD @set/)]);
  });

  test('rejects non-string contentUrl values in a set without coercing them', () => {
    const values = [true, 64, { toString: null }];
    const doc = { '@type': 'Dataset', distribution: { contentUrl: { '@set': values } } };
    const html = `<script type="application/ld+json">${JSON.stringify(doc)}</script>`;
    expect(check('index.html', html)).toEqual(values.map(() => expect.stringMatching(/contentUrl must be a string/)));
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

  test.each([
    ['two distribution spellings', { distribution: { contentUrl: url }, 'schema:distribution': { contentUrl: bad } }],
    ['two contentUrl spellings', { distribution: { contentUrl: url, 'https://schema.org/contentUrl': bad } }],
    ['a contentUrl array', { distribution: { contentUrl: [url, bad] } }],
    ['a contentUrl @set', { distribution: { contentUrl: { '@set': [url, bad] } } }],
    ['a distribution array with an @set', { distribution: [null, { contentUrl: url }, { '@set': [{ contentUrl: bad }] }] }],
  ])('checks every value under %s', (_, body) => {
    const html = addToMain(read('index.html'), `<script type="application/ld+json">${JSON.stringify({ '@type': 'Dataset', ...body })}</script>`);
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
