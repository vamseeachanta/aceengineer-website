/**
 * @jest-environment jsdom
 *
 * PR #264 fix round 3 (31 December 2026): the page script of the VIV article tool
 * (assets/js/viv-screen-page.js), run on the article's own form. Each test names the
 * review point of the second reader that it holds.
 */
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '../../content/blog/vortex-induced-vibration-screening-risers-free-spans.html'), 'utf8');
const tool = html.slice(html.indexOf('<section id="tool"'), html.indexOf('<section id="trust"'));

function load() {
  document.body.innerHTML = tool;
  window.CalcInputs = require('../../assets/js/calculator-inputs.js');
  window.VivScreen = require('../../assets/js/viv-screen-engine.js');
  jest.isolateModules(() => require('../../assets/js/viv-screen-page.js'));
}
const $ = id => document.getElementById(id);
function set(id, value) {
  $(id).value = value;
  $(id).dispatchEvent(new Event('input', { bubbles: true }));
}
function span() {
  document.querySelector('input[name="viv-case"][value="span"]').checked = true;
  $('viv-form').dispatchEvent(new Event('change', { bubbles: true }));
}
const answer = () => $('viv-answer').textContent;
const row = name => {
  const tr = [...document.querySelectorAll('#viv-table tr')].find(r => r.querySelector('th').textContent === name);
  return tr ? tr.querySelector('td').textContent : undefined;
};
const press = p => document.querySelector(`[data-preset="${p}"]`).click();

beforeEach(load);

test.each(['r-contents', 's-contents'])('%s requires a positive contents density', id => {
  if (id === 's-contents') span();
  set(id, '0');
  expect(answer()).toMatch(/Contents density.*greater than 0/);
  expect($('viv-table').rows).toHaveLength(0);
  expect($('viv-chart').children).toHaveLength(0);
});

test('the span assumptions are visible alongside a clear result', () => {
  span();
  set('s-speed', '0.092');
  expect(answer()).toMatch(/^Clear/);
  const fields = $('span-fields').cloneNode(true);
  fields.querySelector('details').remove();
  expect(fields.textContent).toContain('γf = 1.0');
  expect(fields.textContent).toContain('L/Ds < 140');
});

test('the worked riser gives the static answer of the page', () => {
  const served = html.match(/<p id="viv-answer"[^>]*>([^<]*)<\/p>/)[1];
  expect(answer()).toBe(served);
});

describe('point 1: no mode passes the power-in fraction', () => {
  test.each(['0.5', '0.7', '0.9', '0.99'])('power-in %s says so and estimates no life', p => {
    set('r-powerin', p);
    expect(answer()).not.toMatch(/null|unlimited/);
    expect(answer().toLowerCase()).toContain(`no cross-flow mode passes the power-in fraction of ${p}, so the screen counts no damage and gives no fatigue life`);
    expect(row('Cross-flow fatigue life')).toBe(`not estimated: no mode passes the power-in fraction of ${p} against 200 years (design life × DFF)`);
    expect(row('Stress range, dominant mode')).toBe('none: no mode passes the power-in fraction');
  });
});

test('point 2: the 4 to 8 band is labelled as the screen amplitude curve, not as the largest response', () => {
  const chart = $('viv-chart').innerHTML;
  expect(chart).not.toMatch(/Largest response 4 to 8|largest response 4 to 8/);
  expect(chart).toContain('Screen amplitude curve 4 to 8, not verified');
  expect(chart).toContain('DNV-RP-C205 puts the largest response normally at 5 to 9');
});

describe('point 3: a worked-case button restores every input of its case', () => {
  test('span at 260 m after the cross-flow onset factor was changed', () => {
    span();
    set('s-gcf', '3');
    press('span-260');
    expect(row('Cross-flow onset')).toBe('reduced velocity 2.308, current 0.269 m/s');
    expect($('s-gcf').value).toBe('1.3');
  });
  test('riser after design life and DFF were changed', () => {
    set('r-life', '0.4');
    set('r-dff', '1');
    press('riser-worked');
    expect(answer()).toMatch(/^Act: .* against the 200 years required, in mode 19\./);
  });
  test('riser 5,000 kN after the current was changed', () => {
    set('r-current', '0.3');
    press('riser-tension');
    expect(answer()).toMatch(/^Act: .*10\.9 years against the 200 years required, in mode 14\./);
  });
});

