'use strict';

// Port of digitalmodel.tug.bollard_pull.required_bollard_pull.
// Densities in t/m3 and gravity are the digitalmodel.tug.constants values.
const { RefusedInput } = require('./common');

const GRAVITY = 9.80665;
const SEAWATER = 1.025;
const AIR = 0.00122;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['wind_parts', 'wind_speed_m_s', 'current_speed_m_s', 'bow_area_m2', 'drag_coefficient', 'beam_m', 'hs_m',
    'reflection_coefficient', 'tug_efficiency'],
  properties: {
    wind_parts: {
      type: 'array',
      minItems: 0,
      maxItems: 50,
      description: 'Parts of the tow exposed to head wind, at most 50. Use an empty list for no wind area',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['area_m2', 'shape_coefficient', 'height_coefficient'],
        properties: {
          area_m2: { type: 'number', minimum: 0, maximum: 50000, description: 'Projected frontal area above water [m2]' },
          shape_coefficient: { type: 'number', minimum: 0, maximum: 5, description: 'Wind shape coefficient Cs [dimensionless]' },
          height_coefficient: { type: 'number', minimum: 0, maximum: 5, description: 'Wind height coefficient Ch [dimensionless]' },
        },
      },
    },
    wind_speed_m_s: { type: 'number', minimum: 0, maximum: 100, description: 'Head wind speed [m/s]' },
    current_speed_m_s: { type: 'number', minimum: 0, maximum: 10, description: 'Head current speed relative to the stationary tow [m/s]' },
    bow_area_m2: { type: 'number', minimum: 0, maximum: 20000, description: 'Submerged frontal area [m2]' },
    drag_coefficient: { type: 'number', minimum: 0, maximum: 5, description: 'Current drag coefficient on the submerged frontal area [dimensionless]' },
    beam_m: { type: 'number', minimum: 0.1, maximum: 500, description: 'Breadth of the tow facing the waves [m]' },
    hs_m: { type: 'number', minimum: 0, maximum: 30, description: 'Significant wave height Hs [m]' },
    reflection_coefficient: {
      type: 'number', minimum: 0, maximum: 1,
      description: 'Wave reflection coefficient R [dimensionless]. Typical values in DNV-RP-H103 (2011) Table 7-1: square face 1.00, '
        + 'condeep base 0.97, vertical cylinder 0.88, barge with raked bow 0.67, barge with spoon bow 0.55, ship bow 0.45',
    },
    tug_efficiency: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Fraction of the rated continuous bollard pull available at the towline [dimensionless]' },
    gravity_m_s2: { type: 'number', minimum: 9.7, maximum: 9.9, description: 'Gravitational acceleration g [m/s2]. Default 9.80665' },
  },
};

const unitChecks = [
  {
    field: 'wind_speed_m_s', unit: 'm/s', low: 1, high: 70,
    basis: 'only the strongest hurricanes have sustained winds above 70 m/s',
    hint: 'A speed in km/h must be divided by 3.6 and in knots multiplied by 0.514.',
  },
  {
    field: 'current_speed_m_s', unit: 'm/s', low: 0.01, high: 4,
    basis: 'slack water still drifts at about 1 cm/s, the Gulf Stream reaches about 2.5 m/s and few tidal streams exceed 4 m/s',
    hint: 'A speed in cm/s must be divided by 100 and in knots multiplied by 0.514.',
  },
  {
    field: 'beam_m', unit: 'm', low: 3, high: 150,
    basis: 'tows run from small barges to the largest floating platforms',
    hint: 'A beam in feet must be multiplied by 0.3048.',
  },
  {
    field: 'hs_m', unit: 'm', low: 0.1, high: 15,
    basis: 'hindcast extreme sea states rarely exceed 15 m',
    hint: 'A height in feet must be multiplied by 0.3048 and in cm divided by 100.',
  },
];

