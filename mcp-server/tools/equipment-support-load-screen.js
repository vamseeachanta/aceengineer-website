'use strict';

// ASD reactions, governing combination and a compact W-shape shortlist for equipment carried on two parallel beams.
// Port of digitalmodel.structural.equipment_support.equipment_support_load_screen (#8130, part of digitalmodel#8061),
// with the 29.7 wind minimum applied here before the ASD combinations.
// footprint_m (a, B) is split into footprint_length_m and beam_spacing_m; the engine's nested seismic, wind and beam
// blocks are flattened (beam.required_zx_in3 becomes required_zx_in3), and noncompact_excluded lists designations only.

const REFERENCES = [
  'ASCE 7-16 Eq. 13.3-1 to 13.3-3: Fp with z / h = attachment_height_ratio, not more than 1 (13.3.1)',
  'ASCE 7-16 2.4.1 (1), (5) and (7): D, D + 0.6 W and 0.6 D + 0.6 W',
  'ASCE 7-16 2.4.5 (8) and (10): (1.0 + 0.14 SDS) D + 0.7 Eh and (0.6 - 0.14 SDS) D + 0.7 Eh',
  'ASCE 7-16 Eq. 26.10-1 qz = 0.00256 Kz Kzt Kd Ke V^2 (psf, mph) and Eq. 29.4-1 with G = 0.85 (26.11.1), F = max(qz G Cf, 16 psf) Af (29.7)',
  'Simply supported beam under a centred patch of length a by statics: M = P (2 L - a) / 8, end reaction P / 2',
  'AISC 360-16 F1 (Omega_b = 1.67), F2.1 (Mn = Fy Zx) and Table B4.1b cases 10 and 15 (compact flange and web)',
];

// Exact unit factors (NIST SP 811 B.8), as in digitalmodel.
const MPH_PER_MS = 1.0 / 0.44704;
const KSI_TO_PA = 6.894757293168361e6;
const IN3_TO_M3 = 0.0254 ** 3;
const PSF_TO_KPA = 0.45359237 * 9.80665 / 0.3048 ** 2 / 1000.0;
// AISC 360-16 modulus of elasticity of steel [ksi] and F1 flexure safety factor (ASD).
const E_STEEL_KSI = 29000.0;
const OMEGA_B = 1.67;

// W-shape rows of digitalmodel data/aisc_shapes.yaml (AISC Shapes Database v15.0), in that file's order, which sets
// the order of equal-weight ties. Lengths in in, Zx in in^3.
const W_SHAPES = [
  ['W14x90', { d: 14.0, bf: 14.52, tf: 0.71, tw: 0.44, k_des: 1.31, Zx: 157 }],
  ['W14x48', { d: 13.8, bf: 8.03, tf: 0.595, tw: 0.34, k_des: 1.19, Zx: 78.4 }],
  ['W14x22', { d: 13.7, bf: 5.0, tf: 0.335, tw: 0.23, k_des: 0.735, Zx: 33.2 }],
  ['W12x65', { d: 12.1, bf: 12.0, tf: 0.605, tw: 0.39, k_des: 1.2, Zx: 96.8 }],
  ['W10x49', { d: 10.0, bf: 10.0, tf: 0.56, tw: 0.34, k_des: 1.06, Zx: 60.4 }],
  ['W8x31', { d: 8.0, bf: 8.0, tf: 0.435, tw: 0.285, k_des: 0.829, Zx: 30.4 }],
  ['W6x15', { d: 5.99, bf: 5.99, tf: 0.26, tw: 0.23, k_des: 0.51, Zx: 10.8 }],
  ['W24x176', { d: 25.2, bf: 12.9, tf: 1.34, tw: 0.75, k_des: 1.84, Zx: 511 }],
  ['W36x150', { d: 35.9, bf: 12.0, tf: 0.94, tw: 0.625, k_des: 1.69, Zx: 581 }],
  ['W21x44', { d: 20.7, bf: 6.5, tf: 0.45, tw: 0.35, k_des: 0.95, Zx: 95.4 }],
];

