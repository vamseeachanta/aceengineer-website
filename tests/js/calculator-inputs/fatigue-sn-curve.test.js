/** Bad inputs on the S-N curve calculator (PRO-124). @jest-environment node */
const path = require('path');
const { loadPage, setField, click, refusalText, text, ROOT } = require('./harness');

const engine = require(path.join(ROOT, 'assets/js/dnv-c203-sn-engine.js'));
const PAGE = 'fatigue-sn-curve.html';
const BOX = 'snInputRefusal';
const BUTTON = 'button[onclick="calculateFatigue()"]';

let ctx;
let traces;
beforeEach(async () => {
  ctx = await loadPage(PAGE, {
    beforeParse(w) {
      const draw = w.Plotly.newPlot;
      w.Plotly.newPlot = (el, data, ...rest) => { traces = data; return draw(el, data, ...rest); };
    },
  });
});

function calculate() { click(ctx, BUTTON); }
const shown = () => ctx.document.getElementById('results-card').style.display !== 'none';
const hasPoint = () => traces.some((t) => t.name === 'Operating Point');

test('the defaults give a result, a PASS in words and no refusal', () => {
  setField(ctx, 'cycles', '1000000');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(shown()).toBe(true);
  expect(text(ctx, 'result-content')).toMatch(/Status: PASS/);
  expect(hasPoint()).toBe(true);
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'stress_range', '', 'Stress Range is empty. Enter a number greater than 0 and at most 1000 MPa.'],
  ['zero', 'cycles', '0', 'Number of Cycles: received 0 cycles. Enter a number greater than 0 and at most 10000000000 cycles. Leave it blank to calculate allowable cycles only.'],
  ['negative', 'stress_range', '-100', 'Stress Range: received -100 MPa. Enter a number greater than 0 and at most 1000 MPa. If it is in kPa, divide by 1000; if it is in psi, divide by 145.04.'],
  ['other unit', 'stress_range', '100000', 'Stress Range: received 100000 MPa. Enter a number greater than 0 and at most 1000 MPa. If it is in kPa, divide by 1000; if it is in psi, divide by 145.04.'],
  ['outside the method', 'scf', '0.5', 'Stress Concentration Factor (SCF): received 0.5. Enter a number from 1 to 10.'],
])('%s input shows no result and names the field', (_, id, value, message) => {
  setField(ctx, 'cycles', '1000000');
  calculate();
  setField(ctx, id, value);
  // The old result and the operating point disappear as soon as the input becomes invalid.
  expect(shown()).toBe(false);
  expect(hasPoint()).toBe(false);
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expect(shown()).toBe(false);
  expect(text(ctx, 'result-content')).not.toMatch(/PASS|FAIL/);
  expect(hasPoint()).toBe(false);
  const field = ctx.document.getElementById(id);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
});

test('text in a number field', () => {
  setField(ctx, 'scf', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Stress Concentration Factor (SCF): the text entered is not a number. Enter a number from 1 to 10.');
  expect(shown()).toBe(false);
});

test('a stress range times SCF above the method limit is refused', () => {
  setField(ctx, 'stress_range', '400');
  setField(ctx, 'scf', '3');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Stress Range: received 400 MPa with SCF 3, an effective stress range of 1200 MPa. Enter a stress range and SCF whose product is at most 1000 MPa.');
  expect(shown()).toBe(false);
});

test('blank cycles are allowed and give allowable cycles only', () => {
  setField(ctx, 'cycles', '');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(shown()).toBe(true);
  expect(text(ctx, 'result-content')).not.toMatch(/Status/);
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'stress_range', '');
  calculate();
  setField(ctx, 'stress_range', '100');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('stress_range').getAttribute('aria-invalid')).toBeNull();
  expect(shown()).toBe(true);
});

test('a damage just above 1 reads FAIL in words and shows one more digit', () => {
  const N = engine.allowableCycles('B1', 'air', 100).N; // first DNV class, default environment
  setField(ctx, 'cycles', String(Math.round(N * 1.00002)));
  calculate();
  const content = text(ctx, 'result-content');
  expect(content).toMatch(/Status: FAIL/);
  const d = /Fatigue Damage \(D\): ([0-9.]+)/.exec(content)[1];
  expect(d).not.toBe('1.0000');
  expect(d).toMatch(/^1\.0000\d+$/);
});
