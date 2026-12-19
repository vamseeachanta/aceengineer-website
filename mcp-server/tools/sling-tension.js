'use strict';

// Port of digitalmodel.specialized.rigging.statics.calculate_two_leg_sling_forces.
const { RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['load_kn', 'angle_from_vertical_deg'],
  properties: {
    load_kn: { type: 'number', exclusiveMinimum: 0, description: 'Total centered downward force in kilonewtons [kN], not N, kg or tonnes. A 137,000 N load is 137' },
    angle_from_vertical_deg: {
      type: 'number', minimum: 0, exclusiveMaximum: 90,
      description: 'Angle of each leg from vertical [degrees], half the included angle between legs',
    },
  },
};

const unitChecks = [
  {
    field: 'load_kn', unit: 'kN', low: 1, high: 10000,
    basis: '1 kN is the weight of 100 kg, and 10,000 kN is 1,020 t, above what a pair of slings ordinarily lifts',
    hint: 'A force in N must be divided by 1000. A mass in tonnes must be multiplied by 9.81.',
  },
];

function compute({ load_kn: load, angle_from_vertical_deg: degrees }) {
  // Check the geometric limit before taking the cosine. Math.cos(Math.PI / 2) is nonzero.
  if (degrees < 0 || degrees >= 90) {
    throw new RefusedInput('angle_from_vertical_deg must be at least 0 and less than 90');
  }
  // Match math.radians even close to 90 degrees, where rounding affects tension.
  const angle = degrees * (Math.PI / 180);
  const vertical = load / 2;
  const tension = vertical / Math.cos(angle);
  const horizontal = tension * Math.sin(angle);
  const result = {
    tension_per_leg_kn: tension,
    vertical_force_per_leg_kn: vertical,
    left_horizontal_force_kn: -horizontal,
    right_horizontal_force_kn: horizontal,
  };
  if (!Object.values(result).every(Number.isFinite) || tension <= 0) {
    throw new RefusedInput('Sling tension or reaction falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'For total load W and leg angle θ from vertical, each leg carries V = W/2 upward. '
      + 'Tension T = V / cos(θ). The horizontal forces on the load are -T sin(θ) on the left and +T sin(θ) on the right.',
    references: ['Static equilibrium of two identical sling legs (digitalmodel calculate_two_leg_sling_forces)'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '5b20ebaf1636a11b0093d25e7dba196b20ca1df6',
      section: 'calculate_two_leg_sling_forces',
      note: 'Static equilibrium only. No lifting standard or rating factor is applied.',
    }],
    assumptions: [
      'The load is centered and static. Two identical legs make equal angles from vertical.',
      'All forces are in kN. Positive directions are up and to the right.',
    ],
    validity_range: [
      'Supply a positive downward force in kN and a leg angle of at least 0 and less than 90 degrees from vertical.',
      'This calculation excludes asymmetric lifts, dynamic effects and sling capacity checks.',
    ],
    warnings: [],
  };
}

module.exports = {
  name: 'sling_tension',
  title: 'Two-leg sling tension (static equilibrium)',
  description:
    'Resolve a centered static load on two identical sling legs. Supply the total force in kN and the angle of each leg '
    + 'from vertical in degrees. Returns tension per leg and signed force components in kN. '
    + 'Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.specialized.rigging.statics.calculate_two_leg_sling_forces'],
  source: 'mcp-server/tools/sling-tension.js',
  links: {},
  example: { load_kn: 100, angle_from_vertical_deg: 30 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 13,
    instructions: {
      rank: 14,
      text: 'two-leg sling tension for a centered load',
    },
    label: {
      rank: 15,
      text: 'sling tension',
      intro: 'calculate two-leg sling tension',
    },
    page: {
      rank: 15,
      summary:
        'Tension, vertical force and signed horizontal force in each of two identical legs supporting '
        + 'a centered static load. Enter the total load in kN and each leg\'s angle from vertical, from 0 '
        + 'up to but excluding 90 degrees. The tool does not check sling capacity.',
      basis: 'Static equilibrium',
      example:
        'Two identical sling legs support a centered 100 kN load at rest. Each leg is 30 degrees from '
        + 'vertical. Find the tension in each leg and its vertical and horizontal components.',
    },
  },
};
