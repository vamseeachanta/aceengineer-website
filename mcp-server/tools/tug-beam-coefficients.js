'use strict';

// Beam (90 deg) wind and current force and yaw coefficients of a ship from UFC 4-159-03, shaped as the inputs of
// tug_push_alongside. Port of digitalmodel.tug.ufc_beam_coefficients.beam_coefficients (part of digitalmodel#7718),
// with the same order of arithmetic. Values and equation numbers of UFC 4-159-03 (12 March 2020) only.

const UFC = 'UFC 4-159-03 (12 March 2020) Design: Moorings';
// ufc_beam_coefficients.EMPIRICAL_C: Table 4-2 empirical C of Eq. 4-2.
const EMPIRICAL_C = { hull_dominated: 0.82, typical: 0.92, extensive_superstructure: 1.02 };
// ufc_beam_coefficients.REFERENCE_HEIGHT_M: Eq. 4-2 reference height [m].
const HR = 10;
// ufc_beam_coefficients.WIND_YAW_TABLE_4_5: Table 4-5 [theta_z deg, a1, a2].
const WIND_YAW = {
  liner: [80, 0.075, 0.14],
  carrier: [90, 0.068, 0.072],
  tanker_center_island_cluttered_deck: [95, 0.077, 0.07],
  tanker_center_island_trim_deck: [100, 0.085, 0.04],
  destroyer: [68, 0.02, 0.12],
  others_stern_superstructure: [130, 0.13, 0.025],
  others_aft_midships_superstructure: [102, 0.096, 0.029],
  others_midships_superstructure: [90, 0.1, 0.1],
  others_forward_midships_superstructure: [75, 0.03, 0.05],
  others_bow_superstructure: [105, 0.18, 0.12],
};
// ufc_beam_coefficients.CURRENT_ECCENTRICITY_TABLE_4_10: Table 4-10 [a, b per deg].
const ECCENTRICITY = { series_60: [-0.291, 0.00353], ffg: [-0.201, 0.00221], cve_55: [-0.168, 0.00189], ss_212: [-0.244, 0.00255] };
// ufc_beam_coefficients.C1_SHALLOW and K_EXPONENTS: Eq. 4-10 with the model-data exponents.
const C1 = 3.2;
const K_EXPONENTS = [2, 3, 5];
const THETA = 90;
const rad = deg => (deg * Math.PI) / 180;

const positive = (max, description, title = description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, title, description });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['wind_ship_type', 'wind_yaw_row', 'current_hull', 'water_depth_m', 'super_height_m', 'hull_height_m', 'super_area_m2', 'hull_area_m2', 'side_area_m2',
    'lwl_m', 'beam_m', 'draft_m', 'midship_coef', 'volume_m3'],
  properties: {
    wind_ship_type: { enum: Object.keys(EMPIRICAL_C), description: 'Table 4-2 C' },
    wind_yaw_row: { enum: Object.keys(WIND_YAW), description: 'Table 4-5 row' },
    current_hull: { enum: Object.keys(ECCENTRICITY), description: 'Table 4-10 hull' },
    water_depth_m: positive(1000, 'Water depth [m]', '[m]'),
    super_height_m: positive(100, 'Superstructure height above waterline [m]', 'Superstructure above waterline [m]'),
    hull_height_m: positive(50, 'Hull height, AH/LwL [m]', 'AH/LwL [m]'),
    super_area_m2: positive(50000, 'Superstructure side area [m^2]', 'Superstructure side [m^2]'),
    hull_area_m2: positive(50000, 'Hull side area [m^2]', 'Side [m^2]'),
    side_area_m2: positive(100000, 'Side area above water [m^2]', 'Above water [m^2]'),
    lwl_m: positive(500, '[m]'),
    beam_m: positive(100, '[m]'),
    draft_m: positive(40, '[m]'),
    midship_coef: { type: 'number', exclusiveMinimum: 0, maximum: 1, title: '[-]', description: 'Midship coefficient [-]' },
    volume_m3: positive(1000000, 'Displaced volume [m^3]', 'Displaced [m^3]'),
  },
};

function crossCheck(a) {
  if (a.draft_m > a.water_depth_m) return 'draft_m: must not exceed water_depth_m (T/d above 1 is outside Eq. 4-10)';
  return null;
}

