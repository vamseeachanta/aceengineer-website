/** Bad inputs on the mooring chain fatigue calculator (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');

const PAGE = 'mooring-fatigue.html';
const BOX = 'mooringInputRefusal';
const BUTTON = 'button[onclick="calculateMooringFatigue()"]';

let ctx;
beforeEach(async () => { ctx = await loadPage(PAGE); });

function calculate() { click(ctx, BUTTON); }

test('the defaults give a result, a verdict in words and no refusal', () => {
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(text(ctx, 'resultValue')).toMatch(/^\d+\.\d$/);
  expect(text(ctx, 'mooringVerdict')).toMatch(/^(PASS|FAIL) \(fatigue life at least the design life of 20 years\)$/);
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'd_mm', '', 'Chain Bar Diameter is empty. Enter a number greater than 0 mm.'],
  ['zero', 'cyclesPerYear', '0', 'Cycles per Year: received 0 cycles/yr. Enter a number greater than 0 cycles/yr.'],
  ['negative', 'tensionRange_kN', '-1000', 'Tension Range: received -1000 kN. Enter a number greater than 0 kN. If it is in N, divide by 1000.'],
  ['other unit', 'tensionRange_kN', '1000000', 'Tension Range: received 1000000 kN on a chain bar diameter of 100 mm, a nominal stress range of 63660 MPa, above 1000 MPa, the largest steel stress range this screen accepts.'],
  ['outside the method', 'designLife_yr', '150', 'Design Life: received 150 years. Enter a number greater than 0 and at most 100 years.'],
  ['below one', 'safetyFactor', '0.5', 'Safety Factor on Damage: received 0.5. Enter a number at least 1. Enter 1.0 for no factor.'],
])('%s input shows no result and names the field', (_, id, value, message) => {
  calculate();
  setField(ctx, id, value);
  if (id !== 'tensionRange_kN' || value !== '1000000') {
    // The old result disappears as soon as the input becomes invalid.
    expect(text(ctx, 'resultValue')).toBe('--');
    expect(text(ctx, 'mooringVerdict')).toBe('');
  }
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expect(text(ctx, 'resultValue')).toBe('--');
  expect(text(ctx, 'mooringVerdict')).toBe('');
  expect(text(ctx, 'statusValue')).toBe('--');
  expect(text(ctx, 'lifeValue')).toBe('-- yr');
  expect(ctx.document.getElementById('mainResult').className).not.toMatch(/result-(success|warning)/);
  expect(ctx.document.getElementById('fatigueChart').getAttribute('data-plotted')).toBeNull();
  const field = ctx.document.getElementById(id);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
  expect(ctx.errors).toEqual([]);
});

test('text in a number field', () => {
  setField(ctx, 'designLife_yr', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Design Life: the text entered is not a number. Enter a number greater than 0 and at most 100 years.');
  expect(text(ctx, 'resultValue')).toBe('--');
});

test('a diameter in metres is refused through the stress range it gives', () => {
  setField(ctx, 'd_mm', '0.1');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('the diameter in mm (a value in m must be multiplied by 1000)');
  expect(text(ctx, 'resultValue')).toBe('--');
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'd_mm', '');
  calculate();
  setField(ctx, 'd_mm', '100');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('d_mm').getAttribute('aria-invalid')).toBeNull();
  expect(text(ctx, 'resultValue')).not.toBe('--');
});

test('a fail reads FAIL in words', () => {
  setField(ctx, 'tensionRange_kN', '3000');
  calculate();
  expect(text(ctx, 'mooringVerdict')).toMatch(/^FAIL/);
  expect(text(ctx, 'statusValue')).toBe('FAIL');
  expect(ctx.document.getElementById('mainResult').className).toMatch(/result-warning/);
});

test('a life just below the design life beside a fail shows one more digit', () => {
  // Defaults: life = (1 / annual damage) / safety factor. Set the design life a hair above it.
  calculate();
  const life = parseFloat(text(ctx, 'lifeValue'));
  const exact = (() => {
    const S = (1000 * 1000) / (2 * Math.PI / 4 * 100 * 100);
    return 6.0e10 * S ** -3 / 50000;
  })();
  expect(life).toBeCloseTo(exact, 1);
  setField(ctx, 'designLife_yr', String(Number((exact + 0.001).toFixed(4))));
  calculate();
  expect(text(ctx, 'mooringVerdict')).toMatch(/^FAIL/);
  const shown = text(ctx, 'resultValue');
  expect(Number(shown)).toBeLessThan(exact + 0.001);
  expect(shown.split('.')[1].length).toBeGreaterThan(1);
});

test('factor 3 still gives a DNV life and cannot establish an API pass', () => {
  setField(ctx, 'tensionRange_kN', '400');
  setField(ctx, 'safetyFactor', '3');
  calculate();
  expect(text(ctx, 'lifeValue')).toBe('24.22 yr');
  expect(text(ctx, 'statusValue')).toBe('PASS');
  // Studless API comparison using the 100 mm ORQ reference strength (kN).
  const apiLife = 316 * (7596 / 400) ** 3 / (50000 * 3);
  expect(apiLife).toBeCloseTo(14.43, 2);
  expect(apiLife).toBeLessThan(20);
  const help = ctx.document.querySelector('#safetyFactor + .help-block').textContent;
  expect(help).toMatch(/DNV.*3 does not perform an API RP 2SK check/);
  expect(ctx.document.body.textContent).toMatch(/API RP 2SK assessment requires a separate calculation/);
});

test('mooring factor conditions and clause numbers are identified as assumptions', () => {
  const note = ctx.document.querySelector('.reference-note').textContent;
  expect(note).toMatch(/clause references and DNV factor conditions.*assumed/i);
  expect(note).toMatch(/5 to 8.*\[6\.4\.2\].*0\.8/);
  expect(note).toContain('API RP 2SK (2005) 7.5');
});
