/** Unit tests of assets/js/calculator-inputs.js (PRO-124). @jest-environment node */
const C = require('../../../assets/js/calculator-inputs.js');

const D = { id: 'D', label: 'Pipe Outer Diameter', unit: 'm', min: 0.01, max: 2.5, hint: 'If it is in millimetres, divide by 1000.' };

describe('check', () => {
  test('blank names the field and what is allowed with its unit', () => {
    expect(C.check('', D).error).toBe('Pipe Outer Diameter is empty. Enter a number from 0.01 to 2.5 m.');
  });
  test('text the browser cannot read as a number', () => {
    expect(C.check('', D, true).error).toBe('Pipe Outer Diameter: the text entered is not a number. Enter a number from 0.01 to 2.5 m.');
  });
  test('text in a text field is quoted', () => {
    expect(C.check('abc', D).error).toBe('Pipe Outer Diameter: received "abc", which is not a number. Enter a number from 0.01 to 2.5 m.');
  });
  test('zero and negative values are refused with the value received', () => {
    expect(C.check('0', D).error).toBe('Pipe Outer Diameter: received 0 m. Enter a number from 0.01 to 2.5 m. If it is in millimetres, divide by 1000.');
    expect(C.check('-0.3', D).error).toMatch(/^Pipe Outer Diameter: received -0.3 m\./);
  });
  test('a value in the other unit gets the unit-slip hint', () => {
    expect(C.check('323.8', D).error).toBe('Pipe Outer Diameter: received 323.8 m. Enter a number from 0.01 to 2.5 m. If it is in millimetres, divide by 1000.');
  });
  test('a value too large to represent', () => {
    expect(C.check('1e400', D).error).toBe('Pipe Outer Diameter: received a number too large to represent. Enter a number from 0.01 to 2.5 m.');
  });
  test('exclusive bounds and whole numbers', () => {
    const P = { label: 'Pressure', unit: 'MPa', minExclusive: 0, max: 100 };
    expect(C.check('0', P).error).toBe('Pressure: received 0 MPa. Enter a number greater than 0 and at most 100 MPa.');
    const N = { label: 'Count', integer: true, min: 1 };
    expect(C.check('2.5', N).error).toBe('Count: received 2.5, which is not a whole number. Enter a whole number at least 1.');
  });
  test('a valid value passes unchanged', () => {
    expect(C.check(' 0.3238 ', D)).toEqual({ value: 0.3238 });
  });
});

describe('ratioText', () => {
  test('a fail that rounds to the limit shows one more digit', () => {
    expect(C.ratioText(1.004, false)).toBe('1.004');
    expect(C.ratioText(1.0004, false)).toBe('1.0004');
    expect(C.ratioText(1.004, false, 1, 1, 100)).toBe('100.4');
  });
  test('otherwise the digits are unchanged', () => {
    expect(C.ratioText(1.04, false)).toBe('1.04');
    expect(C.ratioText(0.999, true)).toBe('1.00');
    expect(C.ratioText(0.5, true, 1, 1, 100)).toBe('50.0');
  });
  test('an infinite ratio is described', () => {
    expect(C.ratioText(Infinity, false)).toBe('above any finite limit');
  });
});

describe('ratioText below a limit and nonZeroText', () => {
  test('a life under the design life never reads as the design life', () => {
    expect(C.ratioText(19.96, false, 1, 20, 1, true)).toBe('19.96');
    expect(C.ratioText(19.6, false, 1, 20, 1, true)).toBe('19.6');
    expect(C.ratioText(20.04, true, 1, 20, 1, true)).toBe('20.0');
  });
  test('a value that rounds to zero shows its sign', () => {
    expect(C.nonZeroText(-0.004, '-0.0', 5)).toBe('-0.004');
    expect(C.nonZeroText(-245.2, '-245.2', 5)).toBe('-245.2');
    expect(C.nonZeroText(0, '0.0', 5)).toBe('0.0');
  });
});
