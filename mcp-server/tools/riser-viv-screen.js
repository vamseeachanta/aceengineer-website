'use strict';

// Vortex-induced vibration screen of a riser: reduced-velocity lock-in per mode, the escalation rules and a
// narrow-band Miner damage rate, with the long-riser path for risers longer than 100 diameters.
// Port of digitalmodel.viv_screening.workflow.router (with viv_screening.inputs.parse_inputs, viv_screening.long_riser,
// orcaflex.viv_screening.BeamProperties.natural_frequency, VIVScreeningInput, estimate_response_amplitude and the
// DNV-RP-C203 curves of fatigue.sn_curves.get_sn_curve), in the same order of arithmetic and with the same verdicts
// and reasons. The in-line block of digitalmodel (a DNV-RP-F105 free-span model) is not taken: an in-line lock-in
// therefore stays unassessed and escalates (T6), as it does in digitalmodel without that block.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');
const { atMost } = require('../limits');
const { PIPE_DIAMETER_M, STEEL_MODULUS_MPA } = require('../unit-check');

const OD_M = { ...PIPE_DIAMETER_M, field: 'od_m', rule: undefined };
const MODULUS_MPA = { ...STEEL_MODULUS_MPA, rule: undefined };

// digitalmodel.viv_lock_in_bands: DNV-RP-C205 (October 2010) Sec. 9.1.7, risers and pipelines (low mass ratio).
const CF_LOCK_IN_VR = [3.0, 16.0];
// In-line, steady current: Sec. 9.6.3.2, 1.0 <= Vr <= 4.5 when Ks <= 1.8 (digitalmodel #5718). Until 31 Dec 2026 the tool
// used 1.0 to 3.5, the wave-induced band of Sec. 9.7.3.3, with no Ks limit.
const IL_LOCK_IN_VR = [1.0, 4.5];
const IL_LOCK_IN_KS_MAX = 1.8;
// orcaflex.viv_screening.CF_RESPONSE_VR_RANGE: the interval of the amplitude curve; not a verified standard limit.
const CF_RESPONSE_VR = [4.0, 8.0];
const SECONDS_PER_YEAR = 365.25 * 24.0 * 3600.0;
const DETAILED_TOOL = 'SHEAR7/VIVANA-class detailed VIV analysis';
// viv_screening.long_riser
const MIN_LENGTH_OVER_DIAMETER = 100.0;
const DAMAGE_SHARE_LIMIT = 0.10;
const SENSITIVITY_FRACTIONS = [0.05, 0.2]; // the issue asks for the effect of the cut-off at 5 % and 20 %
const LONG_CAVEAT = 'Damage of the dominant mode only. A long riser responds in several modes that share '
  + 'its length and time; that multi-mode response, and the damage it adds or removes, is '
  + 'not modelled here (SHEAR7/VIVANA-class analysis).';

// DNV-RP-C203 (October 2011) Tables 2-1 and 2-2 as held by digitalmodel.fatigue.c203_sn_tables:
// m1, log a1 in air, log a1 in seawater with CP, m2, log a2. Table 2-3: log a for free corrosion, m = 3.
const BILINEAR = {
  B1: [4.0, 15.117, 14.917, 5.0, 17.146], B2: [4.0, 14.885, 14.685, 5.0, 16.856],
  C: [3.0, 12.592, 12.192, 5.0, 16.320], C1: [3.0, 12.449, 12.049, 5.0, 16.081], C2: [3.0, 12.301, 11.901, 5.0, 15.835],
  D: [3.0, 12.164, 11.764, 5.0, 15.606], E: [3.0, 12.010, 11.610, 5.0, 15.350], F: [3.0, 11.855, 11.455, 5.0, 15.091],
  F1: [3.0, 11.699, 11.299, 5.0, 14.832], F3: [3.0, 11.546, 11.146, 5.0, 14.576], G: [3.0, 11.398, 10.998, 5.0, 14.330],
  W1: [3.0, 11.261, 10.861, 5.0, 14.101], W2: [3.0, 11.107, 10.707, 5.0, 13.845], W3: [3.0, 10.970, 10.570, 5.0, 13.617],
};
const FREE_CORROSION_LOG_A = {
  B1: 12.436, B2: 12.262, C: 12.115, C1: 11.972, C2: 11.824, D: 11.687, E: 11.533,
  F: 11.378, F1: 11.222, F3: 11.068, G: 10.921, W1: 10.784, W2: 10.630, W3: 10.493,
};
const BOUNDARIES = ['pinned_pinned', 'fixed_fixed', 'fixed_free', 'fixed_pinned'];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'od_m', 'bore_m', 'youngs_modulus_mpa', 'mass_kg_m', 'tension_kn', 'boundary', 'nu_m2_s',
    'mass_ratio', 'damping', 'exposure', 'design_life_years', 'dff', 'sn_class', 'sn_env'],
  properties: {
    length_m: { type: 'number', exclusiveMinimum: 0, description: '[m]' },
    od_m: { type: 'number', exclusiveMinimum: 0, description: '[m]' },
    bore_m: { type: 'number', minimum: 0, description: '[m]' },
    hydro_diameter_m: { type: 'number', exclusiveMinimum: 0, description: '[m]' },
    youngs_modulus_mpa: { type: 'number', exclusiveMinimum: 0, description: '[MPa]' },
    mass_kg_m: { type: 'number', exclusiveMinimum: 0, description: 'Incl. added mass [kg/m]' },
    tension_kn: { type: 'number', minimum: 0, description: '[kN]' },
    boundary: { enum: BOUNDARIES },
    current_speed_m_s: { type: 'number', minimum: 0, description: '[m/s]' },
    current_profile: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['depth_m', 'speed_m_s'],
        properties: {
          depth_m: { type: 'number', minimum: 0, description: 'From top [m]' },
          speed_m_s: { type: 'number', minimum: 0, description: '[m/s]' },
        },
      },
    },
    nu_m2_s: { type: 'number', exclusiveMinimum: 0, maximum: 0.001, description: '[m2/s]' },
    mass_ratio: { type: 'number', exclusiveMinimum: 0, description: 'Incl. added mass [-]' },
    damping: { type: 'number', minimum: 0, maximum: 1, description: 'Of critical [-]' },
    exposure: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Time share [-]' },
    design_life_years: { type: 'number', exclusiveMinimum: 0, description: '[years]' },
    dff: { type: 'number', minimum: 1, description: '[-]' },
    n_modes: { type: 'integer', minimum: 1, maximum: 200, description: '[count]' },
    modal_stress_mpa: { type: 'number', exclusiveMinimum: 0, description: '[MPa]' },
    sn_class: { enum: Object.keys(BILINEAR) },
    sn_env: { enum: ['air', 'seawater_cp', 'free_corrosion'] },
    power_in: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1, description: '[-]' },
  },
};

