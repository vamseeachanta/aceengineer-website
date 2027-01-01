'use strict';

// Calm-water resistance and effective power of a displacement hull at listed speeds, Holtrop and Mennen (1982).
// Port of digitalmodel.naval_architecture.holtrop_mennen.hull_resistance_holtrop (issue digitalmodel #7715), in the
// same order of arithmetic with additional input checks. The tool takes LCB aft of 0.5 LWL as positive (the engine
// takes it forward) so that the H82 ship, 0.75 % aft, is written without a sign. CB = V/(L B T) and CP = CB/CM, as in H82.
//   RT = RF (1+k1) + RAPP + RW + RB + RTR + RA;  RF and RAPP use the ITTC 1957 line;  PE = RT V
// The coefficients c1 to c16, m1, m2 and lambda are those of digitalmodel holtrop_coefficients, checked there against
// the printed equations of H82 pp. 166-168.
const { RefusedInput } = require('./common');
const { atLeast, atMost } = require('../limits');
const { validate } = require('../validate');

// holtrop_coefficients: sea water and gravity of the engine (SI).
const RHO_SW = 1025.0;
const NU_SW = 1.1892e-6;
const G = 9.80665;
const KNOT_MS = 1852.0 / 3600.0;
const FN_MAX_WAVE = 0.4;
const HB_OVER_TF_MAX = 0.6;
// Allow for rounding in the products and divisions defining CP and the dimensionless regression terms.
const ROUND_OFF = 8 * Number.EPSILON;
// Gaafer (2021), p. 4. Each row gives maximum Fn and inclusive CP, L/B and B/T limits.
const SHIP_TYPES = [
  [0.24, 0.73, 0.85, 5.1, 7.1, 2.4, 3.2], // tankers and bulk carriers
  [0.38, 0.55, 0.65, 3.9, 6.3, 2.1, 3.0], // trawlers, coasters and tugs
  [0.45, 0.55, 0.67, 6.0, 9.5, 3.0, 4.0], // container ships and destroyers
  [0.30, 0.56, 0.75, 5.3, 8.0, 2.4, 4.0], // cargo liners
  [0.35, 0.55, 0.67, 5.3, 8.0, 3.2, 4.0], // ro-ro ships and car ferries
];
// holtrop_mennen.FORM_ENVELOPE and CSTERN_RANGE, printed as the engine prints them.
const FORM_ENVELOPE = [['Cp', 0.55, 0.85, '0.55', '0.85'], ['L/B', 3.9, 9.5, '3.9', '9.5'], ['B/T', 2.1, 4.0, '2.1', '4.0']];
const CSTERN_RANGE = [-10, 10];
const MAX_SPEEDS = 40;
// digitalmodel main holding hull_resistance_holtrop (digitalmodel #7724).
const DIGITALMODEL_REVISION = 'b43b0c8971776d10a907879544aaf2844dbf56b2';
const MAX_APPENDAGES = 10;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_waterline_m', 'beam_m', 'draft_m', 'draft_forward_m', 'displacement_volume_m3',
    'midship_coefficient', 'waterplane_coefficient', 'lcb_aft_percent_lwl', 'stern_shape_cstern',
    'bulb_transverse_area_m2', 'bulb_centre_height_m', 'transom_area_m2', 'appendage_areas_m2',
    'appendage_form_factors', 'speeds_knots'],
  properties: {
    length_waterline_m: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: 'LWL [m]' },
    beam_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'B [m]' },
    draft_m: { type: 'number', exclusiveMinimum: 0, maximum: 40, description: 'Mean T [m]' },
    draft_forward_m: { type: 'number', exclusiveMinimum: 0, maximum: 40, description: 'TF [m]' },
    displacement_volume_m3: { type: 'number', exclusiveMinimum: 0, maximum: 1e6, description: 'V [m3]' },
    midship_coefficient: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'CM [-]' },
    waterplane_coefficient: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1, description: 'CWP [-]' },
    lcb_aft_percent_lwl: { type: 'number', minimum: -10, maximum: 10,
      description: 'LCB aft of 0.5 LWL, + aft [% LWL]' },
    stern_shape_cstern: { type: 'number', minimum: -25, maximum: 25, description: 'Cstern, H82 p. 166 [-]' },
    bulb_transverse_area_m2: { type: 'number', minimum: 0, maximum: 200, description: 'ABT, 0 if none [m2]' },
    bulb_centre_height_m: { type: 'number', minimum: 0, maximum: 30, description: 'hB above keel [m]' },
    transom_area_m2: { type: 'number', minimum: 0, maximum: 500, description: 'AT immersed, 0 if none [m2]' },
    appendage_areas_m2: { type: 'array', maxItems: MAX_APPENDAGES,
      items: { type: 'number', minimum: 0, maximum: 1000, description: '[m2]' } },
    appendage_form_factors: { type: 'array', maxItems: MAX_APPENDAGES,
      items: { type: 'number', minimum: 0, maximum: 10, description: '1+k2 [-]' } },
    speeds_knots: { type: 'array', minItems: 1, maxItems: MAX_SPEEDS,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 60, description: '[kn]' } },
  },
};

