'use strict';

const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { exceeds, below } = require('../limits');

// Bearing, overturning, sliding and anchor demand of an equipment pad on soil under a seismic or wind lateral force.
// Port of digitalmodel.structural.equipment_support.equipment_pad_bearing_check (digitalmodel#8061).
// Beyond #8134, compare both capped cohesion resistances and include eccentric weight in anchor uplift.
// Flatten the result and split pad_dims_m into pad_length_m and pad_width_m.

const REFERENCES = [
  'ASCE 7-16 2.4.5 (8) and (10) (ASD with seismic load effects; Ev and Eh per 12.4.2): (1.0 + 0.14 SDS) D + 0.7 Eh '
    + '(increased D) and (0.6 - 0.14 SDS) D + 0.7 Eh (reduced D)',
  'ASCE 7-16 2.4.1 (5) and (7): D + 0.6 W and 0.6 D + 0.6 W',
  'IBC 2021 Table 1806.2: presumptive vertical bearing, friction coefficient and cohesion by class of material; '
    + '1806.3.2: class 5 sliding resistance not more than one-half the dead load',
  'Rigid rectangular pad by statics: q = P / (B L) (1 +/- 6 e / L) for e <= L / 6; q_max = 2 P / (3 B (L / 2 - e)) for L / 6 < e < L / 2; no compressive bearing equilibrium for e >= L / 2',
];

// 1 psf = 0.45359237 kg x 9.80665 m/s^2 / 0.3048^2 m^2, in kPa (digitalmodel PSF_TO_KPA).
const PSF_TO_KPA = 0.45359237 * 9.80665 / 0.3048 ** 2 / 1000.0;

// IBC 2021 Table 1806.2 rows as held by digitalmodel IBC_TABLE_1806_2 (psf; friction coefficient dimensionless).
const IBC_TABLE_1806_2 = {
  1: { material: 'Crystalline bedrock', vertical_psf: 12000.0, friction_coefficient: 0.70, cohesion_psf: null },
  2: { material: 'Sedimentary and foliated rock', vertical_psf: 4000.0, friction_coefficient: 0.35, cohesion_psf: null },
  3: { material: 'Sandy gravel and gravel (GW and GP)', vertical_psf: 3000.0, friction_coefficient: 0.35, cohesion_psf: null },
  4: {
    material: 'Sand, silty sand, clayey sand, silty gravel and clayey gravel (SW, SP, SM, SC, GM and GC)',
    vertical_psf: 2000.0, friction_coefficient: 0.25, cohesion_psf: null,
  },
  5: {
    material: 'Clay, sandy clay, silty clay, clayey silt, silt and sandy silt (CL, ML, MH and CH)',
    vertical_psf: 1500.0, friction_coefficient: null, cohesion_psf: 130.0,
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['equipment_weight_kn', 'pad_length_m', 'pad_width_m'],
  properties: {
    equipment_weight_kn: { type: 'number', exclusiveMinimum: 0, maximum: 1e6, description: '[kN]' },
    pad_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' },
    pad_width_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' },
    soil_allowable_bearing_kpa: {
      type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[kPa]',
    },
    soil_class: { enum: [1, 2, 3, 4, 5], title: '[-]', description: '1 rock to 5 clay [-]' },
    lateral_load: { enum: ['seismic', 'wind'], description: 'Default seismic' },
    lateral_force_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'Nominal (unfactored) Fp/W, default 0 [kN]' },
    sds: { type: 'number', minimum: 0, maximum: 3, description: '[g]' },
    force_height_m: { type: 'number', minimum: 0, maximum: 100, title: 'Default 0 [m]', description: 'Force height above the pad base, default 0 [m]' },
    eccentricity_m: {
      type: 'number', minimum: -50, maximum: 50, title: 'CG + in force direction, default 0 [m]',
      description: 'CG offset, + in force direction, default 0 [m]',
    },
    pad_weight_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'Default 0 [kN]' },
    mounting_height_m: {
      type: 'number', minimum: 0, maximum: 100, title: '[m]',
      description: 'Equipment mounting surface above the pad base, required for anchor uplift [m]',
    },
    anchor_spacing_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' },
  },
};

