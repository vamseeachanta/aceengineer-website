'use strict';

// Beam (90 deg) wind and current force and yaw coefficients of a ship from ROM 3.1-99, shaped as the inputs of
// tug_push_alongside. Port of digitalmodel.tug.rom31_beam_coefficients.beam_coefficients (#7941, part of
// digitalmodel#7718), with the same order of arithmetic. Values and table numbers of ROM 3.1-99 only. With water_depth_m
// in place of c_ct, C_CT comes from a port of digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor.

const { atMost } = require('../limits');

const ROM = 'Puertos del Estado ROM 3.1-99 (Spanish edition)';
// rom31_beam_coefficients.WIND_FORM_FACTOR_SIMPLIFIED: Table 4.1 C_VF 1.0 to 1.3, 1.3 without model tests.
const CVF_MIN = 1.0;
const CVF_MAX = 1.3;
const CVF_DEFAULT = 1.3;
// rom31_beam_coefficients.WIND_TRANSVERSE_FORM_FACTOR_GENERAL: Table 4.1 general-form C_VT at 90 deg.
const CVT_GENERAL = 1.25;
// rom31_beam_coefficients.WIND_ECCENTRICITY_AT_BEAM: Table 4.1 K_ev at 90 deg (p. 130-131).
const KEV = {
  centred: { ballast: -0.02, full_load: 0.02 },
  forward: { ballast: -0.04, full_load: 0.16 },
  aft: { ballast: -0.04, full_load: -0.16 },
};
// rom31_beam_coefficients.CURRENT_ECCENTRICITY_AT_BEAM: Table 4.2 K_ec at 90 deg.
const KEC = 0.0;
// rom31_beam_coefficients.FRICTION_COEFFICIENT: Table 4.3 C_r, new and in service.
const CR_NEW = 0.001;
const CR_IN_SERVICE = 0.004;
// rom31_beam_coefficients.HOLDING_LOAD_FACTOR: 5.7.3 a) safety coefficient on the climatic loads.
const HOLDING = 1.25;
// Table 4.1 air and Table 4.2 salt-water specific weights [t/m3].
const AIR_T_M3 = 1.225e-3;
const SEAWATER_T_M3 = 1.03;

// rom31_beam_coefficients.CURRENT_TRANSVERSE_FACTOR_CURVE: assumed Table 4.2 graph readings (p. 134), pending
// verification. Rows are (depth/draft, C_CT, reading uncertainty in C_CT); 1.06 at 7.0 is an assumed endpoint.
const CCT_CURVE = [
  [1.2, 5.46, 0.10], [1.3, 4.88, 0.10], [1.4, 4.47, 0.10], [1.5, 4.08, 0.10],
  [1.6, 3.78, 0.10], [1.7, 3.46, 0.10], [1.8, 3.18, 0.10], [1.9, 2.87, 0.10],
  [2.0, 2.61, 0.10], [2.2, 2.26, 0.05], [2.5, 1.93, 0.03], [3.0, 1.67, 0.03],
  [3.5, 1.50, 0.03], [4.0, 1.36, 0.03], [4.5, 1.25, 0.03], [5.0, 1.17, 0.03],
  [5.5, 1.10, 0.03], [6.0, 1.07, 0.07], [7.0, 1.06, 0.06],
];

// Python math.ulp for a positive finite x: the gap to the next larger double.
function ulp(x) {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigUint64(0, view.getBigUint64(0) + 1n);
  return view.getFloat64(0) - x;
}

