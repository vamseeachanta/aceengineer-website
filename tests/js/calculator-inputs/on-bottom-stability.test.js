/** Bad inputs on the on-bottom stability calculator (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');
const { obsPipeline } = require('../../../assets/js/obs-calculator-engine');

const PAGE = 'on-bottom-stability.html';
const BOX = 'obsInputRefusal';
const BUTTON = 'button[onclick="calculateStability()"]';
const DEFAULTS = {
  rho_w: 1025, D_outer: 0.3238, t_wall: 0.0127, rho_steel: 7850, rho_coat: 900, t_coat: 0.003,
  rho_contents: 800, U: 0.5, a: 0.3, C_D: 0.9, C_M: 3.29, C_L: 0.9, mu: 0.6,
};

let ctx;
beforeEach(async () => { ctx = await loadPage(PAGE); });

function calculate() { click(ctx, BUTTON); }

function expectNoResult() {
  expect(text(ctx, 'resultValue')).toBe('--');
  expect(text(ctx, 'utilisationValue')).toBe('--%');
  expect(text(ctx, 'fhValue')).toBe('-- N/m');
  expect(text(ctx, 'statusValue')).toBe('--');
  expect(text(ctx, 'stabilityVerdict')).toBe('');
  expect(ctx.document.getElementById('mainResult').className).not.toMatch(/result-success|result-warning/);
  expect(ctx.document.getElementById('additionalResults').style.display).toBe('none');
  expect(ctx.document.getElementById('stabilityChart').getAttribute('data-plotted')).toBeNull();
}

test('the defaults give the result, a PASS in words and no refusal', () => {
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(text(ctx, 'resultValue')).toBe((obsPipeline(DEFAULTS).utilisation * 100).toFixed(1) + '%');
  expect(text(ctx, 'stabilityVerdict')).toMatch(/^PASS/);
  expect(text(ctx, 'statusValue')).toBe('STABLE');
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'mu', '', 'Soil Friction Coefficient is empty. Enter a number greater than 0 and at most 2.'],
  ['zero', 'rho_steel', '0', 'Steel Density: received 0 kg/m3. Enter a number greater than 0 and at most 10000 kg/m3.'],
  ['negative', 'U', '-0.5', 'Current Velocity: received -0.5 m/s. Enter a number from 0 to 10 m/s.'],
  ['other unit (mm)', 'D_outer', '323.8', 'Pipe Outer Diameter: received 323.8 m. Enter a number from 0.01 to 5 m. If it is in millimetres, divide by 1000.'],
  ['other unit (g/cm3)', 'rho_w', '1.025', 'Seawater Density: received 1.025 kg/m3. Enter a number from 900 to 1100 kg/m3. If it is in g/cm3 or t/m3, multiply by 1000.'],
  ['outside the method', 'C_D', '12', 'Drag Coefficient: received 12. Enter a number from 0 to 10.'],
])('%s input shows no result and names the field', (_, id, value, message) => {
  calculate();
  expect(text(ctx, 'resultValue')).not.toBe('--');
  setField(ctx, id, value);
  // The old result disappears as soon as the input becomes invalid.
  expectNoResult();
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expectNoResult();
  const field = ctx.document.getElementById(id);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
  expect(ctx.errors).toEqual([]);
});

test('text in a number field', () => {
  setField(ctx, 'C_L', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Lift Coefficient: the text entered is not a number. Enter a number from 0 to 10.');
  expectNoResult();
});

test('a wall of half the diameter or more is refused', () => {
  setField(ctx, 't_wall', '0.2');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Wall Thickness: received 0.2 m, which is not less than half the outer diameter');
  expectNoResult();
});

test('a coating thickness with zero coating density is refused', () => {
  setField(ctx, 'rho_coat', '0');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Coating Density: received 0 kg/m3 with a Coating Thickness of 0.003 m.');
  expectNoResult();
});

test('a pipe that does not sink is refused, not shown as a number', () => {
  setField(ctx, 'rho_contents', '0');
  setField(ctx, 't_coat', '0.2');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Submerged weight: computed');
  expect(refusalText(ctx, BOX)).toContain('needs a submerged weight greater than 0 N/m');
  expectNoResult();
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'mu', '');
  calculate();
  setField(ctx, 'mu', '0.6');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('mu').getAttribute('aria-invalid')).toBeNull();
  expect(text(ctx, 'resultValue')).not.toBe('--');
});

test('a fail reads FAIL in words', () => {
  setField(ctx, 'U', '2');
  calculate();
  expect(text(ctx, 'stabilityVerdict')).toMatch(/^FAIL/);
  expect(text(ctx, 'statusValue')).toBe('UNSTABLE');
  expect(ctx.document.getElementById('mainResult').className).toMatch(/result-warning/);
});

test('a fail that rounds to 100.0 % shows one more digit', () => {
  // Bisect the current speed for a utilisation just above 1 (about 1.0003).
  let lo = 0.5, hi = 2;
  const u = (U) => obsPipeline({ ...DEFAULTS, U }).utilisation;
  for (let i = 0; i < 60; i += 1) { const mid = (lo + hi) / 2; if (u(mid) > 1.0003) hi = mid; else lo = mid; }
  const U = hi.toPrecision(10);
  const ratio = u(Number(U));
  expect(ratio).toBeGreaterThan(1);
  expect((ratio * 100).toFixed(1)).toBe('100.0');
  setField(ctx, 'U', U);
  calculate();
  expect(text(ctx, 'resultValue')).toBe((ratio * 100).toFixed(2) + '%');
  expect(text(ctx, 'resultValue')).not.toBe('100.0%');
  expect(text(ctx, 'utilisationValue')).toBe(text(ctx, 'resultValue'));
  expect(text(ctx, 'stabilityVerdict')).toMatch(/^FAIL/);
});
