'use strict';

const { number: n } = require('./report-answer');
const { fsum } = require('../../mcp-server/numeric');
const { suppliedValues } = require('../../mcp-server/code-values');

// Only derive intermediate quantities needed to explain the saved result.
// Keep every reported output and verdict from the verified reply.
function pipe(i, r, pass) {
  const { outside_diameter_m: d, wall_thickness_m: t, fabrication_tolerance_pct: tol = 0,
    corrosion_allowance_m: c = 0, temperature_derating_mpa: loss = 0 } = i;
  const wall = n(r.t1_m * 1000);
  const strength = n(r.f_cb_mpa);
  const factor = n(r.resistance_factor);
  const { alpha_u = 0.96, gamma_inc = '1.10', gamma_m = 1.15, system_pressure_test_factor = 1.03 } = suppliedValues(i);
  const fy = n((i.smys_mpa - loss) * alpha_u);
  const fu = n((i.smts_mpa - loss) * alpha_u);
  const steps = [
    ['Diameter ratio', `D/t = ${n(d * 1000)} / ${n(t * 1000)} = ${n(r.d_over_t)}`],
    ['Minimum wall', `t₁ = t (1 − δ/100) − t_corr = ${n(t * 1000)} × (1 − ${n(tol)}/100) − ${n(c * 1000)} = ${wall} mm`],
    ['Yield strength', `f_y = ${alpha_u} × (${n(i.smys_mpa)} − ${n(loss)}) = ${fy} MPa`],
    ['Tensile strength', `f_u = ${alpha_u} × (${n(i.smts_mpa)} − ${n(loss)}) = ${fu} MPa`],
    ['Burst strength', `f_cb = min(f_y, f_u / 1.15) = min(${fy}, ${fu} / 1.15) = ${strength} MPa`],
    ['Burst resistance', `p_b = [2 × ${wall} / (${n(d * 1000)} − ${wall})] × ${strength} × 2/√3 = ${n(r.burst_resistance_mpa)} MPa`],
    ['Resistance factor', i.safety_class === 'low' ? `k = ${system_pressure_test_factor} × ${n(r.gamma_sc)} = ${factor} (assumed test factor)` : `k = γ_SC = ${factor}`],
    ['Allowable design pressure', `p_allow = p_b / (γ_inc × γ_m × k) = ${n(r.burst_resistance_mpa)} / (${gamma_inc} × ${gamma_m} × ${factor}) = ${n(r.allowable_design_pressure_mpa)} MPa`],
  ];
  if (i.design_pressure_mpa != null) {
    steps.push(['Pressure ratio', `p_d / p_allow = ${n(i.design_pressure_mpa)} / ${n(r.allowable_design_pressure_mpa)} = ${ratio(r.design_pressure_to_allowable, pass)}`]);
  }
  return steps;
}

function ratio(value, passes) {
  if (passes == null) return n(value) + ' (no verdict)';
  const note = !passes && n(value) === '1' ? ' (above the limit before rounding)' : '';
  return n(value, false, !passes) + (passes ? ' ≤ 1' : ' > 1') + note;
}

function divisor(value) {
  const digits = n(value);
  return digits.includes('×') ? '(' + digits + ')' : digits;
}

// A curve intercept as tabulated or supplied: up to six significant figures, never rounded to four.
const exponent = value => String(Number(value.toPrecision(6)));

function fatigue(i, r, pass) {
  const { m1, m2, log10_a1: logA, log10_a2: logA2, slope_change_cycles: knee, thickness_exponent_k: k, reference_thickness_mm: ref } = r.sn_curve;
  const factor = Math.max(i.thickness_mm / ref, 1) ** k;
  const a = 10 ** logA;
  const sd = knee && 10 ** ((logA - Math.log10(knee)) / m1);
  const steps = [
    ['Thickness factor', `F = max(1, ${n(i.thickness_mm)} / ${n(ref)})^${n(k)} = ${n(factor)}`],
    ['Curve coefficient', `Use a₁ ≈ ${n(a)} from the unrounded first intercept for class ${i.detail_class} (stress in MPa).`],
  ];
  if (knee) {
    const second = logA2 != null ? ` with log a₂ = ${exponent(logA2)}` : '';
    steps.push(['Slope change', `S_D = (${n(a)} / ${divisor(knee)})^(1/${n(m1)}) = ${n(sd)} MPa. Use m = ${n(m2)}${second} below this stress and ${n(m1)} otherwise.`]);
  }
  // Work a bin on each occupied slope. The sum always covers all occupied bins.
  const slopes = new Set();
  for (const b of r.bins) {
    const s = n(b.thickness_corrected_stress_range_mpa);
    const m = knee && b.thickness_corrected_stress_range_mpa < sd ? m2 : m1;
    if (slopes.has(m)) continue;
    slopes.add(m);
    const cycles = n(b.allowable_cycles);
    // Below the knee the tool uses the tabulated second intercept, which may differ
    // slightly from the value that continues the first slope (sn-fatigue-life.js allowableCycles).
    let equation = `${n(a)} / ${s}^${m}`;
    if (knee && m === m2 && b.thickness_corrected_stress_range_mpa < sd && logA2 != null) equation = `10^${exponent(logA2)} / ${s}^${m}`;
    else if (knee) equation = `${n(knee)} × (${s} / ${n(sd)})^(−${m})`;
    steps.push(['Corrected range', `S′ = ${n(b.stress_range_mpa)} × ${n(factor)} = ${s} MPa`],
      ['Allowable cycles', `N = ${equation} = ${cycles} cycles`],
      ['Damage in bin', `n/N = ${n(b.cycles)} / ${divisor(b.allowable_cycles)} = ${n(b.damage_per_histogram_period)}`]);
  }
  const damage = r.bins.map(b => b.damage_per_histogram_period);
  const block = divisor(fsum(damage));
  const period = divisor(i.histogram_period_years);
  const limit = n(r.allowable_damage);
  const total = n(r.miner_damage_over_design_life, false, pass === false);
  if (damage.length > 1) {
    const sum = damage.length <= 5 ? damage.map(v => n(v)).join(' + ') : `Σ(n/N) over all ${damage.length} bins`;
    steps.push(['Period damage', `${sum} = ${block}`]);
  }
  steps.push(['Design damage', `D = ${block} × ${n(i.design_life_years)} / ${period} = ${total}`],
    ['Damage ratio', `D / D_lim = ${total} / ${divisor(r.allowable_damage)} = ${ratio(r.miner_damage_over_design_life / r.allowable_damage, pass)}`],
    ['Fatigue life', `L_f = ${limit} × ${period} / ${block} = ${n(r.fatigue_life_years)} years`]);
  return steps;
}

function sling(i, r) {
  const angle = n(i.angle_from_vertical_deg);
  const tension = n(r.tension_per_leg_kn);
  const vertical = n(r.vertical_force_per_leg_kn);
  return [
    ['Vertical force', `V = W / 2 = ${n(i.load_kn)} / 2 = ${vertical} kN`],
    ['Leg tension', `T = V / cos θ = ${vertical} / cos(${angle}°) = ${tension} kN`],
    ['Left reaction', `H_L = −T sin θ = −${tension} × sin(${angle}°) = ${n(r.left_horizontal_force_kn)} kN`],
    ['Right reaction', `H_R = T sin θ = ${tension} × sin(${angle}°) = ${n(r.right_horizontal_force_kn)} kN`],
  ];
}

module.exports = { pipe_pressure_containment_dnv: pipe, sn_fatigue_life: fatigue, sling_tension: sling };
