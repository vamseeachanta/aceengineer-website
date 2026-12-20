/** Bad inputs on the dynamometer card screen (PRO-124). @jest-environment node */
const { loadPage, setField, click, refusalText, text } = require('./harness');

const PAGE = 'dynacard-diagnostics.html';
const BOX = 'dynacardInputRefusal';
const BUTTON = '#screenBtn';

let ctx;
beforeAll(async () => { ctx = await loadPage(PAGE); });

function screen() { click(ctx, BUTTON); }
function source(value) { setField(ctx, 'cardSource', value); }
function shortlistCount() { return ctx.document.querySelectorAll('#shortlist .match-row').length; }
function featureCount() { return ctx.document.querySelectorAll('#featureTable tbody tr').length; }
function drawn() { return ctx.document.querySelectorAll('#cardSvg path').length; }

function expectNoResult() {
  expect(shortlistCount()).toBe(0);
  expect(featureCount()).toBe(0);
  expect(drawn()).toBe(0);
  expect(text(ctx, 'fullRanking')).toBe('');
  // The accessible name of the figure stays.
  expect(ctx.document.getElementById('cardSvgTitle')).not.toBeNull();
}

function expectResult() {
  expect(refusalText(ctx, BOX)).toBe('');
  expect(shortlistCount()).toBe(3);
  expect(featureCount()).toBeGreaterThan(0);
  expect(drawn()).toBe(1);
}

function goodCard() {
  const lines = ['position, load'];
  for (let i = 0; i < 40; i += 1) {
    const t = (2 * Math.PI * i) / 40;
    lines.push(`${(50 - 50 * Math.cos(t)).toFixed(3)}, ${(5000 + 2000 * Math.sin(t)).toFixed(1)}`);
  }
  return lines.join('\n');
}

beforeEach(() => {
  source('reference');
  setField(ctx, 'seedInput', '0');
  screen();
});

test('the page screens the canonical reference card on load and on request', () => {
  expectResult();
  expect(ctx.errors).toEqual([]);
});

test.each([
  ['blank', '', 'Draw is empty. Enter a whole number from 0 to 9999.'],
  ['negative', '-3', 'Draw: received -3. Enter a whole number from 0 to 9999.'],
  ['not whole', '2.5', 'Draw: received 2.5, which is not a whole number. Enter a whole number from 0 to 9999.'],
  ['outside the limits', '10000', 'Draw: received 10000. Enter a whole number from 0 to 9999.'],
])('%s draw shows no shortlist and names the field', (_, value, message) => {
  expectResult();
  setField(ctx, 'seedInput', value);
  // The old screen disappears as soon as the input becomes invalid.
  expectNoResult();
  screen();
  expect(refusalText(ctx, BOX)).toContain('Input refused. No result is shown.');
  expect(refusalText(ctx, BOX)).toContain(message);
  expectNoResult();
  const field = ctx.document.getElementById('seedInput');
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(field.getAttribute('aria-describedby')).toContain(BOX);
  expect(ctx.document.getElementById(BOX).getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
  expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
});

test('zero is the canonical draw, and a correction clears the refusal', () => {
  setField(ctx, 'seedInput', '');
  screen();
  setField(ctx, 'seedInput', '0');
  screen();
  expectResult();
  expect(ctx.document.getElementById('seedInput').getAttribute('aria-invalid')).toBeNull();
});

test('text in the draw field', () => {
  setField(ctx, 'seedInput', 'abc', { badInput: true });
  screen();
  expect(refusalText(ctx, BOX)).toContain('Draw: the text entered is not a number. Enter a whole number from 0 to 9999.');
  expectNoResult();
});

describe('a pasted card', () => {
  test.each([
    ['empty', '', 'Pump card data: no position, load pairs were found.'],
    ['too short', '0, 1\n1, 2\n2, 3', 'Pump card data: received 3 position, load pairs; at least twelve are needed.'],
    ['text in the data', goodCard().split('\n').map((l, i) => (i === 4 ? '9.549, five thousand' : l)).join('\n'),
      'Pump card data: line 5 reads "9.549, five thousand", which is not a position, load pair of numbers.'],
    ['no extent', Array.from({ length: 12 }, (_, i) => `${i}, 100`).join('\n'),
      'Pump card data: the card has no extent; position and load must both vary over the stroke.'],
  ])('%s card is refused with no shortlist', (_, data, message) => {
    source('paste');
    expectNoResult();
    setField(ctx, 'cardData', data);
    screen();
    expect(refusalText(ctx, BOX)).toContain(message);
    expect(refusalText(ctx, BOX)).toContain('Enter one position, load pair per line, at least twelve pairs over one complete stroke.');
    expectNoResult();
    const field = ctx.document.getElementById('cardData');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(ctx.document.activeElement.getAttribute('role')).toBe('alert');
    expect(ctx.document.activeElement.querySelector(`a[href="#${field.id}"]`)).not.toBeNull();
  });

  test('a good card with a header is screened; editing it into a bad card clears the screen', () => {
    source('paste');
    setField(ctx, 'cardData', goodCard());
    screen();
    expectResult();
    expect(ctx.document.getElementById('cardData').getAttribute('aria-invalid')).toBeNull();
    setField(ctx, 'cardData', goodCard() + '\n12, oops');
    expectNoResult();
    screen();
    expect(refusalText(ctx, BOX)).toContain('Pump card data: line 42 reads "12, oops"');
  });
});