// Python's format(value, '.<p>g'), for the reasons and refusals that digitalmodel words with it.
function pyG(value, precision) {
  if (value === 0) return '0';
  if (!Number.isFinite(value)) return value > 0 ? 'inf' : value < 0 ? '-inf' : 'nan';
  const [mantissa, exponentText] = value.toExponential(precision - 1).split('e');
  const exponent = Number(exponentText);
  const strip = text => (text.includes('.') ? text.replace(/\.?0+$/, '') : text);
  if (exponent < -4 || exponent >= precision) {
    return `${strip(mantissa)}e${exponent < 0 ? '-' : '+'}${String(Math.abs(exponent)).padStart(2, '0')}`;
  }
  return strip(value.toFixed(Math.max(0, precision - 1 - exponent)));
}

const plain = value => String(Number(value.toPrecision(6)));

function crossCheck(args) {
  const scalar = args.current_speed_m_s !== undefined;
  if (scalar === (args.current_profile !== undefined)) {
    return 'current_speed_m_s, current_profile: give one of the two: a uniform speed, or a profile of depth and speed';
  }
  if (!scalar && !args.current_profile.length) return 'current_profile: give at least one point of depth and speed';
  const speeds = scalar ? [args.current_speed_m_s] : args.current_profile.map(p => p.speed_m_s);
  if (Math.max(...speeds) === 0) return 'current_speed_m_s, current_profile: the current speeds cannot all be zero. Give the design current';
  if (args.bore_m >= args.od_m) return 'bore_m: must be below od_m';
  if (args.hydro_diameter_m !== undefined && args.hydro_diameter_m < args.od_m) {
    return 'hydro_diameter_m: must be at least od_m. Omit it for a bare pipe';
  }
  if (args.boundary !== 'pinned_pinned' && args.tension_kn !== 0) {
    return 'tension_kn: must be zero for a boundary other than pinned_pinned (the axial-load correction is established for pinned ends only). '
      + 'Use pinned_pinned for a tensioned riser, or give 0';
  }
  if (args.power_in !== undefined) {
    if (args.modal_stress_mpa !== undefined) {
      return 'modal_stress_mpa: the long-riser path computes the unit modal stress of each mode. Omit modal_stress_mpa, or omit power_in for the short path';
    }
    if (args.boundary !== 'pinned_pinned') return 'boundary: the long-riser path needs pinned_pinned (pinned-beam mode shapes)';
    const ratio = args.length_m / diameterOf(args);
    if (!(ratio > MIN_LENGTH_OVER_DIAMETER)) {
      return `power_in: the long-riser path applies to risers longer than ${MIN_LENGTH_OVER_DIAMETER} diameters; this one is `
        + `${pyG(ratio, 4)} hydrodynamic diameters long. Omit power_in for the short path`;
    }
  }
  return null;
}

const diameterOf = args => args.hydro_diameter_m ?? args.od_m;

