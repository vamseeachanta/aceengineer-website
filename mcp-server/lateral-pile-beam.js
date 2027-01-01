'use strict';

// Euler beam on nonlinear lateral springs, shared by lateral_pile_response and pisa_lateral_pile_response.
// Port of digitalmodel.geotechnical.py_curves (Curve.resistance_at, _band_solve, solve_lateral_pile without the
// PISA rotational and base springs) and lateral_pile_cases.DEFAULT_NUMERICS. Not a tool module.
const { RefusedInput } = require('./tools/common');
const { fsum } = require('./numeric');

// digitalmodel lateral_pile_cases.DEFAULT_NUMERICS: solver settings recorded in every result, not engineering limits.
const NUMERICS = {
  nodes: 121, displacement_tolerance_m: 1e-8, force_tolerance_kn: 1e-5, max_iterations: 1000, relaxation: 0.5,
  grid_first_m: 1e-5, grid_ratio: 1.15, grid_points: 100,
};
/** py_curves.Curve.resistance_at: piecewise linear, constant tail, odd reflection. */
function resistanceAt(curve, displacement) {
  const x = Math.abs(displacement);
  const xs = curve.x;
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) { // bisect_right
    const mid = (lo + hi) >> 1;
    if (x < xs[mid]) hi = mid;
    else lo = mid + 1;
  }
  let resistance;
  if (lo === xs.length) resistance = curve.p[curve.p.length - 1];
  else {
    const a = xs[lo - 1];
    const b = xs[lo];
    const pa = curve.p[lo - 1];
    const pb = curve.p[lo];
    resistance = pa + ((pb - pa) * (x - a)) / (b - a);
  }
  return displacement < 0 || Object.is(displacement, -0) ? -resistance : resistance;
}

function grid() {
  const values = [0];
  for (let i = 0; i < NUMERICS.grid_points; i += 1) values.push(NUMERICS.grid_first_m * NUMERICS.grid_ratio ** i);
  return values;
}
// py_curves._band_solve: symmetric positive-definite pentadiagonal system by LDL^T.
function bandSolve(diagonal, first, second, rhs) {
  const n = diagonal.length;
  const pivots = new Array(n).fill(0);
  const l1 = new Array(n).fill(0);
  const l2 = new Array(n).fill(0);
  const forward = rhs.slice();
  for (let i = 0; i < n; i += 1) {
    if (i >= 2) l2[i] = second[i] / pivots[i - 2];
    if (i >= 1) {
      const cross = i >= 2 ? l2[i] * pivots[i - 2] * l1[i - 1] : 0;
      l1[i] = (first[i] - cross) / pivots[i - 1];
    }
    pivots[i] = diagonal[i];
    if (i >= 1) {
      pivots[i] -= l1[i] ** 2 * pivots[i - 1];
      forward[i] -= l1[i] * forward[i - 1];
    }
    if (i >= 2) {
      pivots[i] -= l2[i] ** 2 * pivots[i - 2];
      forward[i] -= l2[i] * forward[i - 2];
    }
    if (!Number.isFinite(pivots[i]) || pivots[i] <= 0) {
      throw new RefusedInput('The soil support is singular or numerically ill-conditioned for these inputs');
    }
  }
  const solution = forward.map((f, i) => f / pivots[i]);
  for (let i = n - 1; i >= 0; i -= 1) {
    if (i + 1 < n) solution[i] -= l1[i + 1] * solution[i + 1];
    if (i + 2 < n) solution[i] -= l2[i + 2] * solution[i + 2];
  }
  return solution;
}

// py_curves.solve_lateral_pile without the PISA rotational and base springs. forceTolerance defaults to the
// digitalmodel value; only a check solve on a finer grid, which meets a round-off floor above 1e-5 kN, passes another.
function solve(depths, ei, curves, shear, moment, forceTolerance = NUMERICS.force_tolerance_kn) {
  const n = depths.length;
  const h = depths[n - 1] / (n - 1);
  if (curves.filter(c => c.p[1] > 0).length < 2) {
    throw new RefusedInput('The soil gives no initial support at two depths; check the layer strengths');
  }
  const weights = new Array(n).fill(h);
  weights[0] = h / 2;
  weights[n - 1] = h / 2;
  const diagonal = new Array(n).fill(0);
  const first = new Array(n).fill(0);
  const second = new Array(n).fill(0);
  const c = ei / h ** 3;
  for (let i = 1; i < n - 1; i += 1) {
    diagonal[i - 1] += c;
    diagonal[i] += 4 * c;
    diagonal[i + 1] += c;
    first[i] -= 2 * c;
    first[i + 1] -= 2 * c;
    second[i + 1] += c;
  }
  const loads = new Array(n).fill(0);
  loads[0] = shear - moment / h;
  loads[1] = moment / h;
  let y = new Array(n).fill(0);
  for (let iteration = 1; iteration <= NUMERICS.max_iterations; iteration += 1) {
    const diag = diagonal.map((dv, i) => {
      const yi = y[i];
      const k = yi ? resistanceAt(curves[i], yi) / yi : curves[i].p[1] / curves[i].x[1];
      return dv + weights[i] * k;
    });
    const candidate = bandSolve(diag, first, second, loads);
    const updated = y.map((old, i) => old + NUMERICS.relaxation * (candidate[i] - old));
    const increment = Math.max(...updated.map((v, i) => Math.abs(v - y[i])));
    y = updated;
    const reaction = curves.map((curve, i) => resistanceAt(curve, y[i]));
    const bending = new Array(n).fill(0);
    for (let i = 1; i < n - 1; i += 1) {
      const force = c * (y[i - 1] - 2 * y[i] + y[i + 1]);
      bending[i - 1] += force;
      bending[i] -= 2 * force;
      bending[i + 1] += force;
    }
    const residual = Math.max(...bending.map((b, i) => Math.abs(b + weights[i] * reaction[i] - loads[i])));
    const forces = weights.map((w, i) => w * reaction[i]);
    const forceBalance = fsum(forces) - shear;
    const momentBalance = fsum(depths.map((z, i) => z * forces[i])) - moment;
    const tol = forceTolerance;
    if (increment <= NUMERICS.displacement_tolerance_m && residual <= tol && Math.abs(forceBalance) <= tol
      && Math.abs(momentBalance) <= tol * depths[n - 1]) {
      return { y, iterations: iteration, residual, forceBalance, momentBalance };
    }
  }
  throw new RefusedInput(`The p-y iteration did not converge in ${NUMERICS.max_iterations} iterations; the load may exceed the soil capacity`);
}

module.exports = { NUMERICS, resistanceAt, grid, bandSolve, solve };