// After schema validation, both heights are finite metres above the same base.
function crossCheck(a) {
  if (a.soil_allowable_bearing_kpa === undefined && a.soil_class === undefined) {
    return 'soil_allowable_bearing_kpa or soil_class: give at least one';
  }
  if ((a.lateral_load ?? 'seismic') === 'seismic' && a.sds === undefined) {
    return "sds: field required when lateral_load is 'seismic'";
  }
  if (a.mounting_height_m !== undefined && a.mounting_height_m > (a.force_height_m ?? 0)) {
    return 'mounting_height_m: must not exceed force_height_m';
  }
  return null;
}

// digitalmodel _pressure.
function pressure(p, m, length, width) {
  const e = m / p;
  if (e <= length / 6.0) {
    return {
      eccentricity_m: e, full_contact: true,
      q_max_kpa: p / (width * length) * (1.0 + 6.0 * e / length),
      q_min_kpa: p / (width * length) * (1.0 - 6.0 * e / length),
      contact_length_m: length,
    };
  }
  if (e < length / 2.0) {
    return {
      eccentricity_m: e, full_contact: false,
      q_max_kpa: 2.0 * p / (3.0 * width * (length / 2.0 - e)),
      q_min_kpa: 0.0, contact_length_m: 3.0 * (length / 2.0 - e),
    };
  }
  return { eccentricity_m: e, full_contact: false, q_max_kpa: null, q_min_kpa: null, contact_length_m: 0.0 };
}