const WIND_FIELDS = ['kz', 'kd', 'cf', 'projected_area_m2'];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'equipment_weight_kn', 'footprint_length_m', 'beam_spacing_m', 'span_m', 'sds', 'importance_factor',
    'wind_speed_ms', 'attachment_height_ratio', 'ap', 'rp', 'cg_height_m',
  ],
  properties: {
    equipment_weight_kn: { type: 'number', exclusiveMinimum: 0, maximum: 1e5, title: '[kN]', description: 'Weight [kN]' },
    footprint_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 50, title: 'a along span [m]', description: 'Footprint a along span [m]' },
    beam_spacing_m: { type: 'number', exclusiveMinimum: 0, maximum: 50, title: 'B [m]', description: 'Beam spacing B [m]' },
    span_m: { type: 'number', exclusiveMinimum: 0, maximum: 50, title: 'L [m]', description: 'Beam span L [m]' },
    sds: { type: 'number', minimum: 0, maximum: 3, description: '0: no seismic [g]' },
    importance_factor: { enum: [1.0, 1.5], description: 'Ip [-]' },
    wind_speed_ms: { type: 'number', minimum: 0, maximum: 100, description: 'V; 0: no wind [m/s]' },
    attachment_height_ratio: { type: 'number', minimum: 0, maximum: 10, description: 'z / h [-]' },
    ap: { type: 'number', exclusiveMinimum: 0, maximum: 2.5, description: '[-]' },
    rp: { type: 'number', exclusiveMinimum: 0, maximum: 12, description: '[-]' },
    cg_height_m: { type: 'number', minimum: 0, maximum: 50, description: 'CG above beam top [m]' },
    kz: { type: 'number', exclusiveMinimum: 0, maximum: 3, description: 'With wind [-]' },
    kd: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'With wind [-]' },
    cf: { type: 'number', exclusiveMinimum: 0, maximum: 3, description: 'With wind [-]' },
    projected_area_m2: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Af, with wind [m2]' },
    fy_ksi: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Default 50 [ksi]' },
  },
};

function crossCheck(a) {
  if (a.footprint_length_m > a.span_m) return 'footprint_length_m: must not exceed span_m';
  if (a.wind_speed_ms > 0) {
    const missing = WIND_FIELDS.filter(n => a[n] === undefined);
    if (missing.length) return `${missing.join(', ')}: field required when wind_speed_ms is above 0`;
  }
  return null;
}

// digitalmodel nonstructural_seismic_force(we, sds, ap, rp, ip, z_m=ratio, h_m=1.0).
function seismicForce(wp, s, ap, rp, ip, zM, hM) {
  const zOverH = Math.min(Math.max(zM, 0.0) / hM, 1.0);
  const fpEq = 0.4 * ap * s * wp / (rp / ip) * (1.0 + 2.0 * zOverH);
  const fpMax = 1.6 * s * ip * wp;
  const fpMin = 0.3 * s * ip * wp;
  if (fpEq > fpMax) return { fp_kn: fpMax, governing: 'Eq. 13.3-2 (upper bound)', fv_kn: 0.2 * s * wp };
  if (fpEq < fpMin) return { fp_kn: fpMin, governing: 'Eq. 13.3-3 (lower bound)', fv_kn: 0.2 * s * wp };
  return { fp_kn: fpEq, governing: 'Eq. 13.3-1', fv_kn: 0.2 * s * wp };
}

// digitalmodel wind_force_on_equipment.
function windForce(v, kz, kd, cf, af, kzt, ke, g) {
  const qPsf = 0.00256 * kz * kzt * kd * ke * (v * MPH_PER_MS) ** 2;
  const qKpa = qPsf * PSF_TO_KPA;
  return { qz_kpa: qKpa, force_kn: Math.max(qKpa * g * cf, 16 * PSF_TO_KPA) * af };
}