const lengthOfRun = (lwl, cp, lcb) => lwl * (1.0 - cp + 0.06 * cp * lcb / (4.0 * cp - 1.0));

function hullForm(a) {
  const lwl = a.length_waterline_m;
  const cb = a.displacement_volume_m3 / (lwl * a.beam_m * a.draft_m);
  return { lwl, beam: a.beam_m, draft: a.draft_m, cb, cm: a.midship_coefficient, cp: cb / a.midship_coefficient,
    cwp: a.waterplane_coefficient, lcb: -a.lcb_aft_percent_lwl, cstern: a.stern_shape_cstern,
    abt: a.bulb_transverse_area_m2, tf: a.draft_forward_m, hb: a.bulb_centre_height_m, at: a.transom_area_m2 };
}

// Both exports also support direct calls outside the server. Require all
// schema fields, with finite JSON numbers for every scalar and list item.
function crossCheck(a) {
  const problem = validate(inputSchema, a);
  if (problem) return problem;
  if (a.appendage_areas_m2.length !== a.appendage_form_factors.length) {
    return 'appendage_form_factors: must match appendage_areas_m2 one to one';
  }
  if (a.appendage_areas_m2.some((area, i) => area > 0 && !atLeast(a.appendage_form_factors[i], 1))) {
    return 'appendage_form_factors: 1+k2 must be at least 1 for each positive wetted area';
  }
  const h = hullForm(a);
  if (h.tf >= 2 * h.draft) return 'draft_forward_m: aft draught 2 T - TF must be positive';
  if (!atMost(h.cb, 1)) return 'displacement_volume_m3: gives a block coefficient V/(LWL B T) above 1';
  if (!(h.cp > 0.25 + ROUND_OFF && h.cp < 0.95 - ROUND_OFF)) {
    return `midship_coefficient: CP = CB/CM = ${h.cp.toFixed(3)} must be between 0.25 and 0.95 for the regression`;
  }
  // Check the numerator before division by 4 CP - 1 can amplify roundoff near CP = 0.25.
  const runNumerator = (1 - h.cp) * (4 * h.cp - 1) + 0.06 * h.cp * h.lcb;
  if (runNumerator <= ROUND_OFF || 1.0 - h.cp - 0.0225 * Math.abs(h.lcb) <= ROUND_OFF) {
    return 'lcb_aft_percent_lwl: with this CP the length of run or a (1 - CP +/- 0.0225 LCB) term is not positive';
  }
  if (!atMost(h.at, h.beam * h.draft * h.cm)) return 'transom_area_m2: exceeds the midship area B T CM';
  if (h.abt > 0 && !atMost(h.hb, HB_OVER_TF_MAX * h.tf)) {
    return 'bulb_centre_height_m: exceeds 0.6 draft_forward_m (H84 section 2)';
  }
  return null;
}

