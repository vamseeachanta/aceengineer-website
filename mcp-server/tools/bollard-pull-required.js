'use strict';

// Port of digitalmodel.tug.bollard_pull.required_bollard_pull.
// Densities in t/m3 and gravity are the digitalmodel.tug.constants values.
const { RefusedInput } = require('./common');

const GRAVITY = 9.80665;
const SEAWATER = 1.025;
const AIR = 0.001222; // 1.222 kg/m3, DNV-OS-C301 Ch. 2 Sec. 1 B101 (digitalmodel #6558)

const coefficient = { type: 'number', minimum: 0, maximum: 5, description: '[dimensionless]' };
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
      description: 'Empty for no area',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['area_m2', 'shape_coefficient', 'height_coefficient'],
        properties: {
          area_m2: { type: 'number', minimum: 0, maximum: 50000, description: 'Frontal [m2]' },
          shape_coefficient: coefficient,
          height_coefficient: coefficient,
        },
      },
    },
    wind_speed_m_s: { type: 'number', minimum: 0, maximum: 100, description: '[m/s]' },
    current_speed_m_s: { type: 'number', minimum: 0, maximum: 10, description: '[m/s]' },
    bow_area_m2: { type: 'number', minimum: 0, maximum: 20000, description: 'Submerged [m2]' },
    drag_coefficient: coefficient,
    beam_m: { type: 'number', minimum: 0.1, maximum: 500, description: '[m]' },
    hs_m: { type: 'number', minimum: 0, maximum: 30, description: '[m]' },
    reflection_coefficient: {
      type: 'number', minimum: 0, maximum: 1,
      description: 'Table 7-1 square 1, condeep .97, cylinder .88, raked .67, spoon .55, ship .45 [dimensionless]',
    },
    tug_efficiency: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Fraction [dimensionless]' },
    gravity_m_s2: { type: 'number', minimum: 9.7, maximum: 9.9, description: 'Default 9.80665 [m/s2]' },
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
    basis: 'current can reach zero at slack water and few tidal streams exceed 4 m/s',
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
  // A tonne-force is 9.80665 kN whatever the local gravity; local gravity enters the drift in kN only.
  const wind = 0.5 * AIR * args.wind_speed_m_s ** 2 * effectiveArea / GRAVITY;
  const current = 0.5 * SEAWATER * args.current_speed_m_s ** 2 * args.bow_area_m2 * args.drag_coefficient / GRAVITY;
  const driftKn = SEAWATER * gravity * args.beam_m * (args.reflection_coefficient * args.hs_m) ** 2 / 8;
  const drift = driftKn / GRAVITY;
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
  if (args.wind_speed_m_s > 0 && !args.wind_parts.some(part => part.area_m2 > 0)) {
    warnings.push('The wind speed is above zero but no wind area is given, so the wind force is zero. Add the exposed parts to wind_parts.');
  }
  const zeroWind = args.wind_parts.flatMap((part, i) => ['shape_coefficient', 'height_coefficient']
    .filter(key => part.area_m2 > 0 && part[key] === 0)
    .map(key => `wind_parts[${i}].${key}`));
  if (zeroWind.length) {
    warnings.push(`Zero coefficients exclude exposed parts from the wind load (${zeroWind.join(', ')}). Confirm each omission before using the pull.`);
  }
  const zeroCurrent = ['bow_area_m2', 'drag_coefficient'].filter(key => args[key] === 0);
  if (args.current_speed_m_s > 0 && zeroCurrent.length) {
    warnings.push(`Current speed is positive but ${zeroCurrent.join(' and ')} = 0. Confirm that the current load can be omitted before using the pull.`);
  }
  return {
    result,
    method: 'Wind force is 0.5 ρa V² Σ(A Cs Ch), current force is 0.5 ρw U² A Cd and zero-speed wave drift is ρw g B (R Hs)²/8. '
      + 'The tow force is their sum. The required continuous bollard pull is the tow force divided by the tug efficiency. '
      + 'ρa = 1.222 kg/m3 and ρw = 1025 kg/m3. Forces are in tonnes-force (tf).',
    references: [
      'DNV-OS-C301 (April 2011), Ch. 2 Sec. 1 B101 (wind force), as cited by digitalmodel required_bollard_pull',
      'DNV-RP-H103 (2011), 3.2.4.1 (drag), 7.2.6.3 and 7.2.6.4 (tug efficiency, wave drift), as cited by digitalmodel required_bollard_pull',
    ],
    citations: [
      { code_id: 'dnv-os-c301', publisher: 'Det Norske Veritas', revision: '2011-04', section: 'Ch. 2 Sec. 1 B101', note: 'Wind force on each part.' },
      { code_id: 'dnv-rp-h103', publisher: 'Det Norske Veritas', revision: '2011-04', section: '3.2.4.1, 7.2.6.3, 7.2.6.4, Table 7-1', note: 'Quadratic drag, tug efficiency and zero-speed wave drift with typical reflection coefficients.' },
    ],
    assumptions: [
      'The tow is stationary. Wind, current and waves all act from ahead.',
      'The tow force excludes drag on the towline and on the tug.',
      'The tug efficiency is an input. It depends on tug characteristics and sea state.',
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
  description: 'DNV-RP-H103 (2011) continuous pull (tf), stationary in head wind, current and waves. No tow speed or line strength.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.tug.bollard_pull.required_bollard_pull'],
  source: 'mcp-server/tools/bollard-pull-required.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden case worked by hand in its review basis (the digitalmodel raked-barge bollard pull test) and again in this batch: '
        + 'wind 0.5 x 1.22 x 18^2 x (72 + 36 x 1.5 x 1.1) / 9806.65 = 2.648 tf, current 0.5 x 1025 x 1.3^2 x 60 x 0.8 / 9806.65 = 4.239 tf, '
        + 'wave drift 1025 x 9.81 x 24 x (0.67 x 2.4)^2 / 8 / 9806.65 = 7.954 tf, tow force 14.841 tf, required pull 14.841 / 0.8 = 18.551 tf. '
        + 'Parity with digitalmodel tug.bollard_pull.required_bollard_pull (f4ca43c8): 6 cases. No published towing example is pinned, and no edition of DNV-OS-C301 or DNV-RP-H103 was checked.',
    },
    known_limits: [
      'Static hold in position with wind, current and waves all from ahead; other headings and towing speed are not covered.',
      'Drag on the towline and on the tug is not included, so the required pull is lower than with them.',
      'Wave drift is the zero-speed formula with a user reflection coefficient; slowly varying and dynamic towline loads are not included.',
      'Tug efficiency is a supplied input that depends on tug characteristics, sea state and towing arrangement.',
      'No towline strength or safety factor is given.',
    ],
  },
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
      basis: 'DNV-RP-H103 (2011) and DNV-OS-C301 (April 2011) as implemented by digitalmodel',
      example:
        'What continuous bollard pull holds a 24 m wide barge with a raked bow (reflection coefficient '
        + '0.67) in 18 m/s head wind, 1.3 m/s current and Hs of 2.4 m? Wind areas are 72 m² (Cs 1.0, Ch '
        + '1.0) and 36 m² (Cs 1.5, Ch 1.1). The submerged frontal area is 60 m² with a drag coefficient '
        + 'of 0.8, and the tug efficiency is 0.8.',
    },
  },
};