// orcaflex.viv_screening.BeamProperties with the units of digitalmodel (Pa, N).
function beamOf(args) {
  const E = args.youngs_modulus_mpa * 1e6;
  const I = Math.PI / 64.0 * (args.od_m ** 4 - args.bore_m ** 4);
  return { L: args.length_m, E, EI: E * I, m: args.mass_kg_m, T: args.tension_kn * 1e3, boundary: args.boundary };
}

// BeamProperties._modal_root: the characteristic roots by 60 bisections, without tables.
function modalRoot(boundary, mode) {
  if (boundary === 'pinned_pinned') return mode * Math.PI;
  let lower, upper;
  if (boundary === 'fixed_free') [lower, upper] = [(mode - 1) * Math.PI, mode * Math.PI];
  else if (boundary === 'fixed_fixed') [lower, upper] = [mode * Math.PI, (mode + 1) * Math.PI];
  else [lower, upper] = [mode * Math.PI, (mode + 0.5) * Math.PI];
  const determinant = beta => {
    if (boundary === 'fixed_pinned') return Math.sin(beta) - Math.cos(beta) * Math.tanh(beta);
    const decay = Math.exp(-beta);
    const sech = 2 * decay / (1 + decay * decay);
    return Math.cos(beta) + (boundary === 'fixed_free' ? sech : -sech);
  };
  const sign = determinant(lower);
  for (let i = 0; i < 60; i += 1) {
    const mid = (lower + upper) / 2;
    if (determinant(mid) * sign > 0) lower = mid;
    else upper = mid;
  }
  return (lower + upper) / 2;
}

// BeamProperties.natural_frequency: f = beta^2 / (2 pi L^2) sqrt(EI/m) sqrt(1 + T L^2 / (n^2 pi^2 EI)).
function naturalFrequency(beam, mode) {
  const beta = modalRoot(beam.boundary, mode);
  const fBeam = beta ** 2 / (2.0 * Math.PI * beam.L ** 2) * Math.sqrt(beam.EI / beam.m);
  const sEff = beam.T * beam.L ** 2 / (mode ** 2 * Math.PI ** 2 * beam.EI);
  return fBeam * Math.sqrt(1.0 + sEff);
}

// orcaflex.viv_screening.estimate_response_amplitude, unrounded (decimals=None).
function responseAmplitude(vr, ks) {
  const [lower, upper] = CF_RESPONSE_VR;
  if (vr < lower || vr > upper) return 0.0;
  const peak = ks <= 0 ? 1.0 : 1.0 * Math.exp(-0.15 * ks);
  const centre = (lower + upper) / 2.0;
  const width = (upper - lower) / 2.0;
  return peak * Math.max(0, 1.0 - ((vr - centre) / width) ** 2);
}

// workflow._intersection
function intersection(low, high, lower, upper, peak) {
  const lo = Math.max(low, lower);
  const hi = Math.min(high, upper);
  if (lo > hi) return null;
  return Math.min(hi, Math.max(lo, peak));
}

// fatigue.sn_curves.get_sn_curve and fatigue.damage._allowable_cycles: N = ND (S/SD)^-k, k = k1 at and above SD.
function snCurve(detail, environment) {
  let k1, logA1, k2, nd;
  if (environment === 'free_corrosion') {
    k1 = 3.0; logA1 = FREE_CORROSION_LOG_A[detail]; k2 = k1; nd = 1e7;
  } else {
    const [m1, airA1, cpA1, m2] = BILINEAR[detail];
    k1 = m1; k2 = m2;
    logA1 = environment === 'air' ? airA1 : cpA1;
    nd = environment === 'air' ? 1e7 : 1e6;
  }
  const sd = 10 ** ((logA1 - Math.log10(nd)) / k1);
  if (environment !== 'free_corrosion') {
    // sn_curves._knee_cycles_on_safe_side: the knee moves so that the life is never above the tabulated log a2.
    const ndSecond = 10 ** (BILINEAR[detail][4] - k2 * Math.log10(sd));
    if (ndSecond < nd * (1.0 - 1e-9)) nd = ndSecond;
  }
  return { k1, k2, sd, nd };
}

const annualCycles = (row, exposure) => row.f_n_Hz * exposure * SECONDS_PER_YEAR;

function annualDamage(stress, cycles, curve) {
  if (stress === 0) return 0.0;
  const k = stress < curve.sd ? curve.k2 : curve.k1;
  return cycles / (curve.nd * (stress / curve.sd) ** -k);
}

// numpy.interp of the profile at the sample points.
function interp(x, xp, fp) {
  if (xp.length === 1) return fp[0];
  if (x < xp[0]) return fp[0];
  if (x > xp[xp.length - 1]) return fp[fp.length - 1];
  let j = 0;
  while (j + 1 < xp.length && xp[j + 1] <= x) j += 1;
  if (j === xp.length - 1 || xp[j] === x) return fp[j];
  const slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j]);
  return slope * (x - xp[j]) + fp[j];
}