// holtrop_coefficients, one function per printed coefficient.
const c12 = tl => (tl < 0.02 ? 0.479948 : tl > 0.05 ? tl ** 0.2228446 : 48.20 * (tl - 0.02) ** 2.078 + 0.479948);
const c7 = bl => (bl < 0.11 ? 0.229577 * bl ** 0.33333 : bl < 0.25 ? bl : 0.5 - 0.0625 / bl);
const c3 = h => (h.abt === 0 ? 0 : 0.56 * h.abt ** 1.5 / (h.beam * h.draft * (0.31 * Math.sqrt(h.abt) + h.tf - h.hb)));
const c2 = h => Math.exp(-1.89 * Math.sqrt(c3(h)));
const c5 = h => (h.at === 0 ? 1.0 : 1.0 - 0.8 * h.at / (h.beam * h.draft * h.cm));
const c16 = cp => (cp < 0.80 ? 8.07981 * cp - 13.8673 * cp ** 2 + 6.984388 * cp ** 3 : 1.73014 - 0.7067 * cp);
const c15 = l3v => (l3v < 512.0 ? -1.69385 : l3v > 1726.91 ? 0.0 : -1.69385 + (l3v ** (1.0 / 3.0) - 8.0) / 2.36);
const lambdaWave = h => (h.lwl / h.beam < 12.0 ? 1.446 * h.cp - 0.03 * (h.lwl / h.beam) : 1.446 * h.cp - 0.36);

// ITTC friction requires Re > 100 and a positive log term even after rounding.
function ittcCf(rn) {
  const logTerm = Math.log10(rn) - 2;
  if (!(rn > 100 && logTerm > 0)) {
    throw new RefusedInput('speeds_knots: increase speed so the Reynolds number exceeds 100 and log10(Re) exceeds 2');
  }
  return 0.075 / logTerm ** 2;
}

function wettedSurface(h) {
  return h.lwl * (2.0 * h.draft + h.beam) * Math.sqrt(h.cm) * (0.4530 + 0.4425 * h.cb - 0.2862 * h.cm
    - 0.003467 * h.beam / h.draft + 0.3696 * h.cwp) + 2.38 * h.abt / h.cb;
}

function formFactor(h) {
  const lr = lengthOfRun(h.lwl, h.cp, h.lcb);
  const inner = 0.93 + c12(h.draft / h.lwl) * (h.beam / lr) ** 0.92497 * (0.95 - h.cp) ** (-0.521448)
    * (1.0 - h.cp + 0.0225 * h.lcb) ** 0.6906;
  return (1.0 + 0.003 * h.cstern) * inner;
}

function waveResistance(h, v) {
  const fn = v / Math.sqrt(G * h.lwl);
  const vol = h.lwl * h.beam * h.draft * h.cb;
  const lr = lengthOfRun(h.lwl, h.cp, h.lcb);
  const ie = 1.0 + 89.0 * Math.exp(-((h.lwl / h.beam) ** 0.80856) * (1.0 - h.cwp) ** 0.30484
    * (1.0 - h.cp - 0.0225 * h.lcb) ** 0.6367 * (lr / h.beam) ** 0.34574 * (100.0 * vol / h.lwl ** 3) ** 0.16302);
  const c1 = 2223105.0 * c7(h.beam / h.lwl) ** 3.78613 * (h.draft / h.beam) ** 1.07961 * (90.0 - ie) ** (-1.37565);
  const m1 = 0.0140407 * h.lwl / h.draft - 1.75254 * vol ** (1.0 / 3.0) / h.lwl - 4.79323 * h.beam / h.lwl
    - c16(h.cp);
  const m2 = c15(h.lwl ** 3 / vol) * h.cp ** 2 * Math.exp(-0.1 * fn ** (-2));
  const rw = c1 * c2(h) * c5(h) * Math.exp(m1 * fn ** -0.9 + m2 * Math.cos(lambdaWave(h) * fn ** (-2)))
    * RHO_SW * G * vol;
  if (!Number.isFinite(rw)) throw new RefusedInput(`wave resistance is not finite (${rw}); check hull inputs`);
  return Math.max(0.0, rw);
}