function compute(args) {
  const gravity = args.gravity_m_s2 === undefined ? GRAVITY : args.gravity_m_s2;
  const effectiveArea = args.wind_parts.reduce(
    (sum, part) => sum + part.area_m2 * part.shape_coefficient * part.height_coefficient, 0);
  const wind = 0.5 * AIR * args.wind_speed_m_s ** 2 * effectiveArea / gravity;
  const current = 0.5 * SEAWATER * args.current_speed_m_s ** 2 * args.bow_area_m2 * args.drag_coefficient / gravity;
  const drift = SEAWATER * args.beam_m * (args.reflection_coefficient * args.hs_m) ** 2 / 8;
  const tow = wind + current + drift;
  const result = {
    wind_force_tf: wind,
    current_force_tf: current,
    wave_drift_force_tf: drift,
    tow_force_tf: tow,
    required_bollard_pull_tf: tow / args.tug_efficiency,
  };
  if (!Object.values(result).every(v => Number.isFinite(v) && v >= 0)) {
    throw new RefusedInput('Tow force or required bollard pull falls outside the numeric range of this screen');
  }
  const warnings = [];
  if (args.wind_speed_m_s > 0 && effectiveArea === 0) {
    warnings.push('The wind speed is above zero but no wind area is given, so the wind force is zero. Add the exposed parts to wind_parts.');
  }
  return {
    result,
    method: 'Wind force is 0.5 ρa V² Σ(A Cs Ch), current force is 0.5 ρw U² A Cd and zero-speed wave drift is ρw g B (R Hs)²/8. '
      + 'The tow force is their sum. The required continuous bollard pull is the tow force divided by the tug efficiency. '
      + 'ρa = 1.22 kg/m3 and ρw = 1025 kg/m3. Forces are in tonnes-force (tf).',
    references: [
      'DNV-OS-C301 (2012), Ch. 2 Sec. 1 B101 (wind force), as cited by digitalmodel required_bollard_pull',
      'DNV-RP-H103 (2011), 3.2.4.1 (drag), 7.2.6.3 and 7.2.6.4 (tug efficiency, wave drift), as cited by digitalmodel required_bollard_pull',
    ],
    citations: [
      { code_id: 'dnv-os-c301', publisher: 'Det Norske Veritas', revision: '2012', section: 'Ch. 2 Sec. 1 B101', note: 'Wind force on each part.' },
      { code_id: 'dnv-rp-h103', publisher: 'Det Norske Veritas', revision: '2011-04', section: '3.2.4.1, 7.2.6.3, 7.2.6.4, Table 7-1', note: 'Quadratic drag, tug efficiency and zero-speed wave drift with typical reflection coefficients.' },
    ],
    assumptions: [
      'The tow is stationary. Wind, current and waves all act from ahead.',
      'The tow force excludes drag on the towline and on the tug.',
      'The tug efficiency is an input. It falls with tug size, sea state and towline length.',
    ],
    validity_range: [
      'Static screen of the pull needed to hold position. It does not give towing speed, towline tension dynamics or towline strength.',
      'The tool does not select the sea state. Take the wind, current and Hs from the towing criteria for the voyage.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'bollard_pull_required',
  title: 'Bollard pull required to hold a tow (DNV-RP-H103)',
  description:
    'Screen the continuous bollard pull a tug needs to hold a stationary tow against head wind, current and wave drift, '
    + 'with the DNV-RP-H103 (2011) method. Wave reflection coefficient and tug efficiency are inputs. '
    + 'Returns wind, current and wave drift force, tow force and required bollard pull in tonnes-force (tf). '
    + 'It does not give towing speed or towline strength. '
    + 'Supply wind and current speed in m/s, areas in m2, beam and significant wave height in m, and the drag and '
    + 'wind coefficients. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.tug.bollard_pull.required_bollard_pull'],
  source: 'mcp-server/tools/bollard-pull-required.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: {
    wind_parts: [
      { area_m2: 72, shape_coefficient: 1, height_coefficient: 1 },
      { area_m2: 36, shape_coefficient: 1.5, height_coefficient: 1.1 },
    ],
    wind_speed_m_s: 18, current_speed_m_s: 1.3, bow_area_m2: 60, drag_coefficient: 0.8, beam_m: 24, hs_m: 2.4,
    reflection_coefficient: 0.67, tug_efficiency: 0.8,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'bollard pull required to hold a stationary tow',
    },
    label: {
      text: 'bollard pull',
      intro: 'find the bollard pull needed to hold a tow',
    },
    page: {
      summary:
        'Continuous bollard pull in tonnes-force (tf) needed to hold a stationary tow against head '
        + 'wind, current and wave drift. Enter the exposed wind areas, the submerged frontal area, the '
        + 'wave reflection coefficient and the tug efficiency. The tool does not give towing speed or '
        + 'towline strength.',
      basis: 'DNV-RP-H103 (2011) and DNV-OS-C301 (2012) as implemented by digitalmodel',
      example:
        'What continuous bollard pull holds a 24 m wide barge with a raked bow (reflection coefficient '
        + '0.67) in 18 m/s head wind, 1.3 m/s current and Hs of 2.4 m? Wind areas are 72 m² (Cs 1.0, Ch '
        + '1.0) and 36 m² (Cs 1.5, Ch 1.1). The submerged frontal area is 60 m² with a drag coefficient '
        + 'of 0.8, and the tug efficiency is 0.8.',
    },
  },
};