// long_riser.current_profile and long_riser._speeds
function profileSpeeds(args, length) {
  let points;
  if (args.current_speed_m_s !== undefined) points = [[0.0, args.current_speed_m_s]];
  else {
    points = args.current_profile.map(p => [p.depth_m, p.speed_m_s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (new Set(points.map(p => p[0])).size !== points.length) {
      throw new RefusedInput('current_profile: the long-riser path needs distinct depths. Give each depth once');
    }
  }
  const xp = points.map(p => p[0]);
  const fp = points.map(p => p[1]);
  // The piecewise linear profile clipped to the riser, keeping every interior knot (digitalmodel #9427).
  const z = [0.0, ...xp.filter(d => d > 0 && d < length), length];
  return { z, u: z.map(x => interp(x, xp, fp)) };
}

// long_riser.power_in: (length fraction, integral of U^3 dz) where the local reduced velocity is 4 to 8, integrated
// exactly over each linear segment of the profile.
function powerIn(frequency, diameter, z, u) {
  const scale = frequency * diameter;
  const [low, high] = CF_RESPONSE_VR.map(vr => vr * scale);
  let length = 0.0;
  let energy = 0.0;
  for (let i = 1; i < z.length; i += 1) {
    const dz = z[i] - z[i - 1];
    const [slow, fast] = [u[i - 1], u[i]].sort((x, y) => x - y);
    const a = Math.max(slow, low);
    const b = Math.min(fast, high);
    if (a > b) continue;
    const span = fast === slow ? dz : dz * (b - a) / (fast - slow);
    length += span;
    // Mean cube of a linear ramp, including the uniform limit a = b.
    energy += span * (a + b) * (a * a + b * b) / 4;
  }
  return [length / (z[z.length - 1] - z[0]), energy];
}

// long_riser.unit_modal_stress_mpa: E (OD/2) D (n pi / L)^2 at A/D = 1.
const unitModalStress = (mode, beam, od, diameter) => beam.E * (od / 2) * diameter * (mode * Math.PI / beam.L) ** 2 / 1e6;

// long_riser.assess
function assessLong(rows, args, beam, diameter, required, curve) {
  const { z, u } = profileSpeeds(args, beam.L);
  const measures = new Map();
  for (const row of rows) {
    const [fraction, energy] = powerIn(row.f_n_Hz, diameter, z, u);
    row.power_in_fraction = fraction;
    row.power_in_U3 = energy;
    measures.set(row.mode, [fraction, energy]);
  }
  const evaluate = cutoff => {
    const counted = rows.filter(row => row.cf_lock_in && measures.get(row.mode)[0] > cutoff);
    if (!counted.length) {
      return { power_in_fraction: cutoff, counted_modes: [], dominant_mode: null, unit_modal_stress_mpa: null, a_over_d: null,
        stress_range_mpa: null, damage_rate_per_year: 0.0, damage_share_of_allowable: 0.0, life_years: Infinity, verdict: 'pass' };
    }
    // max() by (power-in, -mode): the first mode with the largest power-in.
    const dominant = counted.reduce((best, row) => (measures.get(row.mode)[1] > measures.get(best.mode)[1] ? row : best));
    const stress = unitModalStress(dominant.mode, beam, args.od_m, diameter);
    const base = { power_in_fraction: cutoff, counted_modes: counted.map(row => row.mode), dominant_mode: dominant.mode,
      unit_modal_stress_mpa: stress, a_over_d: dominant.A_over_D };
    if (!(dominant.A_over_D > 0)) {
      return { ...base, stress_range_mpa: null, damage_rate_per_year: null, damage_share_of_allowable: null, life_years: null, verdict: 'indeterminate' };
    }
    const range = 2 * stress * dominant.A_over_D;
    const rate = annualDamage(range, annualCycles(dominant, args.exposure), curve);
    const share = rate * required;
    const life = rate > 0 ? 1 / rate : Infinity;
    let verdict = 'pass';
    if (!atMost(required, life)) verdict = 'fail';
    else if (!atMost(share, DAMAGE_SHARE_LIMIT)) verdict = 'escalate';
    return { ...base, stress_range_mpa: range, damage_rate_per_year: rate, damage_share_of_allowable: share, life_years: life, verdict };
  };
  const main = evaluate(args.power_in);
  return { main, sensitivity: SENSITIVITY_FRACTIONS.map(evaluate), dominantRow: rows.find(row => row.mode === main.dominant_mode) || null };
}

// workflow._escalation_reasons (in_line absent)
function escalationReasons(args, rows, reynolds, longPath) {
  const last = rows[rows.length - 1].Vr_hi;
  const locked = rows.filter(row => row.cf_lock_in || row.il_lock_in);
  const reasons = [];
  if (!longPath && locked.length && args.modal_stress_mpa === undefined) reasons.push('T1: lock-in requires unit_modal_stress_MPa');
  if (!longPath && rows.some(row => row.cf_lock_in && row.A_over_D > 0.8)) reasons.push('T2: cross-flow A/D exceeds 0.8 screening confidence limit');
  if (!longPath && locked.length >= 3) reasons.push('T3: three or more unique modes locked in (CF and IL combined)');
  if (last >= Math.min(CF_LOCK_IN_VR[0], IL_LOCK_IN_VR[0])) {
    reasons.push('T4: modal coverage incomplete; last checked Vr_hi has not fallen below both CF and IL lock-in bands');
  }
  if (!(reynolds >= 300 && reynolds <= 1e7)) reasons.push('T5: Reynolds number outside workflow applicability window [300, 1e7]');
  if (!longPath && rows.some(row => row.cf_lock_in && !(row.A_over_D > 0))) {
    reasons.push('T7: cross-flow lock-in with zero modelled A/D (reduced velocity outside 4 to 8, '
      + 'which the response curve covers, or suppressed response); response is indeterminate');
  }
  return reasons;
}

// digitalmodel words T6 as '... cannot pass it. Declare in_line.safety_class and in_line.span_type to assess it by DNV-RP-F105
// Sec. 4.3'. The tool has no in-line block and a report of a screen that does not clear a riser says no PASS, so the
// sentence reads 'clear' and names the missing model. The rule and its trigger are those of digitalmodel.
const T6 = 'T6: in-line lock-in present; in-line fatigue is not assessed by this screening, so cross-flow damage alone cannot clear it. '
  + 'This tool has no in-line model; digitalmodel assesses in-line VIV of free spans by DNV-RP-F105 Sec. 4.3';

const finite = value => (value === Infinity ? null : value);

const longBlock = entry => ({
  power_in_fraction: entry.power_in_fraction,
  counted_modes: entry.counted_modes,
  dominant_mode: entry.dominant_mode,
  unit_modal_stress_mpa: entry.unit_modal_stress_mpa,
  a_over_d: entry.a_over_d,
  stress_range_mpa: entry.stress_range_mpa,
  damage_rate_per_year: entry.damage_rate_per_year,
  damage_share_of_allowable: entry.damage_share_of_allowable,
  life_years: finite(entry.life_years),
});

const percent = fraction => `${Math.round(fraction * 100)}_percent`;

function compute(args) {
  const beam = beamOf(args);
  const diameter = diameterOf(args);
  const longPath = args.power_in !== undefined;
  // inputs.parse_inputs: on the long-riser path the envelope is that of the profile clipped to the riser.
  const speeds = longPath ? profileSpeeds(args, beam.L).u
    : args.current_speed_m_s !== undefined ? [args.current_speed_m_s] : args.current_profile.map(p => p.speed_m_s);
  const low = Math.min(...speeds);
  const high = Math.max(...speeds);
  if (longPath && high === 0) throw new RefusedInput('current speeds cannot all be zero on the riser');
  const reynolds = high * diameter / args.nu_m2_s;
  const strouhal = reynolds < 300 ? null : reynolds < 3.5e6 ? 0.20 : 0.25;
  const ks = Math.PI ** 2 * args.mass_ratio * args.damping;
  const nModes = args.n_modes ?? 10;
  const required = args.design_life_years * args.dff;
  const curve = snCurve(args.sn_class, args.sn_env);

  // workflow._mode_rows
  const rows = [];
  for (let mode = 1; mode <= nModes; mode += 1) {
    const f = naturalFrequency(beam, mode);
    if (!Number.isFinite(f) || f <= 0) throw new RefusedInput('The natural frequency falls outside the numeric range of this screen');
    const vrLow = low / (f * diameter);
    const vrHigh = high / (f * diameter);
    const cf = intersection(vrLow, vrHigh, ...CF_LOCK_IN_VR, 6.0);
    // The steady-current in-line band applies only for Ks <= 1.8 (workflow._mode_rows, in_line absent).
    const il = ks > IL_LOCK_IN_KS_MAX ? null : intersection(vrLow, vrHigh, ...IL_LOCK_IN_VR, 2.25);
    rows.push({
      mode, f_n_Hz: f, Vr_lo: vrLow, Vr_hi: vrHigh, governing_Vr: cf !== null ? cf : il,
      cf_lock_in: cf !== null, il_lock_in: il !== null, A_over_D: cf !== null ? responseAmplitude(cf, ks) : 0.0,
      stress_range_MPa: null, cycles_per_year: null, damage_per_year: null,
    });
  }
  if (!Number.isFinite(rows[rows.length - 1].Vr_hi)) throw new RefusedInput('The reduced velocity falls outside the numeric range of this screen');

  // workflow.router
  const reasons = escalationReasons(args, rows, reynolds, longPath);
  let rate = null;
  let long = null;
  if (longPath && !reasons.length) {
    for (const row of rows) Object.assign(row, { stress_range_MPa: 0.0, cycles_per_year: 0.0, damage_per_year: 0.0 });
    long = assessLong(rows, args, beam, diameter, required, curve);
    const { main, dominantRow } = long;
    if (main.verdict === 'indeterminate') {
      reasons.push(`T7: the dominant long-riser mode ${dominantRow.mode} is locked in with zero modelled A/D; response is indeterminate`);
    } else {
      if (dominantRow) {
        Object.assign(dominantRow, { stress_range_MPa: main.stress_range_mpa, cycles_per_year: annualCycles(dominantRow, args.exposure),
          damage_per_year: main.damage_rate_per_year });
      }
      if (main.verdict === 'escalate') {
        reasons.push(`T10: long-riser dominant mode ${main.dominant_mode} uses ${pyG(main.damage_share_of_allowable, 3)} of the allowable damage, `
          + `more than ${pyG(DAMAGE_SHARE_LIMIT, 6)}; the multi-mode response is not modelled`);
      }
      rate = main.damage_rate_per_year;
    }
  } else if (!reasons.length) {
    // workflow._damage_rate
    rate = 0.0;
    for (const row of rows) {
      Object.assign(row, { stress_range_MPa: 0.0, cycles_per_year: 0.0, damage_per_year: 0.0 });
      if (!row.cf_lock_in) continue;
      const stress = 2 * args.modal_stress_mpa * row.A_over_D;
      const cycles = annualCycles(row, args.exposure);
      const damage = annualDamage(stress, cycles, curve);
      Object.assign(row, { stress_range_MPa: stress, cycles_per_year: cycles, damage_per_year: damage });
      rate += damage;
    }
  }
  let life = rate === null ? null : (rate > 0 ? 1 / rate : Infinity);
  const locked = rows.filter(row => row.cf_lock_in || row.il_lock_in).map(row => row.mode);
  // A FAIL stands: a response that is not modelled can only add damage to it. Otherwise the screen escalates (T6).
  if (!reasons.length && !(locked.length && !atMost(required, life))) {
    if (rows.some(row => row.il_lock_in)) {
      reasons.push(T6);
      rate = null;
      life = null;
      for (const row of rows) Object.assign(row, { stress_range_MPa: null, cycles_per_year: null, damage_per_year: null });
    }
  }
  const status = reasons.length ? 'escalate' : (locked.length && !atMost(required, life) ? 'fail' : 'pass');
  const critical = rows.find(row => row.cf_lock_in) || null;

  const result = {
    screening_pass_fail: status,
    escalation_required: reasons.length > 0,
    escalation_rules: reasons.map(reason => reason.split(':')[0]),
    escalation_reason: reasons.length ? reasons.join('; ') : null,
    recommended_tool: DETAILED_TOOL,
    modes_checked: rows.length,
    lock_in_count: locked.length,
    cf_lock_in_count: rows.filter(row => row.cf_lock_in).length,
    il_lock_in_count: rows.filter(row => row.il_lock_in).length,
    il_lock_in_unassessed: rows.some(row => row.il_lock_in),
    lock_in_modes: locked,
    critical_mode: critical ? critical.mode : null,
    critical_vr: critical ? critical.governing_Vr : null,
    damage_rate_per_year: rate,
    life_years: finite(life),
    required_life_years: required,
    dff_margin: life === null ? null : finite(life / required),
    stability_parameter_ks: ks,
    current_min_m_s: low,
    current_max_m_s: high,
    reynolds_number: reynolds,
    strouhal_number: strouhal,
  };
  if (long) {
    result.long_riser = longBlock(long.main);
    result.long_riser_pass_fail = long.main.verdict;
    result.length_over_diameter = beam.L / diameter;
    for (const entry of long.sensitivity) result[`long_riser_pass_fail_at_${percent(entry.power_in_fraction)}`] = entry.verdict;
    result.power_in_sensitivity = long.sensitivity.map(longBlock);
  }
  result.modes = rows.map(row => {
    const out = {
      mode: row.mode, natural_frequency_hz: row.f_n_Hz, vr_low: row.Vr_lo, vr_high: row.Vr_hi, governing_vr: row.governing_Vr,
      cf_lock_in: row.cf_lock_in, il_lock_in: row.il_lock_in, a_over_d: row.A_over_D,
      stress_range_mpa: row.stress_range_MPa, cycles_per_year: row.cycles_per_year, damage_per_year: row.damage_per_year,
    };
    if (row.power_in_fraction !== undefined) Object.assign(out, { power_in_length_fraction: row.power_in_fraction, power_in_u3: row.power_in_U3 });
    return out;
  });

  const warnings = [];
  if (status !== 'pass') {
    warnings.push(`The screen does not clear this riser (${status}). ${status === 'escalate'
      ? `Assess it with a ${DETAILED_TOOL}.` : 'The cross-flow life is below the design life times the DFF.'}`);
  }
  if (!longPath && beam.L / diameter > MIN_LENGTH_OVER_DIAMETER && reasons.some(r => /^T[123]:/.test(r))) {
    warnings.push(`The riser is ${pyG(beam.L / diameter, 4)} diameters long. Rules T1 to T3 fire on most long risers; the long-riser path `
      + '(power_in, 0.10 in digitalmodel #4868) replaces them for a pinned riser longer than 100 diameters.');
  }
  if (long && long.sensitivity.some(entry => entry.verdict !== long.main.verdict)) {
    warnings.push(`The long-riser verdict changes with the assumed power-in cut-off: compare the verdict at ${plain(args.power_in)} `
      + 'with those at 0.05 and 0.20 (long_riser_pass_fail_at_5_percent and _at_20_percent).');
  }
  if (long && long.main.verdict === 'pass' && status !== 'pass') {
    warnings.push(`The long-riser verdict covers the damage of the dominant mode only; the screen as a whole is ${status}.`);
  }
  if (rate === 0) warnings.push('No counted mode gives damage: the life is unlimited and is returned as null.');

  const method = [
    'Natural frequency of mode n (DNV-RP-F105 Sec. 4 as implemented by digitalmodel): f_n = beta_n^2 / (2 pi L^2) sqrt(EI / m), times '
      + 'sqrt(1 + T L^2 / (n^2 pi^2 EI)) for pinned ends, with beta_n the root of the boundary determinant.',
    'Reduced velocity Vr = U / (f_n D) over the current range; cross-flow lock-in for Vr 3 to 16 (DNV-RP-C205, October 2010, '
      + 'Sec. 9.1.7) and in-line for 1 to 4.5 when Ks <= 1.8 (Sec. 9.6.3.2, steady current). Stability parameter Ks = pi^2 m* zeta (Sec. 9.1.8).',
    'Cross-flow A/D = exp(-0.15 Ks) (1 - ((Vr - 6) / 2)^2) for Vr 4 to 8, at the band value nearest Vr 6; zero outside 4 to 8.',
    longPath
      ? 'Long-riser path (digitalmodel #4868): a locked mode counts where its power-in length (local Vr 4 to 8) is more than power_in '
        + 'of the length; the dominant mode has the largest integral of U^3 over that length; stress range = 2 E (OD/2) D (n pi / L)^2 A/D.'
      : 'Stress range per locked mode = 2 modal_stress_mpa A/D.',
    `Damage per year = f_n exposure 31,557,600 s / N, with N from DNV-RP-C203 (2011) curve ${args.sn_class} (${args.sn_env}); `
      + 'life = 1 / damage rate, required life = design life x DFF. Escalation rules T1 to T7 and T10 as digitalmodel words them.',
  ].join(' ');

  return {
    result,
    method,
    citations: [
      { code_id: 'DNV-RP-C205', publisher: 'DNV', revision: '2010-10', section: '9.1.7, 9.1.8, 9.6.3.2',
        note: 'Lock-in bands and stability parameter as held by digitalmodel. The amplitude curve is attributed by digitalmodel to the 2019 edition, which it does not hold; that curve is not verified.' },
      { code_id: 'DNV-RP-F105', publisher: 'DNV', revision: '2017', section: '4',
        note: 'Beam natural frequency with the axial-load factor for pinned ends, as digitalmodel implements it.' },
      { code_id: 'DNV-RP-C203', publisher: 'DNV', revision: '2011-10', section: 'Tables 2-1 to 2-3',
        note: 'S-N curve values verified in digitalmodel against the 2011 edition; the knee is moved so that no life exceeds the tabulated second segment (digitalmodel #5433). No thickness correction.' },
    ],
    assumptions: [
      'Uniform single-span beam; the mass per length includes contents and added mass. The mass ratio and damping are as given.',
      'Narrow-band response: each counted mode cycles at its natural frequency for the exposure fraction of the year.',
      longPath
        ? `The power-in cut-off ${plain(args.power_in)} is an assumed input. The current is linear between the given depths and constant beyond them; depth runs along the riser from its top.`
        : 'The unit modal stress at A/D = 1 is an input. The current is screened as an envelope (its lowest and highest speed), not as a sheared profile.',
      ...(longPath ? [LONG_CAVEAT] : []),
    ],
    references: [
      'digitalmodel viv_screening.workflow (escalation rules and damage rate) and viv_screening.long_riser (#4868)',
      'Vandiver power-in measure: integral of U^3 over the power-in length',
    ],
    validity_range: [
      'A screen. It approves no design and does not replace a fatigue analysis of the riser. A riser that the screen cannot clear reads escalate.',
      'Cross-flow damage only: in-line lock-in escalates (T6). Reynolds number 300 to 1e7 (T5). The highest mode checked must fall below Vr 1 (T4).',
      'Tool limits: 1 to 200 modes; length to 10,000 m; long-riser path for pinned risers longer than 100 hydrodynamic diameters.',
    ],
    warnings,
  };
}

const unitChecks = [
  OD_M,
  MODULUS_MPA,
  {
    field: 'nu_m2_s', unit: 'm2/s', low: 6e-7, high: 2e-6,
    basis: 'fresh and sea water from 0 to 40 °C lie in this range',
    hint: 'A value in cSt or mm2/s must be multiplied by 1e-6.', rule: true,
  },
  {
    field: 'damping', unit: 'fraction of critical', what: 'unit', low: 0.0005, high: 0.2,
    basis: 'the structural damping of a riser is a few percent of critical at most',
    hint: 'A damping in percent must be divided by 100.',
  },
  {
    field: 'current_speed_m_s', unit: 'm/s', low: 0.01, high: 3,
    value: args => (args.current_profile ? args.current_profile.map(p => p.speed_m_s) : args.current_speed_m_s),
    basis: 'design currents at offshore sites are ordinarily below 3 m/s',
    hint: 'A speed in knots must be multiplied by 0.5144 and in cm/s divided by 100.',
  },
];

// Invented 1,000 m riser with buoyancy, the digitalmodel long-riser test case (test_viv_long_riser_4868.py).
const EXAMPLE = {
  length_m: 1000,
  od_m: 0.5334,
  bore_m: 0.4826,
  hydro_diameter_m: 1.3,
  youngs_modulus_mpa: 207000,
  mass_kg_m: 900,
  tension_kn: 4000,
  boundary: 'pinned_pinned',
  current_profile: [{ depth_m: 0, speed_m_s: 1.0 }, { depth_m: 1000, speed_m_s: 0.0 }],
  nu_m2_s: 1.19e-6,
  mass_ratio: 0.7,
  damping: 0.01,
  exposure: 0.05,
  design_life_years: 25,
  dff: 10,
  n_modes: 25,
  sn_class: 'F1',
  sn_env: 'seawater_cp',
  power_in: 0.1,
};

module.exports = {
  name: 'riser_viv_screen',
  title: 'Riser VIV screen',
  listDescription: 'Lock-in by mode (DNV-RP-C205), C203 damage, long-riser power-in. A screen, not a fatigue analysis.',
  description: 'Riser VIV lock-in per mode (DNV-RP-C205), C203 damage, long-riser power-in path. A screen, not a fatigue analysis.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [
    { field: 'screening_pass_fail', pass: 'pass' },
    { field: 'long_riser_pass_fail', pass: 'pass' },
    { field: 'long_riser_pass_fail_at_5_percent', pass: 'pass' },
    { field: 'long_riser_pass_fail_at_20_percent', pass: 'pass' },
  ],
  editionBasis: EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.viv_screening.workflow.router'],
  source: 'mcp-server/tools/riser-viv-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel viv_screening.workflow.router at db61aa496033 (20 parity cases, 8,227 values, largest relative difference 4.5e-12), '
        + 'including the digitalmodel long-riser test case of digitalmodel#4868 (escalate by T6, long-riser verdict pass, '
        + 'dominant mode 3), and a hand check of the cantilever case: f_1 = 1.875104^2 / (2 pi 30^2) sqrt(3.11656e7 / 200) = 0.245443 Hz, '
        + 'Vr = 0.477 / (0.245443 x 0.3239) = 6.00007, Ks = pi^2 x 1.5 x 0.15 = 2.22066, A/D = exp(-0.15 Ks) = 0.716699, stress range 14.3340 MPa, '
        + 'life 4,306.07 years against 250 required: pass (golden fixture riser_viv_screen.json).',
    },
    known_limits: [
      'No published riser VIV case and no SHEAR7/VIVANA-class result is compared; the golden inputs are invented and the code edition basis is not established.',
      'Cross-flow damage only: an in-line lock-in is not assessed and escalates (T6), so the screen gives no in-line fatigue life.',
      'The cross-flow amplitude A/D = exp(-0.15 Ks) (1 - ((Vr - 6) / 2)^2) over Vr 4 to 8 is the digitalmodel curve; its 4 to 8 interval is not a verified standard limit.',
      'The long-riser path counts the damage of the dominant mode only: multi-mode sharing of length and time is not modelled, and the verdict moves with the power-in cut-off '
        + '(the fourth golden case passes at 0.3, escalates at 0.20 and fails at 0.05).',
      'One tension along the whole length, with the axial-load correction for pinned ends only; other boundaries must take zero tension.',
    ],
  },
  catalog: {
    label: { text: 'riser VIV screen', intro: 'screen a riser for vortex-induced vibration' },
    page: {
      summary: 'Lock-in of each mode of a riser in a current, the escalation rules of digitalmodel and the cross-flow damage rate '
        + 'from a DNV-RP-C203 curve. Risers longer than 100 diameters use the long-riser path, with the power-in cut-off stated '
        + 'and its effect at 5 % and 20 %. A screen only: it does not replace a fatigue analysis.',
      basis: 'DNV-RP-C205 (2010) lock-in bands, DNV-RP-F105 beam frequencies and DNV-RP-C203 (2011) curves, as implemented by digitalmodel',
      example: 'Screen an invented 1,000 m riser of 0.5334 m OD with 1.3 m buoyancy, 4,000 kN tension and a current falling from 1 m/s '
        + 'at the top to zero at the bottom, F1 curve with CP, 25 years and DFF 10, power-in cut-off 0.10.',
    },
  },
};