function bulbResistance(h, v) {
  if (h.abt === 0) return 0.0;
  // For a validated bulb and positive computed speed, bound cancellation
  // using the original lengths, before their subtraction loses precision.
  const quarterRootArea = 0.25 * Math.sqrt(h.abt);
  const dynamic = 0.15 * v ** 2;
  const radicand = G * (h.tf - h.hb - quarterRootArea) + dynamic;
  const scale = G * (h.tf + h.hb + quarterRootArea) + dynamic;
  if (!(radicand > ROUND_OFF * scale)) {
    throw new RefusedInput('bulb_transverse_area_m2: immersion radicand is zero within roundoff or negative. '
      + 'Check draft_forward_m, bulb_centre_height_m and speeds_knots');
  }
  const fnI = v / Math.sqrt(radicand);
  const pb = 0.56 * Math.sqrt(h.abt) / (h.tf - 1.5 * h.hb);
  return 0.11 * Math.exp(-3.0 * pb ** (-2)) * fnI ** 3 * h.abt ** 1.5 * RHO_SW * G / (1.0 + fnI ** 2);
}

function transomResistance(h, v) {
  if (h.at === 0) return 0.0;
  const fnT = v / Math.sqrt(2.0 * G * h.at / (h.beam + h.beam * h.cwp));
  const c6 = Math.max(0.0, 0.2 * (1.0 - 0.2 * fnT));
  return 0.5 * RHO_SW * v ** 2 * h.at * c6;
}

// Matched appendage lists, speed in m/s and the hull's checked ITTC coefficient.
function appendageResistance(a, v, cf) {
  const areas = a.appendage_areas_m2;
  const sApp = areas.reduce((s, x) => s + x, 0);
  if (!areas.length || sApp === 0) return 0.0;
  const k2 = areas.reduce((s, x, i) => s + x * a.appendage_form_factors[i], 0) / sApp;
  return 0.5 * RHO_SW * v ** 2 * sApp * cf * k2;
}

// Validated hull and the speed rows from compute. Only computed rows need a ship type.
function rangeFlags(h, rows) {
  const values = { Cp: h.cp, 'L/B': h.lwl / h.beam, 'B/T': h.beam / h.draft };
  const inside = (value, lo, hi) => atLeast(value, lo) && atMost(value, hi);
  const flags = FORM_ENVELOPE.filter(([name, lo, hi]) => !inside(values[name], lo, hi))
    .map(([name, lo, hi, lowText, highText]) => {
      const value = values[name];
      const rounded = value.toFixed(3);
      const shown = inside(Number(rounded), lo, hi) ? value.toPrecision(10) : rounded;
      return `${name} = ${shown} is outside ${lowText} to ${highText}`;
    });
  if (!flags.length) {
    const matches = SHIP_TYPES.filter(([, cpLo, cpHi, lbLo, lbHi, btLo, btHi]) =>
      inside(h.cp, cpLo, cpHi) && inside(values['L/B'], lbLo, lbHi) && inside(values['B/T'], btLo, btHi));
    const outside = rows.filter(row => row.status === 'computed'
      && !matches.some(([maxFn]) => atMost(row.froude_number, maxFn)));
    if (outside.length) {
      flags.push(`${outside.map(row => row.speed_knots).join(', ')} kn: no ship type in Gaafer (2021), p. 4 covers CP, L/B, B/T and Fn together`);
    }
  }
  if (!inside(h.cstern, ...CSTERN_RANGE)) {
    flags.push(`Cstern = ${h.cstern} is outside ${CSTERN_RANGE[0]} to ${CSTERN_RANGE[1]}`);
  }
  return flags.map(f => `Holtrop-Mennen range: ${f}`);
}

