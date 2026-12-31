'use strict';

const { exceeds, below } = require('../limits');

// Bearing, overturning, sliding and anchor demand of an equipment pad on soil under a seismic or wind lateral force.
// Port of digitalmodel.structural.equipment_support.equipment_pad_bearing_check (#8078, #8111, part of
// digitalmodel#8061), with the same order of arithmetic, including the fixes of digitalmodel#8134 (bearing over D
// and both lateral combinations; cohesion over the contact area of the stability combination; ASCE 7-16 2.4.5). The engine's nested result is flattened here
// (bearing.q_max_kpa becomes bearing_q_max_kpa); pad_dims_m (L, B) is split into pad_length_m and pad_width_m.

const REFERENCES = [
  'ASCE 7-16 2.4.5 (ASD with seismic load effects; Ev and Eh per 12.4.2): (1.0 + 0.14 SDS) D + 0.7 Eh (increased D) '
    + 'and (0.6 - 0.14 SDS) D + 0.7 Eh (reduced D); item numbers within 2.4.5 not cited (text not read)',
  'ASCE 7-16 2.4.1 (5) and (7): D + 0.6 W and 0.6 D + 0.6 W (item numbers assumed, as held by digitalmodel)',
  'IBC 2021 Table 1806.2: presumptive vertical bearing, friction coefficient and cohesion by class of material; '
    + '1806.3.2: class 5 sliding resistance not more than one-half the dead load',
  'Rigid rectangular pad by statics: q = P / (B L) (1 +/- 6 e / L) for e <= L / 6, else 2 P / (3 B (L / 2 - e))',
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
    pad_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Along the force [m]' },
    pad_width_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' },
    soil_allowable_bearing_kpa: {
      type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[kPa]',
    },
    soil_class: { enum: [1, 2, 3, 4, 5], description: '1 rock to 5 clay [-]' },
    lateral_load: { enum: ['seismic', 'wind'] }, // default seismic
    lateral_force_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'Nominal (unfactored) Fp or W, default 0 [kN]' },
    sds: { type: 'number', minimum: 0, maximum: 3, description: '[g]' },
    force_height_m: { type: 'number', minimum: 0, maximum: 100, description: 'Default 0 [m]' },
    eccentricity_m: {
      type: 'number', minimum: -50, maximum: 50, description: 'Weight offset along L, + in force direction, default 0 [m]',
    },
    pad_weight_kn: { type: 'number', minimum: 0, maximum: 1e6, description: 'Default 0 [kN]' },
    anchor_spacing_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: '[m]' },
  },
};

