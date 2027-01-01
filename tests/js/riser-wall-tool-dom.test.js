/**
 * @jest-environment jsdom
 */
// The page tool in a browser document: the worked case shows on load, a new wall changes the answer,
// the reader's point moves on Figure 1, and an input outside the tool limits gives no number.
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'content/blog/riser-wall-thickness-pressure-and-tension.html'), 'utf8');

beforeAll(() => {
  document.body.innerHTML = html.split('<body class="theme-page">')[1].split('</body>')[0];
  window.RiserWallEngine = require('../../assets/js/riser-wall-engine.js');
  require('../../assets/js/riser-wall-tool.js');
});

const $ = id => document.getElementById(id);
function set(id, value) {
  $(id).value = value;
  $(id).dispatchEvent(new window.Event('input', { bubbles: true }));
}

test('the worked case shows on load', () => {
  expect($('rw-answer').textContent).toBe('The 19.05 mm wall passes all three checks; the highest is burst at the top, '
    + '0.922, and the lightest wall that passes, to 0.01 mm, is 17.73 mm.');
  expect($('rw-grade').value).toBe('X65');
  // The script writes the same detail line as the generated default.
  const printed = html.split('<p id="rw-lightest" class="tnote">')[1].split('</p>')[0];
  expect($('rw-lightest').textContent).toBe(printed);
  expect($('rw-own').hidden).toBe(true);
  expect($('rw-you').getAttribute('transform')).toBe('translate(207.8 137.2)');
});

test('a thinner wall fails burst and moves the point down', () => {
  set('rw-wall', '12.7');
  expect($('rw-answer').textContent).toMatch(/^The 12\.70 mm wall fails; the highest check is burst at the top, 1\.\d{3}/);
  expect($('rw-rows').textContent).toContain('fails');
  const y = Number($('rw-you').getAttribute('transform').split(' ')[1].replace(')', ''));
  expect(y).toBe(191.5);
  set('rw-wall', '19.05');
});

test('own strengths can be entered', () => {
  $('rw-grade').value = 'own';
  $('rw-grade').dispatchEvent(new window.Event('change', { bubbles: true }));
  expect($('rw-own').hidden).toBe(false);
  set('rw-smys', '551.58');
  set('rw-smts', '655');
  expect($('rw-answer').textContent).toMatch(/passes all three checks/);
});

test('outside the tool limits no number is given and the point is hidden', () => {
  set('rw-depth', '5000');
  expect($('rw-answer').textContent).toMatch(/^No result: Water depth must be 0 to 4,000 m\./);
  expect($('rw-rows').textContent).toBe('');
  expect($('rw-you').style.display).toBe('none');
  $('rw-reset').click();
  expect($('rw-answer').textContent).toMatch(/^The 19\.05 mm wall passes/);
});

test('a wall just below the lightest passing one prints as typed, not as the passing wall', () => {
  for (const typed of ['17.725', '17.726']) {
    set('rw-wall', typed);
    const text = $('rw-answer').textContent;
    expect(text).toBe(`The ${typed} mm wall fails; the highest check is burst at the top, 1.000, `
      + 'and the lightest wall that passes, to 0.01 mm, is 17.73 mm.');
    expect(text).not.toContain('The 17.73 mm wall fails');
  }
  set('rw-wall', '19.05');
});

test('grades are shown as assumed strengths, own values are named, and errors use the field names', () => {
  const x65 = [...$('rw-grade').options].find(o => o.value === 'X65');
  expect(x65.textContent).toBe('X65 (API 5L, assumed strengths)');
  expect(x65.title).toMatch(/^Assumed: SMYS 448\.16 MPa, SMTS 530\.90 MPa, nominal whole-ksi grade strengths; check against the specification$/);
  expect($('rw-lightest').textContent).toMatch(/^Assumed grade values: .*no mill under-tolerance/);
  $('rw-grade').value = 'own';
  $('rw-grade').dispatchEvent(new window.Event('change', { bubbles: true }));
  expect($('rw-lightest').textContent).toMatch(/^Own values: SMYS/);
  set('rw-wall', '');
  expect($('rw-answer').textContent).toBe('No result: Nominal wall must be a number.');
  $('rw-reset').click();
});