// Schema- and cross-checked hull with 1 to 40 positive speeds in knots.
// The wetted surface is reported even if no speed is in the wave range.
function compute(a) {
  const problem = crossCheck(a);
  if (problem) throw new RefusedInput(problem);
  const h = hullForm(a);
  const s = wettedSurface(h);
  if (!(s > 0 && Number.isFinite(s))) {
    throw new RefusedInput('wetted surface must be finite and positive. Check beam_m, draft_m and hull coefficients');
  }
  const k1 = formFactor(h);
  const tl = h.tf / h.lwl;
  const c4 = Math.min(tl, 0.04);
  const ca = 0.006 * (h.lwl + 100.0) ** (-0.16) - 0.00205
    + 0.003 * Math.sqrt(h.lwl / 7.5) * h.cb ** 4 * c2(h) * (0.04 - c4);

  const rows = a.speeds_knots.map((speedKn) => {
    const v = speedKn * KNOT_MS;
    const fn = v / Math.sqrt(G * h.lwl);
    const row = { speed_knots: speedKn, speed_m_s: v, froude_number: fn };
    if (!atMost(fn, FN_MAX_WAVE)) {
      const rounded = fn.toFixed(3);
      const shown = atMost(Number(rounded), FN_MAX_WAVE) ? fn.toPrecision(10) : rounded;
      return { ...row, status: 'not established', rf_n: null, rapp_n: null, rw_n: null, rb_n: null, rtr_n: null,
        ra_n: null, rt_n: null, pe_kw: null,
        reason: `Fn = ${shown} exceeds the wave-resistance range Fn <= ${FN_MAX_WAVE} (H84 section 2)` };
    }
    const cf = ittcCf(v * h.lwl / NU_SW);
    const rf = 0.5 * RHO_SW * v ** 2 * s * cf;
    const rapp = appendageResistance(a, v, cf);
    const rw = waveResistance(h, v);
    const rb = bulbResistance(h, v);
    const rtr = transomResistance(h, v);
    const ra = 0.5 * RHO_SW * v ** 2 * s * ca;
    const rt = rf * k1 + rapp + rw + rb + rtr + ra;
    return { ...row, status: 'computed', rf_n: rf, rapp_n: rapp, rw_n: rw, rb_n: rb, rtr_n: rtr, ra_n: ra, rt_n: rt,
      pe_kw: rt * v / 1000.0 };
  });

  return {
    result: {
      block_coefficient: h.cb,
      prismatic_coefficient: h.cp,
      wetted_surface_m2: s,
      form_factor_1_plus_k1: k1,
      correlation_allowance: ca,
      by_speed: rows,
    },
    method: 'Holtrop and Mennen (1982): RT = RF (1+k1) + RAPP + RW + RB + RTR + RA, with RF and RAPP from the ITTC '
      + '1957 line, the wave resistance for Fn <= 0.4, the bulb, immersed transom and correlation allowance terms of '
      + 'H82 pp. 166-168; PE = RT V. Sea water 1025 kg/m3, nu 1.1892e-6 m2/s.',
    references: [
      'J. Holtrop and G.G.J. Mennen, An approximate power prediction method, International Shipbuilding Progress 29 '
        + '(335), 1982, pp. 166-170',
      'J. Holtrop, A statistical re-analysis of resistance and propulsion data, International Shipbuilding Progress '
        + '31 (363), 1984, section 2 (Fn <= 0.4, hB <= 0.6 TF)',
      'ITTC 1957 model-ship correlation line for the frictional coefficient',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'naval_architecture.holtrop_mennen.hull_resistance_holtrop',
      note: 'Holtrop and Mennen (1982) regression as checked in digitalmodel against the printed equations of H82 '
        + 'pp. 166-168 and the p. 170 example; no design code is cited.',
    }],
    assumptions: [
      'We assume the H84 section 2 low-speed limit Fn <= 0.4 applies to the H82 wave resistance formula.',
      'CB = V/(LWL B T) and CP = CB/CM, from the displacement volume on the waterline length, as in H82.',
      'LCB is aft of 0.5 LWL as a percentage of LWL, positive aft; H82 writes it forward, as -0.75 for its example.',
      'Sea water density 1025 kg/m3 and kinematic viscosity 1.1892e-6 m2/s, the values of the engine; not inputs.',
      'Appendage form factors 1+k2 are given by the user; H82 tabulates typical values.',
    ],
    validity_range: [
      'Wetted surface must be positive. Computed speeds require Re > 100, log10(Re) > 2 and, for a bulb, '
        + 'a positive immersion radicand distinguishable from zero.',
      'Resistance in calm water and deep water only: no added resistance in waves or wind, no shallow-water '
        + 'correction, no propulsion factors and no delivered power.',
      'Fn above 0.4 is not established (H84 section 2). Warnings check CP, L/B, B/T and Fn together by ship type '
        + '(Gaafer (2021), p. 4) and Cstern separately against -10 to 10 (H82 p. 166).',
      'Not established: the KCS and DTMB 5415 towing-tank benchmarks (digitalmodel #7715).',
    ],
    warnings: rangeFlags(h, rows),
  };
}