// Port of current_transverse_factor for a depth at least 1.2 times the draft (crossCheck refuses the rest).
function currentTransverseFactor(depth, draft) {
  const ratio = depth / draft;
  const gaps = [];
  const last = CCT_CURVE[CCT_CURVE.length - 1];
  if (!atMost(ratio, last[0])) {
    gaps.push('Beyond depth/draft 7.0 the deep-water value 1.00 is assumed');
    return { ratio, value: 1.0, uncertainty: null, gaps };
  }
  const r = Math.min(Math.max(ratio, CCT_CURVE[0][0]), last[0]);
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

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['wind_area_m2', 'loa_m', 'superstructure', 'loading', 'lpp_m', 'beam_m', 'draft_m'],
  properties: {
    wind_area_m2: positive(100000, 'Wind area A_LV [m^2]'),
    loa_m: positive(500, 'LOA, yaw arm [m]'),
    superstructure: { enum: Object.keys(KEV), description: 'Table 4.1 K_ev row' },
    loading: { enum: ['ballast', 'full_load'], description: 'Table 4.1 K_ev column' },
    c_ct: { type: 'number', minimum: 1, maximum: 6, description: 'Table 4.2 C_CT, 1 deep [-]' },
    water_depth_m: positive(11000, 'For C_CT [m]'),
    lpp_m: positive(500, 'Length between perpendiculars [m]'),
    beam_m: positive(100, '[m]'),
    draft_m: positive(40, '[m]'),
    wind_form_factor: { type: 'number', minimum: CVF_MIN, maximum: CVF_MAX, description: 'Table 4.1 C_VF, default 1.3 [-]' },
    friction_coef: { type: 'number', minimum: 0, maximum: 0.01, description: 'Table 4.3 C_r, default 0.004 [-]' },
    cg_fwd_m: { type: 'number', minimum: -250, maximum: 250, description: 'CG forward of midships [m]' },
  },
};

// Exactly one of c_ct and water_depth_m; the Table 4.2 curve starts at depth/draft 1.2.
function crossCheck(a) {
  const given = ['c_ct', 'water_depth_m'].filter(k => a[k] !== undefined);
  if (given.length !== 1) return 'c_ct, water_depth_m: give exactly one of them';
  if (a.water_depth_m === undefined) return null;
  const ratio = a.water_depth_m / a.draft_m;
  if (!atMost(1.0, ratio)) return `water_depth_m: water depth ${a.water_depth_m} m is less than the draft ${a.draft_m} m`;
  if (!atMost(CCT_CURVE[0][0], ratio)) {
    return 'water_depth_m: below depth/draft 1.2 the Table 4.2 C_CT is not established (the graph conflicts with the text '
      + 'value 6.00 at 1.00); give c_ct instead';
  }
  return null;
}

