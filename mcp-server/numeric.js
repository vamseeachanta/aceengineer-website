'use strict';

// Numeric helpers that reproduce the Python behaviour the ported tools rely on,
// so the JS results match the digitalmodel functions to the last few bits.

/**
 * Python-style rounding at the nonnegative decimal precisions used by the tools.
 */
function pyRound(x, ndigits) {
  if (!Number.isInteger(ndigits) || ndigits < 0 || ndigits > 100) throw new RangeError('ndigits must be 0 to 100');
  if (!Number.isFinite(x) || Number.isInteger(x)) return x;
  const magnitude = Math.abs(x);
  const binaryUnits = magnitude * 2 ** (ndigits + 1);
  // toFixed rounds exact ties away from zero. A half-unit in decimal has
  // 2*x*10^n = binaryUnits * 5^n odd. Since 5^n = 1 mod 4, a remainder
  // of 1 identifies exactly the ties whose lower decimal digit is even.
  if (binaryUnits % 4 === 1) {
    const even = BigInt(binaryUnits) * 5n ** BigInt(ndigits) / 2n;
    const rounded = Number(`${even}e-${ndigits}`);
    return x < 0 ? -rounded : rounded;
  }
  return Number(x.toFixed(ndigits));
}

/** Python's math.fsum: the correctly rounded sum (Shewchuk). */
function fsum(values) {
  const partials = [];
  for (let x of values) {
    let i = 0;
    for (let j = 0; j < partials.length; j += 1) {
      let y = partials[j];
      if (Math.abs(x) < Math.abs(y)) { const t = x; x = y; y = t; }
      const hi = x + y;
      const lo = y - (hi - x);
      if (lo) { partials[i] = lo; i += 1; }
      x = hi;
    }
    partials.length = i;
    partials.push(x);
  }
  let n = partials.length;
  let hi = 0;
  if (n > 0) {
    n -= 1;
    hi = partials[n];
    let lo = 0;
    while (n > 0) {
      const x = hi;
      n -= 1;
      const y = partials[n];
      hi = x + y;
      const yr = hi - x;
      lo = y - yr;
      if (lo) break;
    }
    if (n > 0 && ((lo < 0 && partials[n - 1] < 0) || (lo > 0 && partials[n - 1] > 0))) {
      const y = lo * 2;
      const x = hi + y;
      const yr = x - hi;
      if (y === yr) hi = x;
    }
  }
  return hi;
}

/** numpy.percentile(values, q) with the default 'linear' method. */
function percentile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const virtualIndex = (n - 1) * (q / 100);
  const previous = Math.min(Math.max(Math.floor(virtualIndex), 0), n - 1);
  const next = Math.min(previous + 1, n - 1);
  const t = virtualIndex - Math.floor(virtualIndex);
  const a = sorted[previous];
  const b = sorted[next];
  const diff = b - a;
  return t >= 0.5 ? b - diff * (1 - t) : a + diff * t;
}

/**
 * Least-squares straight line y = slope * x + intercept, with numpy.polyfit's result.
 * Domain: xs and ys are equal-length arrays (length >= 2) of finite numbers with
 * nonconstant xs; yErrors, if given, holds a finite nonnegative bound on the absolute
 * error already in each ys[i] (for example from a logarithm or reciprocal). Only
 * validated callers use it; decline-eur.js checks its inputs with validate().
 */
function linearFit(xs, ys, yErrors = null) {
  const n = xs.length;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  // Subtract one observed level before summing. In a near-flat history,
  // rounding the mean of the original levels can reverse the fitted trend.
  const offsets = ys.map(y => y - ys[0]);
  const meanOffset = fsum(offsets) / n;
  let sxx = 0;
  let sxy = 0;
  let sumAbsXY = 0;
  let inputError = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const xy = dx * (offsets[i] - meanOffset);
    sxx += dx * dx;
    sxy += xy;
    sumAbsXY += Math.abs(xy);
    if (yErrors) inputError += Math.abs(dx) * yErrors[i];
  }
  // Bound cancellation in the covariance sum without discarding small, consistent trends.
  // An error e[i] in ys[i] moves the sum by sum(dx[i] * e[i]) (sum(dx) is zero), so a
  // covariance within twice that bound cannot be told apart from zero.
  const covarianceError = n * Number.EPSILON * sumAbsXY + 2 * inputError;
  if (Math.abs(sxy) <= covarianceError) sxy = 0;
  const slope = sxy / sxx;
  // The intercept extrapolates from meanX back to zero. Propagate the covariance
  // error through the slope, allowing also for rounding in the sum of squares.
  const slopeError = covarianceError / sxx + n * Number.EPSILON * Math.abs(slope);
  const extrapolationError = Math.abs(meanX) * slopeError;
  return { slope, intercept: ys[0] + (meanOffset - slope * meanX), extrapolationError };
}

/** Python's math.ulp: the gap from |x| to the next larger double (finite x). */
function ulp(x) {
  const a = Math.abs(x);
  if (!Number.isFinite(a)) return a;
  if (a === Number.MAX_VALUE) return a - nextDown(a);
  return nextUp(a) - a;
}

function nextUp(a) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, a);
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0);
}

function nextDown(a) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, a);
  view.setBigUint64(0, view.getBigUint64(0) - 1n);
  return view.getFloat64(0);
}

module.exports = { pyRound, fsum, percentile, linearFit, ulp };
