/** Bad inputs on the S-N fatigue life calculator (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');

const PAGE = 'fatigue-life-calculator.html';
const BOX = 'fatigueInputRefusal';
const BUTTON = 'button[onclick="calculateFatigue()"]';

let ctx;
beforeEach(async () => { ctx = await loadPage(PAGE); });

function calculate() { click(ctx, BUTTON); }

test('the defaults give a result and no refusal', () => {
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(text(ctx, 'resultValue')).not.toBe('--');
  expect(text(ctx, 'logN')).toMatch(/^\d+\.\d{3}$/);
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'stressRange', '', 'Stress Range is empty. Enter a number greater than 0 and at most 1000 MPa.'],
  ['zero', 'stressRange', '0', 'Stress Range: received 0 MPa. Enter a number greater than 0 and at most 1000 MPa. If it is in kPa, divide by 1000; if it is in psi, divide by 145.04.'],
  ['negative', 'thickness', '-25', 'Plate Thickness: received -25 mm. Enter a number from 3 to 200 mm. A thickness in inches must be multiplied by 25.4 and in m by 1000.'],
  ['other unit', 'thickness', '1', 'Plate Thickness: received 1 mm. Enter a number from 3 to 200 mm. A thickness in inches must be multiplied by 25.4 and in m by 1000.'],
  ['outside the method', 'stressRange', '14500', 'Stress Range: received 14500 MPa. Enter a number greater than 0 and at most 1000 MPa. If it is in kPa, divide by 1000; if it is in psi, divide by 145.04.'],
])('%s input shows no result and names the field', (_, id, value, message) => {
  calculate();
  setField(ctx, id, value);
  // The old result disappears as soon as the input becomes invalid.
  expect(text(ctx, 'resultValue')).toBe('--');
  expect(ctx.document.getElementById('additionalResults').style.display).toBe('none');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expect(text(ctx, 'resultValue')).toBe('--');
  expect(text(ctx, 'logN')).toBe('--');
  expect(text(ctx, 'correctedStress')).toBe('-- MPa');
  expect(ctx.document.getElementById('resultBox').className).not.toMatch(/result-(success|warning)/);
  const field = ctx.document.getElementById(id);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
  expect(ctx.errors).toEqual([]);
});

test('text in a number field', () => {
  setField(ctx, 'stressRange', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Stress Range: the text entered is not a number. Enter a number greater than 0 and at most 1000 MPa.');
  expect(text(ctx, 'resultValue')).toBe('--');
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'thickness', '');
  calculate();
  setField(ctx, 'thickness', '25');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('thickness').getAttribute('aria-invalid')).toBeNull();
  expect(text(ctx, 'resultValue')).not.toBe('--');
  expect(text(ctx, 'resultUnit')).toMatch(/cycles/);
});