function compute(a) {
  const fromDepth = a.water_depth_m === undefined ? null : currentTransverseFactor(a.water_depth_m, a.draft_m);
  const cct = fromDepth === null ? a.c_ct : fromDepth.value;
  const cvf = a.wind_form_factor ?? CVF_DEFAULT;
  const cr = a.friction_coef ?? CR_IN_SERVICE;
  const xg = a.cg_fwd_m ?? null;
  const shift = xg === null ? 0.0 : xg / a.loa_m;
  const kevRow = KEV[a.superstructure];
  const kev = kevRow[a.loading];
  // Table 4.1: C_n = K_ev C_VF about the CG, moved to midships by (x_g / L) C_y.
  const cnW = cvf * kev + shift * cvf;
  const cnWRange = Object.values(kevRow).map(k => cvf * k + shift * cvf).sort((x, y) => x - y);
  // Tables 4.2 and 4.3: C_y = C_CT + C_r A_TCF / A_LC, A_TCF = (Lpp + 2D) B, A_LC = Lpp D.
  const ratio = ((a.lpp_m + 2.0 * a.draft_m) * a.beam_m) / (a.lpp_m * a.draft_m);
  const cyC = cct + cr * ratio;
  const cyCRange = [CR_NEW, CR_IN_SERVICE].map(c => cct + c * ratio);
  const cnC = cyC * KEC + shift * cyC;
  const windSpread = [CVF_MIN, CVT_GENERAL, CVF_MAX];

  const result = {
    wind_area_m2: a.wind_area_m2,
    wind_cy: cvf,
    wind_cn: cnW,
    wind_cy_cvf_1_0: windSpread[0],
    wind_cy_cvf_1_3: windSpread[windSpread.length - 1],
    wind_cn_low: cnWRange[0],
    wind_cn_high: cnWRange[cnWRange.length - 1],
    wind_kev: kev,
    cur_area_m2: a.lpp_m * a.draft_m,
    cur_cy: cyC,
    cur_cn: cnC,
    cur_cy_new_hull: cyCRange[0],
    cur_cy_in_service: cyCRange[1],
    cur_friction_part: cr * ratio,
    c_ct: cct,
    c_ct_status: fromDepth === null ? 'given' : 'assumed',
    c_ct_uncertainty: fromDepth === null ? null : fromDepth.uncertainty,
    depth_draft_ratio: fromDepth === null ? null : fromDepth.ratio,
    length_m: a.loa_m,
    yaw_about: xg === null ? 'centre_of_gravity' : 'midships',
    holding_load_factor: HOLDING,
    air_density_kg_m3: AIR_T_M3 * 1000.0,
    water_density_kg_m3: SEAWATER_T_M3 * 1000.0,
  };

  const warnings = [
    ...(xg === null ? ['The yaw coefficients are about the centre of gravity (Tables 4.1 and 4.2); the transfer to midships, '
      + 'which tug_push_alongside uses, needs cg_fwd_m, which was not given.'] : []),
    ...(fromDepth === null
      ? [`C_CT = ${cct} is a caller input; the C_CT curve against depth/draft (Table 4.2 graph, p. 134) is used only when `
        + 'water_depth_m is given instead.']
      : [`C_CT = ${cct} at depth/draft ${fromDepth.ratio} is read from the Table 4.2 graph (p. 134); the graph readings `
        + `are assumed pending verification against the printed ROM 3.1-99${fromDepth.uncertainty === null ? ''
          : `, reading uncertainty +/- ${fromDepth.uncertainty}`}.`, ...fromDepth.gaps]),
    'The Table 4.1 general form as printed repeats C_VL cos^2 in its second term; its beam value rests on the C_VT definition '
      + '(1.25 at 90 deg) only.',
    'The tug push-mode loss with speed (ROM 3.1-99 Figure 5.05) is a curve, not transcribed; push fractions in waves and with '
      + 'speed are not established.',
    'ROM densities are air 1.225 kg/m3 and salt water 1030 kg/m3; tug_push_alongside uses its own defaults (1.222 and 1025), '
      + 'so its forces differ from ROM forces by those ratios.',
  ];
  return {
    result,
    method: 'Beam wind at 90 deg, Table 4.1 simplified form F_TV = (rho/2g) C_VF V^2 A_LV: drag-form C_y = C_VF on A_LV; yaw '
      + 'about the CG C_n = K_ev C_VF with yaw arm L = overall length and eccentricity positive toward the bow. Beam current, '
      + 'Tables 4.2 and 4.3: C_y = C_CT + C_r (Lpp + 2D) B / (Lpp D) on A_LC = Lpp D, K_ec = 0 at 90 deg; with water_depth_m, '
      + 'C_CT is interpolated linearly in the Table 4.2 graph readings from depth/draft 1.2 to 7.0, 1.00 beyond. A CG x_g forward of '
      + 'midships adds (x_g / L) C_y to each yaw coefficient. Spread: C_VF 1.0 to 1.3 and the general-form C_VT 1.25; K_ev '
      + 'ballast and full load; C_r 0.001 (new) to 0.004 (in service). The 5.7.3 a) holding factor 1.25 is reported, not applied.',
    references: [
      `${ROM}: Table 4.1 (wind, simplified form, C_VF and K_ev, p. 127-131); Table 4.2 (current pressure, C_CT, K_ec, `
        + 'p. 133-135); Table 4.3 (current friction, C_r, p. 135-136); 5.7.3 a) (holding safety coefficient 1.25, p. 163)',
      'ROM 3.1-99 is free from Puertos del Estado (puertos.es); values and table numbers only',
    ],
    citations: [{
      code_id: 'ROM 3.1-99', publisher: 'Puertos del Estado', revision: '1999 (Spanish edition)',
      section: 'Tables 4.1, 4.2, 4.3; 5.7.3 a)',
      note: 'Values and table numbers only, as ported by digitalmodel tug.rom31_beam_coefficients (#7941).',
    }],
    assumptions: [
      'Beam wind and current at 90 deg to the centreline; positive eccentricity toward the bow turns the bow away from the '
        + 'tugs, on either side.',
      `Wind form factor C_VF = ${cvf} (Table 4.1 simplified form; 1.3 without model tests).`,
      `K_ev = ${kev} (${a.superstructure} superstructure, ${a.loading}).`,
      `Current C_CT = ${cct} ${fromDepth === null ? 'supplied for the depth/draft ratio' : 'from the Table 4.2 graph'}; `
        + `friction C_r = ${cr} on A_TCF = (Lpp + 2D) B.`,
    ],
    validity_range: [
      'Beam incidence (90 deg) only; other headings use the full Table 4.1 and 4.2 forms, not ported.',
      'ROM wind speed is a 1-minute mean at 10 m (15 s for ships under 25 m); current speed a 1-minute mean at half the draft.',
      'Steady loads only.',
    ],
    warnings,
  };
}

