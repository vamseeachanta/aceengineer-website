'use strict';

// Port of digitalmodel.subsea.pipeline.thermal_expansion.free_thermal_expansion.
// Python multiplies the frexp mantissas and restores the exponent to avoid
// intermediate overflow. Within the tool limits the plain product L α ΔT, in the
// same order, rounds identically, because scaling by powers of two is exact.
const { RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'expansion_coefficient_per_c', 'temperature_change_c'],
  properties: {
    length_m: { type: 'number', minimum: 0, maximum: 100000, description: '[m]' },
    expansion_coefficient_per_c: {
      type: 'number', minimum: 0, maximum: 0.0001,
      description: '[1/°C]',
    },
    temperature_change_c: {
      type: 'number', minimum: -300, maximum: 500,
      description: 'Final minus initial [°C]',
    },
  },
};

const unitChecks = [
  {
    field: 'expansion_coefficient_per_c', unit: 'per °C', low: 0.000008, high: 0.00003,
    basis: 'titanium is 8.6e-6, carbon steel 1.17e-5, stainless steel 1.7e-5 and aluminium 2.4e-5 per °C',
    hint: 'A coefficient per °F must be multiplied by 1.8. For a low-expansion alloy such as Invar the result stands.',
  },
];

function compute(args) {
  const { length_m: L, expansion_coefficient_per_c: alpha, temperature_change_c: dT } = args;
  const growth = L === 0 || alpha === 0 || dT === 0 ? 0 : L * alpha * dT;
  if (!Number.isFinite(growth) || (growth === 0 && L !== 0 && alpha !== 0 && dT !== 0)) {
    throw new RefusedInput('Thermal growth falls outside the numeric range of this screen');
  }
  const strain = alpha * dT;
  return {
    result: {
      free_growth_m: growth,
      free_growth_mm: growth * 1000,
      thermal_strain: strain,
    },
    method: 'Free growth ΔL = L α ΔT, the uniform thermal strain α ΔT integrated over the unrestrained length L.',
    references: ['OpenStax University Physics Volume 2, section 1.3, Equation 1.2 (linear thermal expansion), '
      + 'as implemented by digitalmodel free_thermal_expansion'],
    citations: [{
      code_id: 'openstax-university-physics-2', publisher: 'OpenStax', revision: null, section: '1.3, Equation 1.2',
      note: 'https://openstax.org/books/university-physics-volume-2/pages/1-3-thermal-expansion',
    }],
    assumptions: [
      'The length is free to expand. No soil friction, anchor, pressure end cap or restraint force is included.',
      'The temperature change is uniform along the length and α is constant over the change.',
    ],
    validity_range: [
      'Small strain. Excludes restrained thermal stress, lateral or upheaval buckling and pipeline walking.',
      'Tool limits are 0 to 100000 m length, 0 to 1e-4 per °C and -300 to 500 °C change.',
    ],
    warnings: growth < 0 ? ['The temperature change is negative, so the length shortens.'] : [],
  };
}

module.exports = {
  name: 'thermal_growth',
  title: 'Free thermal growth (linear expansion)',
  description: 'Find free thermal growth (m, mm) of an unrestrained length by L α ΔT. No friction or buckling.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.subsea.pipeline.thermal_expansion.free_thermal_expansion'],
  source: 'mcp-server/tools/thermal-growth.js',
  links: {},
  example: { length_m: 1000, expansion_coefficient_per_c: 1.2e-5, temperature_change_c: 50 },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks of dL = L alpha dT (OpenStax University Physics Volume 2, section 1.3, Equation 1.2). '
        + 'The digitalmodel heating and cooling tests give 1000 x 1.2e-5 x 50 = 0.6 m and -0.6 m for the reverse change. '
        + 'For a synthetic 12 km flowline, the hand calculation gives 12,000 x 1.17e-5 x 85 = 11.934 m, strain 9.945e-4. '
        + 'No published pipeline worked example is pinned.',
    },
    known_limits: [
      'Free growth only: soil friction, anchors and end restraint hold a real pipeline back, so its end expansion is lower than this result.',
      'alpha is constant over the change: steel alpha rises with temperature, so an alpha taken at the lower temperature gives a growth lower than the true one.',
      'Uniform temperature along the length: a hot end cooling along a flowline grows less than this result taken at the inlet temperature.',
      'No restrained thermal stress, lateral or upheaval buckling or pipeline walking is checked.',
    ],
  },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'thermal growth',
      intro: 'calculate free thermal growth',
    },
    page: {
      summary:
        'Free thermal growth &Delta;L = L &alpha; &Delta;T of an unrestrained length in m and mm, with '
        + 'the thermal strain. Cooling shortens a positive length only when &alpha; is positive. '
        + 'Supply &alpha; for the material. Restraint, soil friction and buckling are excluded.',
      basis:
        '<a '
        + 'href="https://openstax.org/books/university-physics-volume-2/pages/1-3-thermal-expansion">OpenStax '
        + 'University Physics Volume 2, section 1.3</a> as implemented by digitalmodel',
      example:
        'How much does a 12 km unrestrained carbon steel flowline grow when it heats up by 85 &deg;C? '
        + 'Use a thermal expansion coefficient of 1.17e-5 per &deg;C.',
    },
  },
};
