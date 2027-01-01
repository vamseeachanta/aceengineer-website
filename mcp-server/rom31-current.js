'use strict';

// ROM 3.1-99 Table 4.2 beam current factor C_CT against depth/draft: the one copy of the curve and its interpolation,
// used by tug_rom31_beam_coefficients (water_depth_m) and tug_rom31_current_factor, so the two cannot disagree.
// Port of digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor (digitalmodel #8636).

const { atMost, below } = require('./limits');
const { ulp } = require('./numeric');
const { validate } = require('./validate');

// rom31_beam_coefficients.CURRENT_TRANSVERSE_FACTOR_CURVE: assumed Table 4.2 graph readings (p. 134), pending
// verification. Rows are (depth/draft, C_CT, reading uncertainty in C_CT); 1.06 at 7.0 is an assumed endpoint.
const CCT_CURVE = Object.freeze([
  [1.2, 5.46, 0.10], [1.3, 4.88, 0.10], [1.4, 4.47, 0.10], [1.5, 4.08, 0.10],
  [1.6, 3.78, 0.10], [1.7, 3.46, 0.10], [1.8, 3.18, 0.10], [1.9, 2.87, 0.10],
  [2.0, 2.61, 0.10], [2.2, 2.26, 0.05], [2.5, 1.93, 0.03], [3.0, 1.67, 0.03],
  [3.5, 1.50, 0.03], [4.0, 1.36, 0.03], [4.5, 1.25, 0.03], [5.0, 1.17, 0.03],
  [5.5, 1.10, 0.03], [6.0, 1.07, 0.07], [7.0, 1.06, 0.06],
].map(row => Object.freeze(row)));
const CCT_FIRST = CCT_CURVE[0][0];
const CCT_LAST = CCT_CURVE[CCT_CURVE.length - 1][0];

const length = { type: 'number', exclusiveMinimum: 0 };
const lengths = {
  type: 'object',
  required: ['depth', 'draft'],
  properties: { depth: length, draft: length },
};

/**
 * Depth and draft must be positive finite numbers in the same units.
 * Their ratio must be finite and at least 1.2 within the relative tolerance of limits.js.
 */
function currentTransverseFactor(depth, draft) {
  const error = validate(lengths, { depth, draft });
  if (error) throw new RangeError(error);
  const ratio = depth / draft;
  if (!Number.isFinite(ratio) || below(ratio, CCT_FIRST)) {
    throw new RangeError(`depth/draft ${ratio} is outside the Table 4.2 curve domain (finite, at least 1.2)`);
  }
  const gaps = [];
  if (!atMost(ratio, CCT_LAST)) {
    gaps.push('Beyond depth/draft 7.0 the deep-water value 1.00 is assumed');
    return { ratio, value: 1.0, uncertainty: null, gaps };
  }
  const r = Math.min(Math.max(ratio, CCT_FIRST), CCT_LAST);
  if (r > CCT_CURVE[CCT_CURVE.length - 2][0]) {
    gaps.push('C_CT 1.06 at 7.0 is an assumed endpoint outside the sampled stroke');
  }
  for (const [x, value, uncertainty] of CCT_CURVE) {
    if (Math.abs(r - x) <= ulp(x)) return { ratio, value, uncertainty, gaps };
  }
  for (let i = 0; i + 1 < CCT_CURVE.length; i += 1) {
    const [x0, y0, u0] = CCT_CURVE[i];
    const [x1, y1, u1] = CCT_CURVE[i + 1];
    if (x0 < r && r < x1) {
      const t = (r - x0) / (x1 - x0);
      const value = y0 + t * (y1 - y0);
      const uncertainty = Math.max(u0, u1, r >= 5.8 ? value - 1.0 : 0.0);
      return { ratio, value, uncertainty, gaps };
    }
  }
  throw new Error('unreachable');
}

module.exports = { CCT_CURVE, CCT_FIRST, CCT_LAST, currentTransverseFactor };
