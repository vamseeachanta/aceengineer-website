'use strict';

// Numeric helpers that reproduce the Python behaviour the ported tools rely on,
// so the JS results match the digitalmodel functions to the last few bits.

/**
 * Python's round(x, ndigits) for floats: the exact binary value is rounded to
 * ndigits decimals, and an exact tie goes to the even digit.
 */
function pyRound(x, ndigits) {
  if (!Number.isFinite(x)) return x;
  if (x === 0) return 0;
  const negative = x < 0;
  // toFixed(100) is the exact decimal expansion for every value this code
  // rounds (|x| between about 1e-30 and 1e21).
  const text = Math.abs(x).toFixed(100);
  const [whole, fraction] = text.split('.');
  const kept = fraction.slice(0, ndigits);
  const rest = fraction.slice(ndigits);
  let up;
  if (rest[0] > '5') up = true;
  else if (rest[0] < '5') up = false;
  else if (/[1-9]/.test(rest.slice(1))) up = true;
  else {
    const last = ndigits > 0 ? kept[kept.length - 1] : whole[whole.length - 1];
    up = Number(last) % 2 === 1;
  }
  let digits = whole + kept;
  if (up) {
    const chars = digits.split('');
    let i = chars.length - 1;
    while (i >= 0) {
      if (chars[i] === '9') { chars[i] = '0'; i -= 1; } else { chars[i] = String(Number(chars[i]) + 1); break; }
    }
    digits = (i < 0 ? '1' : '') + chars.join('');
  }
  const intLength = digits.length - ndigits;
  const value = Number(`${digits.slice(0, intLength)}.${digits.slice(intLength) || '0'}`);
  return negative ? -value : value;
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

/** Least-squares straight line y = slope * x + intercept, with numpy.polyfit's result. */
function linearFit(xs, ys) {
  const n = xs.length;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    sxx += dx * dx;
    sxy += dx * (ys[i] - meanY);
  }
  const slope = sxy / sxx;
  return { slope, intercept: meanY - slope * meanX };
}

module.exports = { pyRound, fsum, percentile, linearFit };