function selectKind(kind, service, pipe) {
  set('rw-kind', kind);
  if (service) set('rw-service', service);
  if (pipe) set('rw-pipe', pipe);
}

const visiblePoints = () => [...document.querySelectorAll('#figure-1-svg [data-kind]')]
  .filter(p => !p.hasAttribute('hidden'));

test('citations and references to the article’s tables and figures reach the right targets', () => {
  const walker = document.createTreeWalker($('article'), NodeFilter.SHOW_TEXT);
  const faults = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (parent.closest('caption, .fig-title, svg title, noscript, a[href^="https:"]')) continue;
    for (const [label, ref, kind, n] of node.data.matchAll(/\[(\d+)\]|\b(Table|Figure)s? (\d+)\b/g)) {
      const id = ref ? 'ref-' + ref : kind === 'Table' && n === '2' ? 'rw-fleet' : kind.toLowerCase() + '-' + n;
      if (!$(id) || parent.closest('a')?.hash !== '#' + id) faults.push(label);
    }
  }
  expect(faults).toEqual([]);
  const links = [...$('fold-reproduce').querySelectorAll('a')].map(a => [a.textContent, a.hash]);
  expect(links).toEqual(expect.arrayContaining([
    ['Tables 5', '#table-5'], ['7', '#table-7'], ['Figures 2', '#figure-2'], ['3', '#figure-3'],
  ]));
  expect($('ref-1').querySelector('a')?.hash).toBe('#deckhand');
});

test('the chart keeps its Table 2 link with and without plotted records', () => {
  for (const kind of ['hybrid', 'single']) {
    selectKind(kind, kind === 'hybrid' ? 'export gas' : 'production');
    expect($('rw-count').querySelector('a')?.hash).toBe('#rw-fleet');
    expect($('rw-count').querySelector('a').textContent).toBe('Table 2');
  }
  $('rw-reset').click();
});

test('the first choice, answer, pressure chart and check table follow reading order', () => {
  const parts = ['Which riser and what is it used for?', 'id="rw-kind"', 'id="rw-od"', 'id="rw-answer"',
    'id="figure-1-svg"', 'id="rw-rows"'].map(s => html.indexOf(s));
  expect(parts[0]).toBeGreaterThan(0);
  expect(parts).toEqual([...parts].sort((a, b) => a - b));
  expect(html).toContain('and the riser as a point among installed risers');
  expect($('rw-kind').value).toBe('single');
  expect(visiblePoints().map(p => p.dataset.kind)).toEqual(['single', 'single']);
});

test('missing utility asks again once and only explicit continuation runs generic checks', () => {
  for (const answer of ['', 'unknown']) {
    $('rw-reset').click();
    set('rw-service', answer);
    $('rw-service').dispatchEvent(new Event('change', { bubbles: true }));
    set('rw-depth', '1500');
    expect($('rw-ask').textContent).toContain('Which riser and what is it used for?');
    expect($('rw-rows').children).toHaveLength(0);
    $('rw-continue').click();
    expect($('rw-ask').textContent).toMatch(/generic chart and generic checks.*annulus.*kick/i);
    expect($('rw-rows').children).toHaveLength(3);
    expect(visiblePoints()).toHaveLength(document.querySelectorAll('#figure-1-svg [data-kind]').length);
    set('rw-depth', '1600');
    expect($('rw-ask').textContent).toContain('generic chart');
  }
  $('rw-reset').click();
  selectKind('unknown');
  expect($('rw-rows').children).toHaveLength(0);
  $('rw-continue').click();
  expect($('rw-ask').textContent).toContain('generic chart');
  $('rw-reset').click();
});