function crossCheck(a) {
  if (a.soil_allowable_bearing_kpa === undefined && a.soil_class === undefined) {
    return 'soil_allowable_bearing_kpa or soil_class: give at least one';
  }
  if ((a.lateral_load ?? 'seismic') === 'seismic' && a.sds === undefined) {
    return "sds: field required when lateral_load is 'seismic'";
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

function compute(a) {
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
      bearing: 'ASCE 7-16 2.4.5, increased D: (1.0 + 0.14 SDS) D + 0.7 Eh',
      stability: 'ASCE 7-16 2.4.5, reduced D: (0.6 - 0.14 SDS) D + 0.7 Eh',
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
  // contact the reduced dead load gives the higher peak; digitalmodel#8134). The first case of equal peaks governs.
  const gravity = pressure(dead, ecc >= 0 ? we * ecc : -we * ecc, length, width);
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

  // Sliding, stability combination (IBC 1806.2, 1806.3.2).
  let slidingResistance = null;
  let slidingRatio = null;
  let slidingBasis = 'not established: sliding resistance needs a soil class';
  const contactArea = width * stability.contact_length_m;
  if (soil !== null) {
    if (soil.friction_coefficient !== null) {
      slidingResistance = Math.max(soil.friction_coefficient * pS, 0.0);
      slidingBasis = 'friction coefficient x dead load (IBC Table 1806.2)';
    } else {
      slidingResistance = Math.max(Math.min(soil.cohesion_kpa * contactArea, 0.5 * pS), 0.0);
      slidingBasis = 'cohesion x contact area of the stability combination, not more than half the dead load '
        + '(IBC Table 1806.2 note, 1806.3.2)';
    }
    slidingRatio = hF > 0 ? slidingResistance / hF : null;
  }

  let anchorTension = null;
  let anchorShear = null;
  if (a.anchor_spacing_m !== undefined) {
    anchorTension = Math.max(mLat / a.anchor_spacing_m - kStab * we / 2.0, 0.0);
    anchorShear = hF;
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

  const warnings = [];
  if (open.includes('sliding')) warnings.push('Sliding is not established: give soil_class for the IBC Table 1806.2 resistance');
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
      anchor_shear_kn: anchorShear,
      soil_class: soil === null ? null : a.soil_class,
      soil_vertical_kpa: soil === null ? null : soil.vertical_kpa,
      soil_friction_coefficient: soil === null ? null : soil.friction_coefficient,
      soil_cohesion_kpa: soil === null ? null : soil.cohesion_kpa,
    },
    method: 'Rigid rectangular pad on soil. Dead load D is the equipment plus the pad. Bearing takes the largest peak '
      + 'pressure of D alone and of both lateral combinations (seismic: ASCE 7-16 2.4.5, increased and reduced D; '
      + 'wind: 2.4.1 (5) and (7)), by statics: trapezoidal for e <= L / 6, triangular over 3 (L / 2 - e) otherwise; '
      + 'at partial contact the reduced-D combination can give the higher peak. Overturning about the toe, sliding '
      + 'and anchor uplift use the reduced-D (stability) combination. Sliding resistance is the IBC 2021 Table 1806.2 '
      + 'friction coefficient times the dead load, or for class 5 the cohesion times the contact area B x contact '
      + 'length of the stability combination, not more than half the dead load (1806.3.2). No one-third increase is '
      + 'applied (1806.1).',
    references: [...REFERENCES],
    citations: [
      {
        code_id: 'ASCE 7', publisher: 'American Society of Civil Engineers', revision: '7-16',
        section: '2.4.1 combinations 5 and 7; 2.4.5 (ASD combinations with seismic load effects); 12.4.2',
        note: 'Clause numbers as ported by digitalmodel structural.equipment_support (#8078, #8111, #8134). In 7-16 the '
          + 'seismic combinations are in 2.4.5, not 12.4.2.3 (ICC sample 4034S18). The 2.4.1 item numbers and the '
          + 'items within 2.4.5 are assumed: the 7-16 text was not read.',
      },
      {
        code_id: 'IBC', publisher: 'International Code Council', revision: '2021',
        section: 'Table 1806.2; 1806.3.2',
        note: 'Presumptive values as held by digitalmodel IBC_TABLE_1806_2, read from the 2021 Illinois Building Code '
          + '(IBC 2021 as adopted), retrieved 26 Dec 2026.',
      },
    ],
    assumptions: [
      'The pad is rigid and the lateral force acts along L; the force height is measured from the pad base.',
      'Redundancy factor 1.0 for nonstructural components (ASCE 7-16 13.3.1).',
      'Presumptive soil values apply only where the building official accepts the soil classification (IBC 1806.2).',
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
  lateral_force_kn: 60, sds: 1.0, force_height_m: 1.5, pad_weight_kn: 72, anchor_spacing_m: 2,
};

module.exports = {
  name: 'equipment_pad_bearing_check',
  title: 'Equipment pad bearing, overturning and sliding (ASCE 7-16, IBC 1806)',
  description: 'Equipment pad on soil: bearing, overturning, sliding and anchor uplift under seismic or wind load '
    + '(ASCE 7-16 ASD combinations, IBC 2021 Table 1806.2).',
  listDescription: 'Pad bearing, overturning, sliding, uplift (ASCE 7-16 ASD, IBC 1806.2).',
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
        + '42 kN. Overturning, sliding and anchor uplift are checked against digitalmodel structural.equipment_support '
        + 'by parity. No published worked example is pinned.',
    },
    known_limits: [
      'Rigid pad with linear soil pressure; passive lateral bearing, pad flexure and punching are not covered.',
      'Anchor demand is ASD-level without overstrength; anchor design to ASCE 7-16 13.4.2 is not covered.',
      'Allowable bearing is the IBC presumptive value or the caller\'s; no site-specific geotechnical capacity is computed.',
    ],
  },
  catalog: {
    label: { text: 'equipment pad bearing', intro: 'check a skid or generator pad for bearing, overturning and sliding' },
    page: {
      summary: 'Peak bearing pressure of a rigid equipment pad against the allowable or the IBC 2021 Table 1806.2 '
        + 'presumptive value, overturning about the toe, sliding resistance and anchor uplift, under the ASCE 7-16 '
        + 'ASD seismic or wind combinations.',
      basis: 'ASCE 7-16 2.4.1 and 2.4.5; IBC 2021 Table 1806.2 and 1806.3.2, as ported by digitalmodel',
      example: 'A 200 kN skid stands on a 4 m by 3 m concrete pad of 72 kN on gravel (IBC class 3). Its seismic force '
        + 'Fp is 60 kN, the code minimum for this unit, at 1.5 m above the pad base, SDS is 1.0 g and the anchor lines '
        + 'are 2 m apart. Does the pad pass bearing, overturning and sliding?',
    },
  },
};
