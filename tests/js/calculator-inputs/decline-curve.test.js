/** Bad inputs on the decline curve and EUR calculator (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');

const PAGE = 'decline-curve.html';
const BOX = 'declineInputRefusal';
const BUTTON = 'button[onclick="calculateDecline()"]';

let ctx;
beforeEach(async () => { ctx = await loadPage(PAGE); });

function calculate() { click(ctx, BUTTON); }
function horizonMode() {
  ctx.document.getElementById('limitMode').value = 'horizon';
  ctx.document.getElementById('limitMode').dispatchEvent(new ctx.window.Event('change', { bubbles: true }));
}
function expectNoResult() {
  expect(text(ctx, 'resultValue')).toBe('--');
  expect(text(ctx, 'eurValue')).toBe('--');
  expect(text(ctx, 'timeValue')).toBe('-- yr');
  expect(ctx.document.getElementById('declineChart').getAttribute('data-plotted')).toBeNull();
}

test('the defaults give a result and no refusal', () => {
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(text(ctx, 'resultValue')).toBe('3.287e+6');
  expect(text(ctx, 'regimeValue')).toBe('exponential');
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'qi', '', 'Initial Rate qi is empty. Enter a number greater than 0.'],
  ['zero', 'Di_pct', '0', 'Initial Nominal Decline Di: received 0 % per year. Enter a number greater than 0 % per year.'],
  ['negative', 'qLim', '-5', 'Economic Limit Rate qlim: received -5. Enter a number greater than 0. Use the same rate unit as the initial rate.'],
  ['outside the method', 'b', '1.5', 'b-exponent: received 1.5. Enter a number from 0 to 1. The Arps method on this page covers 0 (exponential) to 1 (harmonic).'],
])('%s input shows no result and names the field', (_, id, value, message) => {
  calculate();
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
  setField(ctx, 'qi', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Initial Rate qi: the text entered is not a number. Enter a number greater than 0.');
  expectNoResult();
});

test('a horizon in months (the other unit) is refused with the conversion', () => {
  horizonMode();
  setField(ctx, 'tHorizon', '240');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Forecast Horizon: received 240 years. Enter a number greater than 0 and at most 50 years. If it is in months, divide by 12.');
  expectNoResult();
});

test('an economic limit at or above the initial rate is refused, not shown as never reached', () => {
  setField(ctx, 'qLim', '1000');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Economic Limit Rate qlim: received 1000, which is not below the Initial Rate qi (1000).');
  expect(text(ctx, 'timeValue')).not.toMatch(/never reaches/);
  expectNoResult();
});

test('the hidden limit input does not refuse or clear: the horizon is ignored in rate mode', () => {
  calculate();
  setField(ctx, 'tHorizon', '');
  expect(text(ctx, 'resultValue')).not.toBe('--');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
});

test('switching to a limit mode whose input is invalid clears the old result', () => {
  setField(ctx, 'tHorizon', '-1');
  calculate();
  expect(text(ctx, 'resultValue')).not.toBe('--');
  horizonMode();
  expectNoResult();
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'qi', '');
  calculate();
  setField(ctx, 'qi', '1000');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('qi').getAttribute('aria-invalid')).toBeNull();
  expect(text(ctx, 'resultValue')).toBe('3.287e+6');
});

test('no alert() is used for input checks', () => {
  setField(ctx, 'b', '');
  calculate();
  expect(ctx.errors.filter((e) => e.startsWith('alert:'))).toEqual([]);
});

test('when Plotly arrives late only the current result is drawn', () => {
  const { window, document, plots } = ctx;
  const plotly = window.Plotly;
  const originalRate = document.getElementById('qi').value;
  window.Plotly = undefined;
  calculate();
  expect(text(ctx, 'resultValue')).not.toBe('--');
  setField(ctx, 'qi', '');
  expectNoResult();
  window.Plotly = plotly;
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  expect(plots).toEqual([]);

  setField(ctx, 'qi', originalRate);
  window.Plotly = undefined;
  calculate();
  expect(plots).toEqual([]);
  window.Plotly = plotly;
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  expect(plots).toEqual(['declineChart']);
  expect(ctx.errors).toEqual([]);
});