test('switching kind and service changes load case, visible fleet and verdict together', () => {
  selectKind('scr', 'export gas');
  expect($('rw-load').textContent).toMatch(/export gas/i);
  expect($('rw-rows').textContent).toContain('hang-off');
  expect(new Set(visiblePoints().map(p => p.dataset.kind))).toEqual(new Set(['scr']));
  set('rw-service', 'water injection');
  expect($('rw-load').textContent).toMatch(/pump/i);
  $('rw-match').click();
  expect(visiblePoints()).toHaveLength(0);
  expect($('rw-count').textContent).toMatch(/No plotted/i);
  $('rw-reset').click();
});

test('component comparisons never show an assembly pass or carry over a minimum wall', () => {
  for (const [kind, service, pipe, checks] of [
    ['pip', 'production', 'carrier pipe', ['collapse']],
    ['pip', 'production', 'flowline', ['burst']],
    ['dual', 'production', 'outer casing', ['collapse']],
    ['dual', 'production', 'inner casing', ['burst', 'combined']],
    ['single', 'production', 'tubing', ['burst']],
    ['marine', 'drilling', 'riser main tube', ['burst', 'collapse']],
    ['surface', 'drilling', 'riser main tube', ['burst', 'combined']],
    ['hybrid', 'export gas', 'riser main tube', ['collapse']],
  ]) {
    selectKind(kind, service, pipe);
    expect($('rw-answer').textContent).toMatch(/no .*method/i);
    expect([...$('rw-rows').rows].map(r => r.dataset.check)).toEqual(checks);
    for (const id of ['rw-answer', 'rw-rows', 'rw-lightest']) {
      expect($(id).textContent).not.toMatch(/pass|lightest|minimum wall/i);
    }
    expect(visiblePoints().every(p => p.dataset.kind === kind)).toBe(true);
  }
  $('rw-reset').click();
});

test('each assumed kind example reproduces its printed indices in the interactive tool', () => {
  const examples = [...document.querySelectorAll('[data-example]')];
  expect(new Set(examples.map(e => e.dataset.example))).toEqual(new Set(['scr', 'pip', 'single', 'dual', 'marine', 'surface', 'hybrid']));
  for (const example of examples) {
    selectKind(example.dataset.example);
    $('rw-example').click();
    expect(example.textContent).toContain($('rw-wall').value + ' mm');
    expect(example.textContent).toContain($('rw-pressure').value + ' MPa');
    expect(example.textContent).toContain($('rw-depth').value + ' m');
    for (const row of $('rw-rows').rows) expect(example.textContent).toContain(row.cells[2].textContent);
    expect($('rw-rows').rows.length).toBeGreaterThan(0);
  }
  $('rw-reset').click();
});

test('a known unsupported system cannot get a pass by omitting the use', () => {
  selectKind('pip', 'unknown');
  $('rw-continue').click();
  expect($('rw-ask').textContent).toContain('generic chart');
  expect($('rw-rows').children).toHaveLength(3);
  expect($('rw-answer').textContent).toContain('No system method');
  expect($('rw-results').textContent + $('rw-lightest').textContent).not.toMatch(/pass|lightest/i);
  $('rw-reset').click();
});

test('the legend separates the system design pressure from both drilling string ratings', () => {
  $('rw-reset').click();
  $('rw-all').click();
  for (const [pressure, shape] of [['1950', '.design'], ['3000', '.low'], ['6000', '.high'], ['', '.unknown']]) {
    const markers = visiblePoints().filter(p => p.dataset.pressure === pressure);
    expect(markers.length).toBeGreaterThan(0);
    expect(markers.every(m => m.querySelector(shape))).toBe(true);
  }
  expect($('figure-1').textContent).toContain('1,950 psi design');
  expect($('rw-points').children.length).toBe(visiblePoints().length);
  $('rw-reset').click();
});
