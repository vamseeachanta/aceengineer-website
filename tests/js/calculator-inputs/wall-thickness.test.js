/** Bad inputs on the wall thickness calculator (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');

const PAGE = 'wall-thickness.html';
const BOX = 'wallInputRefusal';
const BUTTON = 'button[onclick="calculateWallThickness()"]';

let ctx;
beforeEach(async () => { ctx = await loadPage(PAGE); });

function calculate() { click(ctx, BUTTON); }

test('the defaults give a result, a PASS in words and no refusal', () => {
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(text(ctx, 'burstValue')).toMatch(/%$/);
  expect(text(ctx, 'burstVerdict')).toMatch(/^PASS/);
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'D_outer', '', 'Pipe Outer Diameter is empty. Enter a number from 0.01 to 2.5 m.'],
  ['zero', 't_wall', '0', 'Wall Thickness: received 0 m. Enter a number from 0.001 to 0.25 m.'],
  ['negative', 'P_i', '-15', 'Internal Pressure: received -15 MPa. Enter a number greater than 0 and at most 100 MPa. If it is in bar, divide by 10.'],
  ['other unit', 'D_outer', '323.8', 'Pipe Outer Diameter: received 323.8 m. Enter a number from 0.01 to 2.5 m. If it is in millimetres, divide by 1000.'],
  ['outside the method', 'df', '0.8', 'Design Factor: received 0.8. Enter a number greater than 0 and at most 0.72. ASME B31.4 allows at most 0.72.'],
])('%s input shows no result and names the field', (_, id, value, message) => {
  calculate();
  setField(ctx, id, value);
  // The old result disappears as soon as the input becomes invalid.
  expect(text(ctx, 'burstValue')).toBe('--');
  expect(text(ctx, 'burstVerdict')).toBe('');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expect(text(ctx, 'burstValue')).toBe('--');
  expect(text(ctx, 'minWallValue')).toBe('--');
  expect(ctx.document.getElementById('burstResult').className).not.toMatch(/result-success/);
  expect(ctx.document.getElementById('wallThicknessChart').getAttribute('data-plotted')).toBeNull();
  const field = ctx.document.getElementById(id);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
});

test('text in a number field', () => {
  setField(ctx, 'SMYS', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Specified Min Yield Strength: the text entered is not a number. Enter a number from 100 to 1000 MPa.');
});

test('a corrosion allowance that leaves no wall is refused, not shown as a fail', () => {
  setField(ctx, 'ca', '0.0127');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Corrosion Allowance: received 0.0127 m, which leaves no wall');
  expect(text(ctx, 'burstVerdict')).toBe('');
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'D_outer', '');
  calculate();
  setField(ctx, 'D_outer', '0.3238');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('D_outer').getAttribute('aria-invalid')).toBeNull();
  expect(text(ctx, 'burstValue')).not.toBe('--');
});

test('a fail reads FAIL in words', () => {
  setField(ctx, 'P_i', '60');
  calculate();
  expect(text(ctx, 'burstVerdict')).toMatch(/^FAIL/);
  expect(ctx.document.getElementById('burstResult').className).toMatch(/result-warning/);
});

test('the message link takes keyboard focus to the refused field', () => {
  setField(ctx, 't_wall', '');
  calculate();
  const link = ctx.document.querySelector(`#${BOX} a[href="#t_wall"]`);
  link.dispatchEvent(new ctx.window.MouseEvent('click', { bubbles: true, cancelable: true }));
  expect(ctx.document.activeElement.id).toBe('t_wall');
});

test('an edit that breaks a relation between fields clears the old PASS at once', () => {
  calculate();
  expect(text(ctx, 'burstVerdict')).toMatch(/^PASS/);
  // 0.02 m is inside the corrosion allowance range but leaves no wall of 0.0127 m.
  setField(ctx, 'ca', '0.02');
  expect(text(ctx, 'burstValue')).toBe('--');
  expect(text(ctx, 'burstVerdict')).toBe('');
});

test('the collapse comparison identifies its implementation and assumed API clause', () => {
  const note = ctx.document.querySelector('.reference-note').textContent;
  expect(note).toMatch(/api_collapse_pressure.*assumed reference.*API RP 1111 \(2009\) 4\.3\.2\.1/);
  expect(note).toMatch(/21\.67 MPa.*15\.17 MPa.*0\.33/);
});
