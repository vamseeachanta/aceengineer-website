'use strict';

// Port of digitalmodel.hydrostatics.fluid_column.seabed_pressure, with
// hydrostatic_pressure for the column rise and pa_to_psi for the psi value.
const { RefusedInput } = require('./common');

// digitalmodel common.units.PA_PER_PSI, used by fluid_column since digitalmodel #5344: the exact definition,
// 1 lb = 0.45359237 kg, g_n = 9.80665 m/s2 and 1 in = 0.0254 m, so 1 psi = 6894.757293168361 Pa.
// The earlier factor 6894.74482549401 was 1.8 ppm low (found by the PRO-88 unit check).
const PSI_TO_PA = 0.45359237 * 9.80665 / 0.0254 ** 2;
const PA_TO_PSI = 1.0 / PSI_TO_PA;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['density_kg_m3', 'height_m', 'gravity_m_s2', 'surface_pressure_pa'],
  properties: {
    density_kg_m3: {
      type: 'number', exclusiveMinimum: 0, maximum: 5000,
      description: '[kg/m3]',
    },
    height_m: {
      type: 'number', minimum: 0, maximum: 12000,
      description: 'Vertical [m]',
    },
    gravity_m_s2: {
      type: 'number', minimum: 9.7, maximum: 10,
      description: '[m/s2]',
    },
    surface_pressure_pa: {
      type: 'number', minimum: 0, maximum: 200000000,
      description: '0 for rise alone [Pa]',
    },
  },
};

const unitChecks = [
  {
    field: 'density_kg_m3', unit: 'kg/m3', low: 500, high: 2500,
    basis: 'liquids run from light condensate to weighted drilling mud',
    hint: 'Multiply liquid specific gravity relative to water by about 1000, or density in ppg by 119.8. '
      + 'Multiply gas specific gravity by air density at the same reference conditions, then adjust for operating conditions. '
      + 'For a gas column, use the height-averaged density or integrate the hydrostatic equation for a compressible gas.',
  },
  {
    field: 'surface_pressure_pa', unit: 'Pa', low: 10000, high: 200000000,
    basis: 'atmospheric pressure is 101,325 Pa',
    hint: 'A pressure in kPa must be multiplied by 1000, in bar by 100,000 and in MPa by 1,000,000.',
  },
];

function compute(args) {
  const { density_kg_m3: rho, height_m: h, gravity_m_s2: g, surface_pressure_pa: ps } = args;
  const rise = rho * g * h;
  const p = ps + rise;
  const result = {
    seabed_pressure_pa: p,
    seabed_pressure_mpa: p / 1e6,
    seabed_pressure_bar: p / 1e5,
    seabed_pressure_psi: p * PA_TO_PSI,
    column_pressure_rise_pa: rise,
  };
  if (!Object.values(result).every(Number.isFinite)) {
    throw new RefusedInput('Pressure falls outside the numeric range of this screen');
  }
  const warnings = [];
  if (ps === 0) warnings.push('Surface pressure is zero, so the result is the column pressure rise only, not absolute pressure.');
  return {
    result,
    method: 'p = p_surface + ρ g h. The column rise ρ g h is gauge pressure relative to the top of the column. '
      + 'The result is absolute only when the surface pressure is absolute. psi uses the exact 1 psi = 6894.757293168361 Pa.',
    references: ['Hydrostatic pressure of a static fluid column, p = p_surface + ρ g h, as implemented by digitalmodel seabed_pressure'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '4094414a8634288620185c959360fd20be7fbbcd',
      section: 'hydrostatics.fluid_column.seabed_pressure',
      note: 'Pascal\'s law for a static column of one uniform fluid. No pipeline-code acceptance is evaluated.',
    }],
    assumptions: [
      'One static fluid of uniform density over the whole height. For layered fluids, run each layer in turn and use the bottom pressure of one layer as the surface pressure of the next.',
      'Height is the vertical elevation difference between the top of the column and the point, not a measured length along a well or riser.',
    ],
    validity_range: [
      'Static column only. Excludes friction, flow, temperature and pressure effects on density, and dynamic pressure.',
      'Tool limits are 0 < ρ <= 5000 kg/m3, 0 to 12000 m height, 9.7 to 10 m/s2 for g and 0 to 200 MPa surface pressure.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'seabed_pressure',
  title: 'Seabed or bottom pressure of a fluid column',
  description: 'Pressure at the bottom of a static fluid column in Pa, MPa, bar and psi. SI inputs. Surface sets gauge or absolute datum.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.hydrostatics.fluid_column.seabed_pressure',
    'digitalmodel.hydrostatics.fluid_column.hydrostatic_pressure',
    'digitalmodel.hydrostatics.fluid_column.pa_to_psi',
  ],
  source: 'mcp-server/tools/seabed-pressure.js',
  links: {},
  example: { density_kg_m3: 1025, height_m: 1500, gravity_m_s2: 9.81, surface_pressure_pa: 101325 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks of p = p_surface + rho g h in the review basis of the golden case (cases from the digitalmodel '
        + 'fluid column tests): 120,000 + 1000 x 10 x 75 = 870,000 Pa; 1025 x 9.81 x 50 = 502,762.5 Pa. '
        + 'psi uses the exact 1 psi = 6894.757293168361 Pa (digitalmodel #5344). No published worked example is pinned.',
    },
    known_limits: [
      'The model uses one density over the whole height. An input below the depth-averaged density underestimates bottom '
        + 'pressure. An input above it overestimates bottom pressure.',
      'Static only: flow friction, surge and dynamic pressure are not included, so a circulating or flowing column differs from this result.',
      'Height is the vertical elevation difference; a measured length along a deviated well or riser gives a result that is too high.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'seabed pressure',
      intro: 'find the pressure at the bottom of a fluid column',
    },
    page: {
      summary:
        'Pressure at the bottom of a static column of one fluid, p = p<sub>surface</sub> + &rho; g h, '
        + 'in Pa, MPa, bar and psi, with the column pressure rise &rho; g h. Use SI inputs. The result '
        + 'is absolute only when the surface pressure is absolute; zero surface pressure gives the '
        + 'column rise only.',
      basis: 'Hydrostatic pressure (Pascal\'s law) as implemented by digitalmodel',
      example:
        'What is the absolute pressure at the seabed in 1500 m of seawater? Use a density of 1025 '
        + 'kg/m&sup3;, g = 9.81 m/s&sup2; and an atmospheric surface pressure of 101325 Pa. Give the '
        + 'answer in MPa, bar and psi.',
    },
  },
};