function compute(a) {
  // Eq. 4-2 and Eq. 4-3 at beam wind.
  const t = rad(THETA);
  const shape = (Math.sin(t) - 0.05 * Math.sin(5 * t)) / 0.95;
  const cyw = Object.fromEntries(Object.entries(EMPIRICAL_C).map(([k, c]) => [k,
    (c * ((0.5 * (a.super_height_m + a.hull_height_m) / HR) ** (2 / 7) * a.super_area_m2 + (0.5 * a.hull_height_m / HR) ** (2 / 7) * a.hull_area_m2) / a.side_area_m2) * shape]));
  // Eq. 4-8, Table 4-5.
  const [tz, a1, a2] = WIND_YAW[a.wind_yaw_row];
  const cnW = THETA <= tz ? -a1 * Math.sin(rad((THETA * 180) / tz)) : a2 * Math.sin(rad(((THETA - tz) * 180) / (180 - tz)));
  // Eq. 4-10 (Seelig et al. 1992).
  const tOverD = a.draft_m / a.water_depth_m;
  const chi = (a.lwl_m ** 2 * (a.midship_coef * a.beam_m * a.draft_m)) / (a.beam_m * a.volume_m3);
  const c0 = 0.22 * Math.sqrt(chi);
  const cycK = K_EXPONENTS.map(k => c0 + (C1 - c0) * tOverD ** k);
  const cyc = cycK[0];
  // Eq. 4-25, Table 4-10.
  const [ea, eb] = ECCENTRICITY[a.current_hull];
  const ecc = ea + eb * THETA;
  const values = Object.values(cyw);
  const result = {
    wind_area_m2: a.side_area_m2,
    wind_cy: cyw[a.wind_ship_type],
    wind_cn: cnW,
    wind_cy_low: Math.min(...values),
    wind_cy_high: Math.max(...values),
    cur_area_m2: a.lwl_m * a.draft_m,
    cur_cy: cyc,
    cur_cn: cyc * ecc,
    cur_cy_low: Math.min(...cycK),
    cur_cy_high: Math.max(...cycK),
    t_over_d: tOverD,
    chi,
    eccentricity_ratio: ecc,
    length_m: a.lwl_m,
  };

  const warnings = [
    'The yaw moment sign follows UFC 4-159-03 Figure 3-3 (about the centre of gravity). Mapping it to tug_push_alongside '
      + '(bow away from the tugs positive, about midships) is the caller\'s and is not established here.',
    'ROM 3.1 coefficients and the spread between ROM 3.1 and UFC 4-159-03 are not established.',
  ];
  return {
    result,
    method: 'Beam wind at 90 deg: Cyw = C [(0.5 (hs + hh)/hr)^(2/7) As + (0.5 hh/hr)^(2/7) AH] / Ay with hr = 10 m (Eq. 4-2, '
      + 'C from Table 4-2) times fyw = (sin t - 0.05 sin 5t)/0.95 (Eq. 4-3); yaw Cxyw from Eq. 4-8 and Table 4-5. Beam current: '
      + 'Cyc = C0 + (C1 - C0)(T/d)^K with C0 = 0.22 sqrt(chi), chi = LwL^2 Am/(B V), Am = Cm B T, C1 = 3.2, K = 2 (Eq. 4-10); '
      + 'yaw Cyc ec/LwL with ec/LwL = a + b theta (Eq. 4-25, Table 4-10). Wind area Ay, current area LwL T and length LwL are '
      + 'the drag-form inputs of tug_push_alongside. Spread: C over 0.82 to 1.02, K over 2, 3 and 5.',
    references: [
      `${UFC}: Eq. 4-2, 4-3 and Table 4-2 (transverse wind); Eq. 4-8 and Table 4-5 (wind yaw); Eq. 4-10 (transverse `
        + 'current, Seelig et al. 1992); Eq. 4-25 and Table 4-10 (current yaw eccentricity)',
      'UFC 4-159-03 (12 March 2020) is a superseded edition, free from the Whole Building Design Guide; check the edition on the project basis',
    ],
    citations: [{
      code_id: 'UFC 4-159-03', publisher: 'US Department of Defense', revision: '12 March 2020',
      section: 'Eq. 4-2, 4-3, 4-8, 4-10, 4-25; Tables 4-2, 4-5, 4-10',
      note: 'Values and equation numbers only, as ported by digitalmodel tug.ufc_beam_coefficients (#7792).',
    }],
    assumptions: [
      'Beam wind and current at 90 deg to the centreline.',
      `Wind empirical C = ${EMPIRICAL_C[a.wind_ship_type]} (${a.wind_ship_type}, Table 4-2); spread over 0.82 to 1.02.`,
      'Current C1 = 3.2 and K = 2, as recommended for currents of 1.5 m/s or less in wide channels; spread over K = 2, 3 and 5.',
      'Table 4-1 densities (salt water 1026, air 1.221 kg/m3) are not applied here; tug_push_alongside keeps its own defaults.',
    ],
    validity_range: [
      'Currents above 1.5 m/s and restricted channels are outside Eq. 4-10 (UFC 4-159-03 4-5.1).',
      'The empirical C values rest on older ship profiles (Table 4-2 note).',
      'T/d from 0 to 1; the coefficients are for steady beam loads only.',
    ],
    warnings,
  };
}

