'use strict';

// Port of digitalmodel.specialized.rigging.statics.calculate_two_leg_sling_forces.
const { RefusedInput, digitalmodelExample } = require('./common');
const { short, resultFor } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['load_kn', 'angle_from_vertical_deg'],
  properties: {
    load_kn: { type: 'number', exclusiveMinimum: 0, description: 'Total downward force [kN] (N ÷ 1000)' },
    angle_from_vertical_deg: {
      type: 'number', minimum: 0, exclusiveMaximum: 90,
      description: 'Half included angle [degrees]',
    },
  },
};

const unitChecks = [
  {
    field: 'load_kn', unit: 'kN', low: 1, high: 10000,
    basis: '1 kN is the weight of about 102 kg, and 10,000 kN is the weight of about 1,020 t, above what a pair of slings ordinarily lifts',
    hint: 'A force in N must be divided by 1000. A mass in tonnes must be multiplied by 9.81.',
  },
  {
    // 45 degrees from vertical is also the limit of the first load class of multi-leg slings in EN 818-4 (0 to 45 and 45 to 60
    // degrees). Every leg in that class, if its angle is given from horizontal, reads 45 or more here. A flatter leg can be real.
    field: 'angle_from_vertical_deg', what: 'reference line', unit: 'degrees from vertical', low: 0, high: 45,
    basis: 'sling legs ordinarily stand at 45 degrees or more from horizontal',
    hint: args => {
      const other = 90 - args.angle_from_vertical_deg;
      const tension = angle => resultFor(compute, { ...args, angle_from_vertical_deg: angle }, r => `${short(r.tension_per_leg_kn)} kN per leg`);
      return `Is it the angle from horizontal? Then enter ${short(other)}: the tension is ${tension(other)} instead of ${tension(args.angle_from_vertical_deg)}. `
        + 'If it is from vertical, the result stands.';
    },
    rule: 'An angle from horizontal must be subtracted from 90.',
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
    }, digitalmodelExample('sling_tension')],
    assumptions: [
      `The angle used is ${short(degrees)} degrees from vertical, which is ${short(90 - degrees)} degrees from horizontal.`,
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
  description: 'Two equal legs, centered load. Confirm angle from vertical. Static kN per leg.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.specialized.rigging.statics.calculate_two_leg_sling_forces'],
  source: 'mcp-server/tools/sling-tension.js',
  links: {},
  example: { load_kn: 100, angle_from_vertical_deg: 30 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks of static equilibrium, T = W / (2 cos theta), on the golden cases, which follow the digitalmodel '
        + 'rigging statics tests: vertical legs 100 / 2 = 50 kN; 3-4-5 triangle with 80 kN, vertical 40 kN per leg, '
        + 'T = 40 / 0.8 = 50 kN, horizontal 30 kN; 30 degrees from vertical with 100 kN, T = 50 / cos 30 = 57.735 kN, horizontal 28.868 kN. '
        + 'No published rigging worked example is pinned.',
    },
    known_limits: [
      'Centred load and two equal legs: with an offset centre of gravity or unequal legs one leg carries more than this result.',
      'Static: lift-off, crane motion and snatch add dynamic load, so the leg tension in a lift is higher than this result.',
      'No sling, shackle or hook capacity, rating factor or angle derating of a lifting standard is applied.',
      'The angle is read from vertical: an angle from horizontal entered here gives a tension too low for legs flatter than 45 degrees.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 13,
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
