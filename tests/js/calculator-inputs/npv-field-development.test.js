/** Bad inputs on the NPV field development calculator (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');

const PAGE = 'npv-field-development.html';
const BOX = 'npvInputRefusal';
const BUTTON = 'button.btn-calculate';

let ctx;
beforeEach(async () => { ctx = await loadPage(PAGE); });

function calculate() { click(ctx, BUTTON); }
function card() { return ctx.document.getElementById('results-card'); }
function expectNoResult() {
  expect(card().style.display).toBe('none');
  expect(text(ctx, 'result-content')).toBe('');
  expect(text(ctx, 'result-content')).not.toMatch(/VIABLE/);
  expect(ctx.document.getElementById('cashflow-chart').getAttribute('data-plotted')).toBeNull();
}

test('the defaults give a result, NOT VIABLE in words and no refusal', () => {
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(card().style.display).toBe('block');
  expect(text(ctx, 'result-content')).toContain('$-245.2 M');
  expect(text(ctx, 'result-content')).toContain('Project Status: NOT VIABLE');
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', 'oil_price', '', 'Oil Price is empty. Enter a number greater than 0 $/bbl.'],
  ['zero', 'capex', '0', 'Total CAPEX: received 0 $M. Enter a number greater than 0 and at most 1000000 $M. If it is in dollars, divide by 1,000,000.'],
  ['negative', 'discount_rate', '-5', 'Discount Rate: received -5 %. Enter a number at least 0 %.'],
  ['other unit', 'capex', '500000000', 'Total CAPEX: received 500000000 $M. Enter a number greater than 0 and at most 1000000 $M. If it is in dollars, divide by 1,000,000.'],
  ['outside the limits', 'royalty_rate', '100', 'Royalty Rate: received 100 %. Enter a number at least 0 and less than 100 %.'],
  ['not a whole number', 'project_years', '20.5', 'Project Duration: received 20.5 years, which is not a whole number. Enter a whole number at least 1 years.'],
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
  setField(ctx, 'opex', 'abc', { badInput: true });
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Annual OPEX: the text entered is not a number. Enter a number from 0 to 1000000 $M.');
  expectNoResult();
});

test('several refused fields are all named, focus goes to the first', () => {
  setField(ctx, 'initial_rate', '0');
  setField(ctx, 'tax_rate', '');
  calculate();
  expect(refusalText(ctx, BOX)).toContain('Initial Production Rate: received 0 bbl/day. Enter a number greater than 0 bbl/day.');
  expect(refusalText(ctx, BOX)).toContain('Tax Rate is empty. Enter a number at least 0 and less than 100 %.');
  expect(ctx.document.activeElement.querySelector('a').getAttribute('href')).toBe('#initial_rate');
});

test('correcting the input removes the refusal and shows the result', () => {
  setField(ctx, 'oil_price', '');
  calculate();
  setField(ctx, 'oil_price', '70');
  calculate();
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('oil_price').getAttribute('aria-invalid')).toBeNull();
  expect(text(ctx, 'result-content')).toContain('$-245.2 M');
});

test('a viable case reads VIABLE in words, a failing one NOT VIABLE', () => {
  setField(ctx, 'initial_rate', '40000');
  setField(ctx, 'capex', '2000');
  setField(ctx, 'opex', '120');
  calculate();
  expect(text(ctx, 'result-content')).toMatch(/Project Status: VIABLE/);
  setField(ctx, 'oil_price', '20');
  calculate();
  expect(text(ctx, 'result-content')).toMatch(/Project Status: NOT VIABLE/);
});

test('an NPV that rounds to 0.0 beside NOT VIABLE shows more digits', () => {
  calculate();
  const npvText = (npv) => ctx.window.eval(`CalcInputs.nonZeroText(${npv}, formatMoney(${npv}), 5)`);
  expect(npvText(-0.04)).toBe('-0.04');
  expect(npvText(-0.004)).toBe('-0.004');
  expect(npvText(0.04)).toBe('0.04');
  expect(npvText(-245.166)).toBe('-245.2');
  expect(npvText(0)).toBe('0.0');
});
