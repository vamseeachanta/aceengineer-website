'use strict';

// Port of digitalmodel.subsea.on_bottom_stability.simplified.hydrodynamic_loads.
const { RefusedInput } = require('./common');
const { WATER_DENSITY } = require('../unit-check');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['coated_diameter_m', 'water_velocity_m_s', 'water_acceleration_m_s2', 'water_density_kg_m3', 'cd', 'cm', 'cl'],
  properties: {
    coated_diameter_m: { type: 'number', minimum: 0.01, maximum: 6, description: 'Outside diameter D including any coating [m]' },
    water_velocity_m_s: {
      type: 'number', minimum: -20, maximum: 20,
      description: 'Signed combined wave and current velocity U normal to the pipe [m/s]',
    },
    water_acceleration_m_s2: {
      type: 'number', minimum: -100, maximum: 100,
      description: 'Signed water particle acceleration a along the same axis at the same instant [m/s2]',
    },
    water_density_kg_m3: { type: 'number', exclusiveMinimum: 0, maximum: 2000, description: 'Surrounding water density ρ [kg/m3]' },
    cd: { type: 'number', minimum: 0, maximum: 10, description: 'Drag coefficient Cd [dimensionless]' },
    cm: { type: 'number', minimum: 0, maximum: 10, description: 'Inertia coefficient Cm [dimensionless]' },
    cl: { type: 'number', minimum: 0, maximum: 10, description: 'Instantaneous lift coefficient Cl [dimensionless]' },
  },
};

const unitChecks = [
  WATER_DENSITY,
  {
    field: 'coated_diameter_m', unit: 'm', low: 0.02, high: 3,
    basis: 'the largest line pipe is 1.42 m and thick coating or marine growth can double it',
    hint: 'A diameter in inches must be multiplied by 0.0254.',
  },
  {
    field: 'water_velocity_m_s', unit: 'm/s', low: 0.01, high: 10,
    basis: 'a wave crest moves water no faster than the wave itself, and large breaking waves reach about 10 m/s',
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
    }],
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
  description:
    'Calculate instantaneous drag, inertia, total horizontal force and lift in N/m for a fixed pipe. '
    + 'The Morison equation gives the horizontal force. Supply all three coefficients and simultaneous signed velocity '
    + 'and acceleration. No cycle peaks are calculated. '
    + 'Supply diameter in m, velocity in m/s, acceleration in m/s2 and water density in kg/m3. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.on_bottom_stability.simplified.hydrodynamic_loads'],
  source: 'mcp-server/tools/morison-pipe-loads.js',
  links: {},
  example: {
    coated_diameter_m: 0.4239, water_velocity_m_s: 1, water_acceleration_m_s2: 0.5, water_density_kg_m3: 1025,
    cd: 0.7, cm: 3.29, cl: 0.9,
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    order: 14,
    instructions: {
      rank: 12,
      text: 'instantaneous Morison pipe loads',
    },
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
