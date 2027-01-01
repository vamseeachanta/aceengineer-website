'use strict';

// The one comparison with a limit. Every pass/fail verdict and every inclusive range
// check uses it, so that a value exactly at its limit is not failed by binary rounding:
// 0.5 * 10000 * 0.1 ** 2 * 1.5 * 0.7 gives 52.50000000000001, not 52.5.
//
// The tolerance is relative. It covers the rounding of a chain of some millions of
// operations and is a million times finer than the 0.1 % to which inputs are known.
// A value beyond its limit by 1e-6 relative still fails. With a limit of zero nothing
// is allowed for: no negative value passes a minimum of 0.
//
// The choice between two formulas at a stated ratio (for example D/t = 15 in pipe_burst)
// is not a limit. It follows digitalmodel bit for bit, because it changes the number.
const LIMIT_REL_TOL = 1e-9;

const LIMIT_NOTE = 'Verdicts and inclusive range checks treat a value within 1e-9 (relative) of its limit as at the limit, '
  + 'so that rounding in the arithmetic cannot change the verdict. The numbers themselves are not adjusted.';

/** a equals b within rounding (1e-9 relative). Infinity and NaN are never at a limit. */
function same(a, b) {
  const difference = Math.abs(a - b);
  return Number.isFinite(difference) && difference <= LIMIT_REL_TOL * Math.max(Math.abs(a), Math.abs(b));
}

/** value <= limit, with a value at the limit counted as within it. */
const atMost = (value, limit) => value <= limit || same(value, limit);

/** value >= limit, with a value at the limit counted as within it. */
const atLeast = (value, limit) => value >= limit || same(value, limit);

/** value > limit by more than rounding. */
const exceeds = (value, limit) => value > limit && !same(value, limit);

/** value < limit by more than rounding. */
const below = (value, limit) => value < limit && !same(value, limit);

module.exports = { LIMIT_REL_TOL, LIMIT_NOTE, same, atMost, atLeast, exceeds, below };