// Figure 4-5 destroyer above water and Figure 4-11 FFG-7 below water in 15 m: UFC 4-159-03 worked examples.
const EXAMPLE = {
  wind_ship_type: 'typical', wind_yaw_row: 'others_midships_superstructure', current_hull: 'series_60',
  water_depth_m: 15, super_height_m: 23.9, hull_height_m: 6.43, super_area_m2: 1203, hull_area_m2: 1036.1, side_area_m2: 2239,
  lwl_m: 124.36, beam_m: 11.58, draft_m: 4.389, midship_coef: 0.78, volume_m3: 3555.7,
};

module.exports = {
  name: 'tug_beam_coefficients',
  listTitle: 'UFC beam loads',
  title: 'Ship beam wind and current coefficients (UFC 4-159-03)',
  description: 'Beam wind and current Cy and yaw Cn of a ship, UFC 4-159-03, as tug_push_alongside inputs.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.tug.ufc_beam_coefficients.beam_coefficients'],
  source: 'mcp-server/tools/tug-beam-coefficients.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: 'The UFC 4-159-03 (12 March 2020) worked examples, values only (the website test file mcp-tool-tug-beam-coefficients.test.js): '
        + 'Figure 4-5 destroyer Cyw = 0.940 C, Figure 4-11 FFG-7 chi = 14.89 and C0 = 0.8489, Table 4-6 FFG-7 current force 1303 kN at '
        + 'T/d = 0.72 within 0.5 %; the tool equals digitalmodel tug.ufc_beam_coefficients.beam_coefficients in parity (5 cases, 70 values). '
        + 'Hand checks worked again in this batch for the tool example: wind Cy 0.864604 / 0.92 = 0.93979, against 0.940 C; T/d = 4.389 / 15 = 0.2926, '
        + 'current Cy = 0.8489 + (3.2 - 0.8489) x 0.2926^2 = 1.05019 with the printed C0, against the tool\'s 1.050215 with its unrounded C0.',
    },
    known_limits: [
      'Steady beam wind and current at 90 deg only: other headings, gusts and wave drift are not included.',
      'Eq. 4-10 holds for currents of 1.5 m/s or less in wide channels (UFC 4-159-03 4-5.1); faster currents and restricted channels are outside it, and the error there is not established.',
      'The empirical wind C values rest on older ship profiles (Table 4-2 note); the spread 0.82 to 1.02 is returned, and the error for a modern profile is not known in either direction.',
      'The yaw moment sign follows UFC Figure 3-3 about the centre of gravity; mapping it to tug_push_alongside is not established.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'ship beam wind and current coefficients', intro: 'get beam wind and current coefficients of a ship' },
    page: {
      summary: 'Transverse wind and current force coefficients and yaw moment coefficients of a ship at beam incidence, '
        + 'with the spread over the empirical constants, shaped as the inputs of tug_push_alongside.',
      basis: 'UFC 4-159-03 (2020) Eq. 4-2, 4-8, 4-10 and 4-25, as ported by digitalmodel',
      example: 'A frigate 124.36 m on the waterline, 11.58 m beam and 4.389 m draft lies in 15 m of water. What are its beam '
        + 'wind and current coefficients for a tug push screen?',
    },
  },
};