describe('point 4: commas and malformed text', () => {
  test('0,025 cannot turn a 25 mm gap into 25 m and weaken the verdict', () => {
    span();
    set('s-speed', '0.25');
    set('s-gap', '0.025');
    expect(answer()).toMatch(/^Act: cross-flow vibration starts at 0\.198 m\/s/);
    set('s-gap', '0,025');
    expect(answer()).toContain('Use a point for decimals.');
    expect($('viv-table').rows).toHaveLength(0);
    expect($('viv-chart').children).toHaveLength(0);
  });
  test.each([
    ['s-speed', '0,001'],
    ['r-current', '0,002'],
    ['r-current', '0 1.5\n0,500 0.1'],
    ['r-tension', '0,500'],
    ['r-tension', '02,500'],
  ])('rejects a leading zero group in %s = %j', (id, value) => {
    if (id === 's-speed') span();
    set(id, value);
    expect($('viv-answer').className).toContain('viv-error');
    expect(answer()).toContain('Use a point for decimals.');
    expect($('viv-table').rows).toHaveLength(0);
  });
  test('a decimal comma is refused, not read as another number', () => {
    span();
    set('s-speed', '0.25');
    set('s-gap', '0,1');
    expect($('viv-answer').className).toContain('viv-error');
    expect(answer()).toBe('Gap to the seabed: received "0,1", which is not a number. Enter a number from 0 to 50 m. Use a point for decimals.');
    set('s-gap', '0.1');
    expect(answer()).toMatch(/^Act: cross-flow vibration starts at 0\.231 m\/s/);
  });
  test('a thousands comma is read as one', () => {
    set('r-tension', '2,500');
    expect(answer()).toMatch(/^Act: .* in mode 19\./);
    set('r-current', '0 1.50\n50 1.30\n100 1.00\n500 0.50\n1,000 0.30\n1,500 0.10');
    expect(answer()).toMatch(/^Act: .* in mode 19\./);
  });
  test.each(['NaN', 'Infinity', '0x10', 'true', '', '1e400', '2026-12-31', '12:00', '1,50', '1 500', '--1'])('tension %j is refused', t => {
    set('r-tension', t);
    expect($('viv-answer').className).toContain('viv-error');
    expect(document.querySelectorAll('#viv-table tr').length).toBe(0);
  });
  test.each(['0,1', '0 1,50', 'NaN', '0 0x1', '0 1.5 2', 'true', '0 -1', '0 3.5'])('current %j is refused', t => {
    set('r-current', t);
    expect($('viv-answer').className).toContain('viv-error');
  });
  test('a field missing from the page is refused', () => {
    $('r-damping').remove();
    set('r-life', '20');
    expect(answer()).toBe('Damping is missing from the page. Reload the page.');
  });
});

describe('point 5: printed numbers agree with the answer', () => {
  test.each(['0.5469872', '0.5491839365951048'])('mode 1 stays below 1 at %s m/s on all three displays', speed => {
    set('r-length', '30');
    set('r-current', speed);
    const velocity = answer().match(/reduced velocity of ([\d.]+), below the lowest band edge of 1/);
    expect(velocity).not.toBeNull();
    expect(Number(velocity[1])).toBeLessThan(1);
    expect(Number(velocity[1])).toBeCloseTo(Number(speed) / (1.5443867733272207 * 0.3556), 3);
    const range = velocity[1] + ' to ' + velocity[1];
    expect(row('Mode shown on the chart')).toContain(range);
    expect($('viv-chart').querySelector('svg').getAttribute('aria-label')).toContain(range);
  });
  test('a current just below in-line onset is not printed as equal or 0 % below', () => {
    span();
    set('s-speed', '0.1055');
    expect(answer()).toMatch(/^Needs a closer look: the current of 0\.1055 m\/s is only 0\.5 % below in-line onset at 0\.1060 m\/s\./);
    set('s-speed', '0.106');
    expect(answer()).not.toMatch(/ 0 % | 0\.0 % /);
  });
  test('a current just below cross-flow onset prints below it', () => {
    span();
    set('s-speed', '0.2691');
    const m = answer().match(/this current of ([0-9.]+) m\/s is past it; it is ([0-9.]+) % below cross-flow onset at ([0-9.]+) m\/s/);
    expect(m).not.toBeNull();
    expect(Number(m[1])).toBeLessThan(Number(m[3]));
    expect(Number(m[2])).toBeGreaterThan(0);
  });
  test('the required life is not rounded to a whole year', () => {
    set('r-life', '25');
    set('r-dff', '1.5');
    expect(answer()).toContain('against the 37.5 years required');
    expect(row('Cross-flow fatigue life')).toMatch(/against 37\.5 years/);
  });
  test.each([
    ['7.562241', '0.997', 'meets the life', '756.4 years against 756.2241 years'],
    ['7.56448234', '0.997', 'meets the life', '756.45 years against 756.448234 years'],
    ['7.560000006', '0.9975911230123535', 'within numerical tolerance', '756.0000004 years against 756.0000006 years'],
    ['7.56599999', '0.9968000151990796', 'Act', '756.599998 years against 756.599999 years'],
  ])('life comparison respects the requirement of %s years times DFF', (design, exposure, verdict, comparison) => {
    set('r-length', '2000');
    set('r-tension', '3000');
    set('r-current', '0 0.8\n2000 0.1');
    set('r-exposure', exposure);
    set('r-dff', '100');
    set('r-life', design);
    expect(answer()).toContain(verdict);
    expect(answer().replace('against the ', 'against ')).toContain(comparison);
    expect(row('Cross-flow fatigue life')).toContain(comparison);
  });
  test('a short life that is not zero is not printed as 0.00 years', () => {
    set('r-tension', '0');
    expect(answer()).toMatch(/^Act: the screen gives a cross-flow fatigue life of 0\.00?[1-9][0-9]* years/);
  });
});

describe('s6 point 1: a tool pass with an unassessed lock-in is not "Clear"', () => {
  test('worked riser at 36 m, 50 kN, 0.72 m/s: mode 1 at reduced velocity 3.68 needs a closer look', () => {
    set('r-length', '36');
    set('r-tension', '50');
    set('r-current', '0.72');
    expect(answer()).toMatch(/^Needs a closer look: 1 of 2 modes can lock in, and the tool passes it, but that lock-in is not assessed\. No cross-flow mode passes the power-in fraction of 0\.1, so the screen counts no damage and gives no fatigue life\./);
    expect(answer()).not.toMatch(/1 modes/);
    expect(row('Answer')).toBe('Needs a closer look (tool verdict pass; page rule P1, P2)');
    expect(row('Mode shown on the chart')).toMatch(/reduced velocity 3\.68 to 3\.68$/);
  });
  test('with Ks above 1.8 only the cross-flow rule applies', () => {
    set('r-length', '36');
    set('r-tension', '50');
    set('r-current', '0.72');
    set('r-damping', '0.06');
    expect(row('Answer')).toBe('Needs a closer look (tool verdict pass; page rule P1)');
  });
});