// digitalmodel _shortlist.
function shortlist(zReq, fy, count) {
  const lamF = 0.38 * Math.sqrt(E_STEEL_KSI / fy);
  const lamW = 3.76 * Math.sqrt(E_STEEL_KSI / fy);
  const ok = [];
  const excluded = [];
  for (const [name, row] of W_SHAPES) {
    const weight = Number(name.split('x')[1]);
    const flange = row.bf / (2.0 * row.tf);
    const web = (row.d - 2.0 * row.k_des) / row.tw;
    const entry = { designation: name, weight_lb_per_ft: weight, zx_in3: row.Zx, flange_ratio: flange, web_ratio: web };
    if (flange > lamF || web > lamW) {
      excluded.push(name);
    } else if (entry.zx_in3 >= zReq) {
      entry.utilisation = zReq / entry.zx_in3;
      ok.push(entry);
    }
  }
  ok.sort((p, q) => (p.weight_lb_per_ft - q.weight_lb_per_ft) || (q.zx_in3 - p.zx_in3));
  return { shortlist: ok.slice(0, count), excluded, lamF, lamW };
}

function compute(a) {
  const we = a.equipment_weight_kn;
  const len = a.footprint_length_m;
  const b = a.beam_spacing_m;
  const span = a.span_m;
  const s = a.sds;
  const hcg = a.cg_height_m;
  const fy = a.fy_ksi ?? 50.0;
  const count = 3;

  const seismic = s > 0
    ? seismicForce(we, s, a.ap, a.rp, a.importance_factor, a.attachment_height_ratio, 1.0)
    : null;
  const wind = a.wind_speed_ms > 0
    ? windForce(a.wind_speed_ms, a.kz, a.kd, a.cf, a.projected_area_m2, 1.0, 1.0, 0.85)
    : null;

  const combos = [['ASCE 7-16 2.4.1 (1): D', 1.0, 0.0]];
  if (wind !== null) {
    combos.push(['ASCE 7-16 2.4.1 (5): D + 0.6 W', 1.0, 0.6 * wind.force_kn]);
    combos.push(['ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W', 0.6, 0.6 * wind.force_kn]);
  }
  if (seismic !== null) {
    combos.push(['ASCE 7-16 2.4.5 (8): (1.0 + 0.14 SDS) D + 0.7 Eh', 1.0 + 0.14 * s, 0.7 * seismic.fp_kn]);
    combos.push(['ASCE 7-16 2.4.5 (10): (0.6 - 0.14 SDS) D + 0.7 Eh', 0.6 - 0.14 * s, 0.7 * seismic.fp_kn]);
  }
  const rows = combos.map(([name, kD, h]) => {
    const couple = h * hcg / b;
    const heavy = kD * we / 2.0 + couple;
    const light = kD * we / 2.0 - couple;
    return {
      combination: name,
      lateral_kn: h,
      beam_load_kn: heavy,
      light_beam_load_kn: light,
      beam_moment_knm: heavy * (2.0 * span - len) / 8.0,
      max_reaction_kn: heavy / 2.0,
      min_reaction_kn: light / 2.0,
      horizontal_per_support_kn: h / 4.0,
    };
  });
  // Python max() keeps the first of equal moments.
  const gov = rows.reduce((best, r) => (r.beam_moment_knm > best.beam_moment_knm ? r : best));
  const zReq = OMEGA_B * gov.beam_moment_knm * 1e3 / (fy * KSI_TO_PA) / IN3_TO_M3;
  const beam = shortlist(zReq, fy, count);
  const uplift = Math.min(...rows.map(r => r.min_reaction_kn)) < 0.0;
  const notEstablished = [
    'lateral-torsional buckling (Lb <= Lp assumed)', 'beam self-weight and shear', 'anchor design (ASCE 7-16 13.4)',
  ];
  if (!beam.shortlist.length) notEstablished.push('no compact shape in the catalogue carries the moment');

  const warnings = [];
  if (uplift) warnings.push('A support reaction is negative (uplift) under a stability combination: the supports need a tension connection');
  if (!beam.shortlist.length) warnings.push('No compact shape in the held W-shape list carries the governing moment');
  if (seismic === null && wind === null) warnings.push('sds and wind_speed_ms are both 0: only the dead load D is combined');

  return {
    result: {
      governing_combination: gov.combination,
      governing_beam_load_kn: gov.beam_load_kn,
      governing_beam_moment_knm: gov.beam_moment_knm,
      governing_max_reaction_kn: gov.max_reaction_kn,
      governing_min_reaction_kn: gov.min_reaction_kn,
      uplift,
      combinations: rows,
      seismic_fp_kn: seismic === null ? null : seismic.fp_kn,
      seismic_fp_governing: seismic === null ? null : seismic.governing,
      seismic_fv_kn: seismic === null ? null : seismic.fv_kn,
      wind_qz_kpa: wind === null ? null : wind.qz_kpa,
      wind_force_kn: wind === null ? null : wind.force_kn,
      required_zx_in3: zReq,
      fy_ksi: fy,
      omega_b: OMEGA_B,
      flange_limit: beam.lamF,
      web_limit: beam.lamW,
      shortlist: beam.shortlist,
      noncompact_excluded: beam.excluded,
      not_established: notEstablished,
    },
    method: 'The equipment sits on two parallel simply supported beams B apart; the equipment weight D is a centred patch of length a '
      + 'on each. The lateral force (Fp from ASCE 7-16 Eq. 13.3-1 to 13.3-3, or W from Eq. 29.4-1 with qz of Eq. 26.10-1 and a 16 psf minimum on Af per 29.7) '
      + 'acts across the beams at the centre-of-gravity height h, and the factored lateral force H adds H h / B to one beam. '
      + 'For each ASD combination (2.4.1 (1), (5), (7); 2.4.5 (8), (10)) the heavier beam carries P = kD D / 2 + H h / B, M = P (2 L - a) / 8 '
      + 'and end reactions P / 2. The largest moment governs; Zx required = Omega_b M / Fy (AISC 360-16 F1, F2.1). The '
      + 'lightest compact shapes (Table B4.1b cases 10 and 15, E = 29,000 ksi) with Zx at least that are shortlisted.',
    references: [...REFERENCES],
    citations: [
      {
        code_id: 'ASCE 7', publisher: 'American Society of Civil Engineers', revision: '7-16',
        section: '2.4.1 combinations 1, 5 and 7; 2.4.5 combinations 8 and 10; Eq. 13.3-1 to 13.3-3; Eq. 26.10-1 and 29.4-1; 26.11.1; 29.7',
        note: 'The screen applies the 29.7 minimum to the wind force before combining loads.',
      },
      {
        code_id: 'AISC 360', publisher: 'American Institute of Steel Construction', revision: '360-16',
        section: 'F1; F2.1; Table B4.1b cases 10 and 15',
        note: 'Clause numbers only, as ported by digitalmodel structural.equipment_support (#8130).',
      },
      {
        code_id: 'AISC Shapes Database', publisher: 'American Institute of Steel Construction', revision: 'v15.0',
        section: 'W-shape d, bf, tf, tw, k_des and Zx for 10 shapes',
        note: 'Rows as held by digitalmodel data/aisc_shapes.yaml.',
      },
    ],
    assumptions: [
      'Two identical simply supported beams; the equipment weight is shared equally and spread over the footprint length.',
      'Lateral-torsional buckling is not checked: the unbraced length is taken as not more than Lp.',
      'ap, Rp, Kz, Kd, Cf and Af are the caller\'s; z / h for Fp uses attachment_height_ratio, not more than 1 (13.3.1, assumed: the cap is read in UFC 3-301-01 for ASCE 7-22, not in the ASCE 7-16 text).',
      'Kzt = Ke = 1.0 and G = 0.85 (rigid, 26.11.1); rooftop GCr (29.4.1) not applied.',
      'Redundancy factor 1.0 for nonstructural components (ASCE 7-16 13.3.1); three shapes are shortlisted.',
    ],
    validity_range: [
      'Screening result, not a design or sign-off.',
      'Not established: lateral-torsional buckling, beam self-weight and shear, anchor design to ASCE 7-16 13.4; '
        + 'the shortlist covers only the 10 W-shapes held.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'fy_ksi', unit: 'ksi', low: 30, high: 80,
    basis: 'W-shape examples include ASTM A992 at 50 ksi and ASTM A913 Grades 65, 70 and 80',
    hint: 'A value in MPa must be multiplied by 0.145 to give ksi.',
  },
];

// Synthetic 100 kN skid chosen for hand arithmetic: a 2 m by 1.5 m footprint on two 4 m beams, SDS 1.0 g, ap 1.0,
// Rp 2.5, Ip 1.0 at grade, centre of gravity 1 m above the beam top. Fp = 0.3 x 100 = 30 kN (Eq. 13.3-3).
const EXAMPLE = {
  equipment_weight_kn: 100, footprint_length_m: 2, beam_spacing_m: 1.5, span_m: 4, sds: 1.0, importance_factor: 1.0,
  wind_speed_ms: 0, attachment_height_ratio: 0, ap: 1.0, rp: 2.5, cg_height_m: 1.0,
};

module.exports = {
  name: 'equipment_support_load_screen',
  title: 'Equipment support beams: ASD reactions and W-shape shortlist (ASCE 7-16, AISC 360-16)',
  description: 'Equipment on two beams: ASD reactions, uplift, lightest compact W-shapes (ASCE 7-16, AISC 360-16 F2.1).',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.structural.equipment_support.equipment_support_load_screen'],
  source: 'mcp-server/tools/equipment-support-load-screen.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (the tool example: 100 kN skid, 2 m footprint, two 4 m beams 1.5 m apart, SDS 1.0 g at grade), worked again in this batch: '
        + 'Fp = max(0.4 x 1 x 1.0 x 100 / 2.5, 0.3 x 1.0 x 1 x 100) = 30 kN (ASCE 7-16 Eq. 13.3-3 governs), per beam 1.14 x 50 + 0.7 x 30 x 1 / 1.5 = 71 kN, '
        + 'M = 71 x (2 x 4 - 2) / 8 = 53.25 kN m and Zx = 1.67 x 471.30 kip in / 50 ksi = 15.741 in3, the tool values. The other golden values are '
        + 'digitalmodel structural.equipment_support.equipment_support_load_screen (review basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'Two simply supported beams under a centred patch load: continuous beams, eccentric equipment and the stiffness of the skid are not modelled.',
      'The beam shortlist checks yielding of compact W shapes only (AISC 360-16 F2.1): lateral-torsional buckling (the unbraced length is taken as not more than Lp), beam self-weight, shear and anchor design (ASCE 7-16 13.4) are not checked.',
      'Seismic and wind inputs (SDS, ap, Rp, Ip, V, Kz, Kd) come from the user; no site hazard is looked up.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'equipment support beams', intro: 'size the steel beams under a skid or chiller' },
    page: {
      summary: 'Beam loads, moments and support reactions for equipment carried on two parallel steel beams, under the '
        + 'ASCE 7-16 ASD dead, wind and seismic combinations, with uplift flagged and the lightest compact W-shapes that '
        + 'carry the governing moment to AISC 360-16 F2.1.',
      basis: 'ASCE 7-16 2.4.1, 2.4.5, 13.3.1, 26.10, 29.4 and 29.7; AISC 360-16 F1, F2.1 and Table B4.1b',
      example: 'A 100 kN skid with a 2 m by 1.5 m footprint sits on two simply supported beams of 4 m span, 1.5 m apart, '
        + 'at grade (z / h = 0). SDS is 1.0 g, ap 1.0, Rp 2.5 and Ip 1.0; the wind speed is 0 (no wind case) and its '
        + 'centre of gravity is 1 m above the beam top. Which combination governs, and which W-shapes carry it?',
    },
  },
};
