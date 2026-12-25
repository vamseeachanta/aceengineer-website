/**
 * Bad inputs on the drilling rig selector (PRO-124). The numeric fields are optional minimum
 * filters: blank and 0 mean "no minimum" and are valid; a negative value or text is refused and
 * no shortlist is shown beside it. The page gives no pass or fail. @jest-environment node
 */
const { loadPage, setField, refusalText, text } = require('./harness');

const PAGE = 'drilling-rig-selector.html';
const BOX = 'rigInputRefusal';

let ctx;
beforeAll(async () => { ctx = await loadPage(PAGE); });
// One page load for the file; each test puts back the field it changed.
let touched = [];
function set(id, value, options) { touched.push(id); setField(ctx, id, value, options); }
afterEach(() => {
  [...new Set(touched)].forEach((id) => setField(ctx, id, ''));
  touched = [];
});

function rows() { return ctx.document.querySelectorAll('#tbl tbody tr').length; }
function expectNoShortlist() {
  expect(rows()).toBe(0);
  expect(ctx.document.querySelectorAll('#chartwrap circle').length).toBe(0);
  expect(text(ctx, 'count')).toBe('No rigs shown: a filter is refused');
}

test('the page lists every rig with no refusal', () => {
  expect(refusalText(ctx, BOX)).toBe('');
  expect(text(ctx, 'count')).toMatch(/^(\d+) of \1 rigs$/);
  expect(rows()).toBeGreaterThan(0);
  expect(ctx.errors).toEqual([]);
});

test('blank and zero minimums are valid and filter nothing', () => {
  const all = rows();
  set('f-wd', '0');
  expect(refusalText(ctx, BOX)).toBe('');
  expect(rows()).toBe(all);
  set('f-wd', '');
  expect(rows()).toBe(all);
});

test.each([
  ['negative', 'f-wd', '-500', 'Min water depth: received -500 ft. Enter a number at least 0 ft.'],
  ['negative', 'f-mp', '-1', 'Min moonpool length: received -1 m. Enter a number at least 0 m.'],
  ['not a whole number', 'f-poB', '12.5', 'Min quarters: received 12.5 persons, which is not a whole number. Enter a whole number at least 0 persons.'],
])('%s %s clears the shortlist and names the field', (_, id, value, message) => {
  set(id, value);
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expectNoShortlist();
  const field = ctx.document.getElementById(id);
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
});

test('text in a number field is refused instead of being read as no filter', () => {
  set('f-hook', 'abc', { badInput: true });
  expect(refusalText(ctx, BOX)).toContain('Min hookload: the text entered is not a number. Enter a number at least 0 kips.');
  expectNoShortlist();
});

test('correcting the filter removes the refusal and shows the shortlist', () => {
  set('f-leg', '-10');
  expectNoShortlist();
  set('f-leg', '400');
  expect(refusalText(ctx, BOX)).toBe('');
  expect(ctx.document.getElementById('f-leg').getAttribute('aria-invalid')).toBeNull();
  expect(rows()).toBeGreaterThan(0);
  expect(text(ctx, 'count')).toMatch(/^\d+ of \d+ rigs$/);
});

test('the quarters filter now updates the shortlist when it changes', () => {
  const all = rows();
  set('f-poB', '200');
  expect(rows()).toBeLessThan(all);
});