// Direct calls take finite numbers in the schema ranges and the seismic or wind choice.
// The MCP handler also reads numeric text before applying the same checks.
function compute(a) {
  const problem = validate(inputSchema, a) || crossCheck(a);
  if (problem) throw new RefusedInput(problem);

  const we = a.equipment_weight_kn;
  const length = a.pad_length_m;
  const width = a.pad_width_m;
  const wpad = a.pad_weight_kn ?? 0.0;
  const hForce = a.lateral_force_kn ?? 0.0;
  const lever = a.force_height_m ?? 0.0;
  const ecc = a.eccentricity_m ?? 0.0;
  const lateralLoad = a.lateral_load ?? 'seismic';

  let soil = null;
  if (a.soil_class !== undefined) {
    const row = IBC_TABLE_1806_2[a.soil_class];
    soil = {
      ...row,
      vertical_kpa: row.vertical_psf * PSF_TO_KPA,
      cohesion_kpa: row.cohesion_psf === null ? null : row.cohesion_psf * PSF_TO_KPA,
    };
  }
  let allowable;
  let allowableSource;
  if (a.soil_allowable_bearing_kpa !== undefined) {
    allowable = a.soil_allowable_bearing_kpa;
    allowableSource = 'user supplied';
  } else {
    allowable = soil.vertical_kpa;
    allowableSource = `IBC 2021 Table 1806.2, class ${a.soil_class}`;
  }

  let kBear;
  let kStab;
  let kH;
  let combos;
  if (lateralLoad === 'seismic') {
    const s = a.sds;
    kBear = 1.0 + 0.14 * s;
    kStab = 0.6 - 0.14 * s;
    kH = 0.7;
    combos = {
      bearing: 'ASCE 7-16 2.4.5 (8), increased D: (1.0 + 0.14 SDS) D + 0.7 Eh',
      stability: 'ASCE 7-16 2.4.5 (10), reduced D: (0.6 - 0.14 SDS) D + 0.7 Eh',
    };
  } else {
    kBear = 1.0;
    kStab = 0.6;
    kH = 0.6;
    combos = { bearing: 'ASCE 7-16 2.4.1 (5): D + 0.6 W', stability: 'ASCE 7-16 2.4.1 (7): 0.6 D + 0.6 W' };
  }

  const dead = we + wpad;
  const hF = kH * hForce;
  const mLat = hF * lever;

  // Bearing: worst of gravity alone (D), the bearing combination and the stability combination (at partial
  // contact the reduced dead load can give the higher peak; digitalmodel#8134). The first case of equal peaks governs.
  const mD = Math.abs(we * ecc);
  const gravity = pressure(dead, mD, length, width);
  const pB = kBear * dead;
  const mB = mLat + kBear * we * ecc;
  const lateral = pressure(pB, Math.abs(mB), length, width);
  const pS = kStab * dead;
  const mS = mLat + kStab * we * ecc;
  const stability = pS > 0 ? pressure(pS, Math.abs(mS), length, width)
    : { eccentricity_m: null, full_contact: false, q_max_kpa: null, q_min_kpa: null, contact_length_m: 0.0 };
  const cases = [['D', gravity, dead], [combos.bearing, lateral, pB], [combos.stability, stability, pS]];
  let gov = cases.find(([, c]) => c.q_max_kpa === null);
  if (!gov) gov = cases.reduce((best, c) => (c[1].q_max_kpa > best[1].q_max_kpa ? c : best));
  const [govName, govCase, govP] = gov;
  const utilisation = govCase.q_max_kpa === null ? null : govCase.q_max_kpa / allowable;

  // Overturning about the pad toe, stability combination.
  const mRes = pS * length / 2.0 - kStab * we * ecc;
  let otRatio;
  if (mLat > 0) otRatio = mRes / mLat;
  else otRatio = mRes > 0 ? Infinity : 0.0;

  // Reduced D always governs friction. An opposing offset can leave less contact under the other combination.
  let slidingResistance = null;
  let slidingRatio = null;
  let slidingBasis = 'not established: sliding resistance needs a soil class';
  let contactArea = width * stability.contact_length_m;
  if (soil !== null) {
    if (soil.friction_coefficient !== null) {
      slidingResistance = Math.max(soil.friction_coefficient * pS, 0.0);
      slidingBasis = 'friction coefficient x dead load (IBC Table 1806.2)';
    } else {
      const lateralArea = width * lateral.contact_length_m;
      const reduced = Math.min(soil.cohesion_kpa * contactArea, 0.5 * pS);
      const unreduced = Math.min(soil.cohesion_kpa * lateralArea, 0.5 * pB);
      slidingResistance = Math.min(reduced, unreduced);
      if (unreduced < reduced) contactArea = lateralArea;
      slidingBasis = 'least resistance across both lateral combinations, cohesion x contact area capped at half '
        + 'each dead load (IBC Table 1806.2, 1806.3.2)';
    }
    slidingRatio = hF > 0 ? slidingResistance / hF : null;
  }

  const warnings = [];
  let anchorTension = null;
  const d = a.anchor_spacing_m;
  if (d !== undefined && a.mounting_height_m === undefined) {
    warnings.push('Anchor uplift withheld. Give mounting_height_m.');
  } else if (d !== undefined) {
    // Take moments at the equipment mount. Only equipment weight clamps the two lines at +/-d/2.
    const mAnchor = hF * (lever - a.mounting_height_m);
    anchorTension = Math.max(0,
      mD / d - we / 2,
      Math.abs(mAnchor + kBear * we * ecc) / d - kBear * we / 2,
      Math.abs(mAnchor + kStab * we * ecc) / d - kStab * we / 2);
  }

  const failed = [];
  const open = [];
  if (utilisation === null || exceeds(utilisation, 1.0)) failed.push('bearing');
  if (Number.isFinite(otRatio) && below(otRatio, 1.0)) failed.push('overturning');
  if (slidingRatio === null) {
    if (hF > 0) open.push('sliding');
  } else if (below(slidingRatio, 1.0)) {
    failed.push('sliding');
  }
  let passes = true;
  if (failed.length) passes = false;
  else if (open.length) passes = null;

  if (open.includes('sliding')) warnings.push('Sliding is not established. Give the soil class for sliding resistance.');
  if (failed.includes('bearing') && utilisation === null) {
    warnings.push('The resultant lies outside the pad (e >= L / 2): no bearing under the governing combination');
  }

  return {
    result: {
      within_limits: passes,
      failed_checks: failed,
      not_established: open,
      lateral_load: lateralLoad,
      bearing_combination: govName,
      bearing_vertical_kn: govP,
      bearing_eccentricity_m: govCase.eccentricity_m,
      bearing_full_contact: govCase.full_contact,
      bearing_contact_length_m: govCase.contact_length_m,
      bearing_q_max_kpa: govCase.q_max_kpa,
      bearing_q_min_kpa: govCase.q_min_kpa,
      bearing_allowable_kpa: allowable,
      bearing_allowable_source: allowableSource,
      bearing_utilisation: utilisation,
      overturning_combination: combos.stability,
      overturning_resisting_moment_knm: mRes,
      overturning_moment_knm: mLat,
      overturning_ratio: Number.isFinite(otRatio) ? otRatio : null,
      sliding_demand_kn: hF,
      sliding_resistance_kn: slidingResistance,
      sliding_ratio: slidingRatio,
      sliding_basis: slidingBasis,
      sliding_contact_area_m2: contactArea,
      anchor_tension_per_side_kn: anchorTension,
      anchor_shear_kn: d === undefined ? null : hF,
      soil_class: soil === null ? null : a.soil_class,
      soil_vertical_kpa: soil === null ? null : soil.vertical_kpa,
      soil_friction_coefficient: soil === null ? null : soil.friction_coefficient,
      soil_cohesion_kpa: soil === null ? null : soil.cohesion_kpa,
    },
    method: 'Rigid rectangular pad on soil. Dead load D is the equipment plus the pad. Bearing takes the largest peak '
      + 'pressure of D alone and of both lateral combinations (seismic: ASCE 7-16 2.4.5 (8) and (10), increased and reduced D; '
      + 'wind: 2.4.1 (5) and (7)), by statics: trapezoidal for e <= L / 6, triangular over 3 (L / 2 - e) for L / 6 < e < L / 2; at e >= L / 2 '
      + 'no compressive bearing equilibrium exists, so no pressure is given and bearing fails; '
      + 'overturning about the toe and friction use reduced D. For class 5, take the lower resistance of both '
      + 'lateral combinations. In each, cap cohesion times contact area at half the factored dead load '
      + '(IBC 2021 Table 1806.2 and 1806.3.2). No one-third increase applies (1806.1). '
      + 'Anchor uplift is the greatest tension on either line under D or either lateral combination. '
      + 'Use the full force height for the pad and force_height_m minus mounting_height_m for uplift. '
      + 'Divide the magnitude of the combined lateral and eccentric weight moment by the anchor spacing, '
      + 'then subtract half the factored equipment weight, with a minimum of zero.',
    references: [...REFERENCES],
    citations: [
      {
        code_id: 'ASCE 7', publisher: 'American Society of Civil Engineers', revision: '7-16',
        section: '2.4.1 combinations 5 and 7; 2.4.5 combinations 8 and 10 (ASD with seismic load effects); 12.4.2',
        note: 'Clause numbers as ported by digitalmodel structural.equipment_support (#8078, #8111, #8134). In 7-16 the '
          + 'seismic combinations are in 2.4.5, not 12.4.2.3 (ICC sample 4034S18). Item numbers 2.4.1 (5), (7) and '
          + '2.4.5 (8), (10) as tabulated from ASCE 7-16 in AJER 9(5), 2020, Table 1; the 7-16 text was not read.',
      },
      {
        code_id: 'IBC', publisher: 'International Code Council', revision: '2021',
        section: 'Table 1806.2; 1806.3.2',
        note: 'Soil values, contact area (footnote b) and sliding cap checked against the 2021 Seattle Building Code, Chapter 18, p. 7 of the PDF.',
      },
    ],
    assumptions: [
      'The pad is rigid and the lateral force acts along L; the force height is measured from the pad base.',
      'The mounting surface lies between the pad base and the force elevation. Both heights are measured from the pad base.',
      'Anchor lines are symmetric about the pad center. The equipment weight acts at eccentricity_m from that center.',
      'Redundancy factor 1.0 for nonstructural components (ASCE 7-16 13.3.1).',
      'It is assumed that the building official accepts the soil classification used for presumptive values.',
    ],
    validity_range: [
      'Screening result, not a design or sign-off.',
      'Not established: passive lateral bearing, pad flexure and punching, and anchor design to ASCE 7-16 13.4.2; '
        + 'the anchor demand is ASD-level without overstrength.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'soil_allowable_bearing_kpa', unit: 'kPa', low: 20, high: 1000,
    basis: 'IBC 2021 Table 1806.2 presumptive values run from 1500 psf (72 kPa) to 12000 psf (575 kPa); an allowable '
      + 'above 1000 kPa is most likely a value in psf, and one below 20 kPa a value in ksf',
    hint: 'A value in psf must be multiplied by 0.0479; a value in ksf by 47.9.',
  },
];

// Synthetic pad chosen for hand arithmetic: a 200 kN skid on a 4 m x 3 m pad of 72 kN on IBC class 3 gravel,
// Fp 60 kN at 1.5 m (the ASCE 7-16 Eq. 13.3-3 floor 0.3 SDS Ip Wp with Ip = 1.0), SDS 1.0 g, anchor lines 2 m apart.
const EXAMPLE = {
  equipment_weight_kn: 200, pad_length_m: 4, pad_width_m: 3, soil_class: 3, lateral_load: 'seismic',
  lateral_force_kn: 60, sds: 1.0, force_height_m: 1.5, pad_weight_kn: 72, anchor_spacing_m: 2, mounting_height_m: 0.25,
};

module.exports = {
  name: 'equipment_pad_bearing_check',
  title: 'Equipment pad bearing, overturning and sliding (ASCE 7-16, IBC 1806)',
  description: 'Equipment pad on soil: bearing, overturning, sliding and anchor uplift under seismic or wind load '
    + '(ASCE 7-16 ASD combinations, IBC 2021 Table 1806.2).',
  listDescription: 'L along force. Pad-centered anchors. Heights from pad base. ASCE 7-16 ASD, IBC 1806.2.',
  inputSchema,
  crossCheck,
  compute,
  verdicts: [{ field: 'within_limits', pass: true }],
  unitChecks,
  portedFrom: ['digitalmodel.structural.equipment_support.equipment_pad_bearing_check'],
  source: 'mcp-server/tools/equipment-pad-bearing-check.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example by hand (ASCE 7-16 ASD combinations, IBC 2021 Table 1806.2): D = 200 + 72 = 272 kN; '
        + '(1.0 + 0.14 SDS) D = 310.08 kN with M = 0.7 x 60 x 1.5 = 63 kN m, e = 0.2032 m <= L/6, q_max = 310.08 / 12 x '
        + '(1 + 6 x 0.2032 / 4) = 33.72 kPa against 3000 psf = 143.64 kPa; sliding 0.35 x 0.46 x 272 = 43.79 kN against '
        + '42 kN. Hand checks cover class 5 sliding and eccentric anchor uplift where the engine differs. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Rigid pad with linear soil pressure; passive lateral bearing, pad flexure and punching are not covered.',
      'Uplift requires mounting height and two anchor lines symmetric about the pad center. Demand excludes overstrength and anchor design to ASCE 7-16 13.4.2.',
      'Allowable bearing is the IBC presumptive value or the caller\'s; no site-specific geotechnical capacity is computed.',
    ],
  },
  catalog: {
    label: { text: 'equipment pad bearing', intro: 'check a skid or generator pad for bearing, overturning and sliding' },
    page: {
      summary: 'Peak bearing pressure of a rigid equipment pad against the allowable or the IBC 2021 Table 1806.2 '
        + 'presumptive value, overturning about the toe, sliding resistance and anchor uplift, under the ASCE 7-16 '
        + 'ASD seismic or wind combinations.',
      basis: 'ASCE 7-16 2.4.1 (5), (7) and 2.4.5 (8), (10); IBC 2021 Table 1806.2 and 1806.3.2, as ported by digitalmodel',
      example: 'A 200 kN skid stands on a 4 m by 3 m concrete pad of 72 kN on gravel (IBC class 3). Its seismic force '
        + 'Fp is 60 kN at 1.5 m above the pad base. SDS is 1.0 g. The skid mounts 0.25 m above the pad base '
        + 'on two anchor lines 2 m apart about the pad center. Does the pad pass bearing, overturning and sliding?',
    },
  },
};