// The digitalmodel example combines UFC Figure 4-5 windage with the Figure 4-11 hull and assumes Lpp equals its waterline length.
const EXAMPLE = {
  wind_area_m2: 2239, loa_m: 135.6, superstructure: 'centred', loading: 'full_load',
  c_ct: 1, lpp_m: 124.36, beam_m: 11.58, draft_m: 4.389,
};

module.exports = {
  name: 'tug_rom31_beam_coefficients',
  listTitle: 'ROM beam loads',
  title: 'Ship beam wind and current coefficients (ROM 3.1-99)',
  description: 'Beam wind and current Cy and yaw Cn of a ship, ROM 3.1-99, as tug_push_alongside inputs.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.tug.rom31_beam_coefficients.beam_coefficients',
    'digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor',
  ],
  source: 'mcp-server/tools/tug-rom31-beam-coefficients.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The ROM 3.1-99 Table 4.1 to 4.3 forms and values of the golden review basis, written by hand in the tool '
        + 'test, worked again in this batch for the tool example (FFG-7 hull, Lpp 124.36 m, B 11.58 m, D 4.389 m, C_CT 1): '
        + 'A_LC = 124.36 x 4.389 = 545.816 m2; (Lpp + 2D) B / (Lpp D) = 2.82465; in-service C_r 0.004 gives current '
        + 'Cy = 1 + 0.01130 = 1.011299 (new hull 1.002825); wind Cy 1.3 at C_VF 1.3 and Cn = K_ev 0.02 x 1.3 = 0.026, the '
        + 'tool values. The comparator is the printed coefficient tables, not a worked example or a model test.',
    },
    known_limits: [
      'Beam (90 deg) coefficients only; oblique headings are not covered.',
      'The C_CT shallow-water factor is a caller input within 1.00 to 6.00, or read from water_depth_m on Table 4.2 graph readings (p. 134) assumed pending verification; below depth/draft 1.2 it is not established and the depth is refused.',
      'The yaw coefficients are about the centre of gravity; moving them to midships needs cg_fwd_m, else that transfer is not established.',
      'ROM densities (air 1.225, salt water 1030 kg/m3) differ from the tug_push_alongside defaults, so forces taken across differ by those ratios.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'ship beam wind and current coefficients by ROM 3.1', intro: 'get ROM 3.1 beam wind and current coefficients of a ship' },
    page: {
      summary: 'Transverse wind and current force coefficients and yaw moment coefficients of a ship at beam incidence from '
        + 'ROM 3.1-99, with the spread over the form factor, loading and hull friction, shaped as the inputs of tug_push_alongside.',
      basis: 'ROM 3.1-99 Tables 4.1, 4.2 and 4.3, as ported by digitalmodel',
      example: 'A ship 135.6 m overall with an 11.58 m beam and 4.389 m draft shows 2239 square metres to the wind. '
        + 'Assume the length between perpendiculars equals the 124.36 m waterline length. What are its ROM 3.1 beam wind '
        + 'and current coefficients in deep water for a tug push screen?',
    },
  },
};