const unitChecks = [
  {
    field: 'displacement_volume_m3', unit: 'm3', low: 100, high: 500000,
    basis: 'displacement ships of 30 to 400 m waterline length',
    hint: 'A displacement in tonnes must be divided by the sea water density, about 1.025 t/m3.',
  },
];

// The numerical example of Holtrop and Mennen (1982) p. 170, with two more speeds.
const EXAMPLE = {
  length_waterline_m: 205,
  beam_m: 32,
  draft_m: 10,
  draft_forward_m: 10,
  displacement_volume_m3: 37500,
  midship_coefficient: 0.98,
  waterplane_coefficient: 0.75,
  lcb_aft_percent_lwl: 0.75,
  stern_shape_cstern: 10,
  bulb_transverse_area_m2: 20,
  bulb_centre_height_m: 4,
  transom_area_m2: 16,
  appendage_areas_m2: [50],
  appendage_form_factors: [1.5],
  speeds_knots: [15, 20, 25],
};

module.exports = {
  name: 'hull_resistance_holtrop',
  title: 'Calm-water hull resistance, Holtrop-Mennen',
  description: 'Holtrop-Mennen 1982 calm-water resistance RT (N) and effective power PE (kW) of a displacement '
    + 'hull at listed speeds. Fn above 0.4 is not established.',
  listDescription: 'Holtrop-Mennen 1982 calm-water resistance RT (N) and effective power PE (kW) of a displacement '
    + 'hull per speed. Fn above 0.4 not established.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.naval_architecture.holtrop_mennen.hull_resistance_holtrop'],
  source: 'mcp-server/tools/hull-resistance-holtrop.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'Holtrop and Mennen (1982), numerical example on p. 170 (205 m waterline, 37 500 m3, 25 kn), printed values '
        + 'as asserted in digitalmodel test_hull_resistance_holtrop_7715.py: the tool gives RT 1792.19 kN against 1793.26 kN printed (-0.060 %) '
        + 'and PE 23 049.6 kW against 23 063 kW (-0.058 %; PE = RT x 12.8611 m/s); RA 220.57 kN against 221.98 kN (-0.634 %) and '
        + 'RB 0.0492 kN against 0.049 kN (+0.38 %). Independent code: digitalmodel naval_architecture.holtrop_mennen.'
        + 'hull_resistance_holtrop agrees within 1e-9 relative (website parity file of the tool).',
    },
    known_limits: [
      'One printed example only: no towing-tank comparison is made in the tool; the KCS and DTMB 5415 benchmarks stay open in digitalmodel #7715.',
      'KCS model at even keel (digitalmodel #8100, bare hull, Cstern 0, no RAPP or RA): the regression CT is 5.97 % above the tank CT at Fr 0.260; one hull, not a general bias.',
      'Fn above 0.4 is not established; a speed above it is returned as not established, not computed.',
      'Calm deep water only: no added resistance in waves or wind, no shallow-water correction, no propulsion factors.',
      'Sea water density and viscosity are fixed at the engine values; appendage form factors 1+k2 are the user\'s choice and move RAPP directly.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'hull resistance', intro: 'estimate the calm-water resistance and effective power of a ship' },
    page: {
      summary: 'Calm-water resistance of a displacement hull by the Holtrop and Mennen (1982) regression: friction '
        + 'with form factor, appendages, wave making, bulb, transom and correlation allowance, and the effective '
        + 'power, over a list of speeds. A speed above Fn 0.4 is not established.',
      basis: 'Holtrop and Mennen (1982), Holtrop (1984) section 2 and the ITTC 1957 line, as implemented by digitalmodel',
      example: 'A 205 m waterline ship of 37,500 m3 displacement, 32 m beam and 10 m draught, with a 20 m2 bulb, '
        + '16 m2 immersed transom and 50 m2 of appendages, runs at 15, 20 and 25 knots. Give the calm-water '
        + 'resistance and effective power.',
    },
  },
};
