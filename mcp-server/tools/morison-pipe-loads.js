'use strict';

// Port of digitalmodel.subsea.on_bottom_stability.simplified.hydrodynamic_loads.
const { RefusedInput, digitalmodelExample } = require('./common');
const { WATER_DENSITY } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['coated_diameter_m', 'water_velocity_m_s', 'water_acceleration_m_s2', 'water_density_kg_m3', 'cd', 'cm', 'cl'],
  properties: {
    coated_diameter_m: { type: 'number', minimum: 0.01, maximum: 6, description: '[m]' },
    water_velocity_m_s: {
      type: 'number', minimum: -20, maximum: 20,
      description: 'Signed normal wave + current [m/s]',
    },
    water_acceleration_m_s2: {
      type: 'number', minimum: -100, maximum: 100,
      description: 'Same axis and instant [m/s2]',
    },
    water_density_kg_m3: { type: 'number', exclusiveMinimum: 0, maximum: 2000, description: '[kg/m3]' },
    cd: { type: 'number', minimum: 0, maximum: 10, description: '[dimensionless]' },
    cm: { type: 'number', minimum: 0, maximum: 10, description: '[dimensionless]' },
    cl: { type: 'number', minimum: 0, maximum: 10, description: '[dimensionless]' },
  },
};

const unitChecks = [
  WATER_DENSITY,
  {
    field: 'coated_diameter_m', unit: 'm', low: 0.02, high: 3,
    basis: 'a 60-inch pipe is 1.524 m across before coating or marine growth',
    hint: 'A diameter in inches must be multiplied by 0.0254.',
  },
  {
    field: 'water_velocity_m_s', unit: 'm/s', low: 0.01, high: 10,
    basis: '10 m/s corresponds to about 51 kPa of dynamic pressure in seawater',
    hint: 'A velocity in cm/s must be divided by 100.',
  },
  {
    field: 'water_acceleration_m_s2', unit: 'm/s2', low: 0.001, high: 5,
    basis: 'linear theory gives 0.45 g, 4.4 m/s2, at the breaking steepness H/L = 1/7',
    hint: 'An acceleration in cm/s2 must be divided by 100.',
  },
];

function compute(args) {
  const {
    coated_diameter_m: d, water_velocity_m_s: u, water_acceleration_m_s2: a, water_density_kg_m3: rho, cd, cm, cl,
  } = args;
  const drag = 0.5 * rho * cd * d * Math.abs(u) * u;
  const inertia = rho * cm * (Math.PI / 4) * d ** 2 * a;
  const lift = 0.5 * rho * cl * d * u ** 2;
  const result = {
    drag_n_per_m: drag,
    inertia_n_per_m: inertia,
    total_horizontal_n_per_m: drag + inertia,
    lift_n_per_m: lift,
  };
  if (!Object.values(result).every(Number.isFinite)
      || (u !== 0 && cd > 0 && drag === 0) || (a !== 0 && cm > 0 && inertia === 0)
      || (u !== 0 && cl > 0 && lift === 0)) {
    throw new RefusedInput('Pipe load falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'The horizontal Morison force is the signed sum of drag 0.5 ρ Cd D |U| U and inertia ρ Cm (π/4) D² a. '
      + 'Upward lift is 0.5 ρ Cl D U². All forces are per metre of pipe in N/m.',
    references: ['Morison equation for drag and inertia, with separate quadratic lift (digitalmodel hydrodynamic_loads)'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '5b20ebaf1636a11b0093d25e7dba196b20ca1df6',
      section: 'hydrodynamic_loads',
      note: 'The caller supplies all three coefficients. No peak-load tables are used.',
    }, digitalmodelExample('morison_pipe_loads')],
    assumptions: [
      'The pipe is fixed. Use the outside diameter including any coating.',
      'Velocity and acceleration act normal to the pipe. Give both at the same instant with the same positive direction.',
    ],
    validity_range: [
      'Instantaneous forces only. The calculation excludes cycle peaks and stability checks.',
      'Tool limits are 0.01 to 6 m diameter, 0 < ρ <= 2000 kg/m3, |U| <= 20 m/s, |a| <= 100 m/s2 and 0 to 10 per coefficient.',
    ],
    warnings: ['The stability_weight tool requires extreme-cycle peaks. A single sample cannot establish them.'],
  };
}

module.exports = {
  name: 'morison_pipe_loads',
  title: 'Instantaneous pipe loads (Morison)',
  description: 'Instantaneous drag, inertia, total horizontal and lift (N/m) on fixed pipe by Morison. No cycle peaks.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.on_bottom_stability.simplified.hydrodynamic_loads'],
  source: 'mcp-server/tools/morison-pipe-loads.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (the coated pipe of the digitalmodel on-bottom stability test), worked again in this batch: '
        + 'drag 0.5 x 1025 x 0.7 x 0.4239 x 1 x |1| = 152.074 N/m, inertia 1025 x 3.29 x pi x 0.4239^2 / 4 x 0.5 = 237.961 N/m, '
        + 'total 390.036 N/m, lift 0.5 x 1025 x 0.9 x 0.4239 x 1^2 = 195.524 N/m, the tool values. The other golden values are digitalmodel '
        + 'subsea.on_bottom_stability.simplified.hydrodynamic_loads (review basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'Cd, Cm and Cl come from the user: none is chosen for roughness, Keulegan-Carpenter number, current ratio or seabed proximity, and the forces scale directly with them.',
      'Fixed pipe in uniform flow at one instant: no pipe motion (relative velocity), no wake or flow history, no embedment or trench shielding.',
      'One instant only: the peak force of a wave cycle, and on-bottom stability against it, are not found here.',
    ],
  },
  example: {
    coated_diameter_m: 0.4239, water_velocity_m_s: 1, water_acceleration_m_s2: 0.5, water_density_kg_m3: 1025,
    cd: 0.7, cm: 3.29, cl: 0.9,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 14,
    label: {
      rank: 12,
      text: 'Morison loads',
      intro: 'estimate instantaneous Morison loads',
    },
    page: {
      rank: 11,
      summary:
        'Instantaneous drag, inertia, their signed horizontal sum and lift in N/m on a fixed pipe. Use '
        + 'the diameter including any coating and supply velocity and acceleration at the same instant. '
        + 'A single sample cannot establish cycle peaks.',
      basis:
        'Morison equation for drag and inertia, with separate quadratic lift as implemented by '
        + 'digitalmodel',
      example:
        'A fixed pipe has a coated diameter of 0.4239 m. At one instant, the water velocity across the '
        + 'pipe is 1 m/s and acceleration is 0.5 m/s&sup2; in the same direction. Use water density 1025 '
        + 'kg/m&sup3;, Cd = 0.7, Cm = 3.29 and Cl = 0.9. What are the drag, inertia, total horizontal '
        + 'force and lift in N/m?',
    },
  },
};
