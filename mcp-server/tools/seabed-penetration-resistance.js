'use strict';

// Initial-penetration resistance of a catenary pipe on clay, Randolph and Quiggin (2009) non-linear seabed model.
// Port of digitalmodel.geotechnical.seabed_nonlinear_soil.bearing_factor,
// ultimate_penetration_resistance_kn_per_m and initial_penetration_curve (digitalmodel #7322).
// Same equations, the same shallow-branch edge and the same secant limit at z = 0.
const { RefusedInput, EDITION_NOT_ESTABLISHED } = require('./common');

const DIGITALMODEL_REVISION = '71aa4269f815c83a7fe66f778c8526640ca701be';
const NOT_ESTABLISHED = 'not established';
const SHALLOW_Z_OVER_D = 0.1;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['pipe_penetration_m', 'contact_diameter_m', 'su_mudline_kpa', 'su_gradient_kpa_per_m', 'bearing_a', 'bearing_b', 'k_max'],
  properties: {
    pipe_penetration_m: { type: 'number', minimum: 0, maximum: 4, description: 'Pipe invert below the mudline, z [m]' },
    contact_diameter_m: { type: 'number', minimum: 0.05, maximum: 2, description: 'Contact diameter, D [m]' },
    su_mudline_kpa: { type: 'number', minimum: 0, maximum: 200, description: 'Undrained shear strength at the mudline, su0 [kPa]' },
    su_gradient_kpa_per_m: { type: 'number', minimum: 0, maximum: 50, description: 'Strength gradient, rho [kPa/m]' },
    bearing_a: { type: 'number', exclusiveMinimum: 0, maximum: 20, description: 'Bearing factor coefficient a, Nc = a (z/D)^b for z/D >= 0.1 and a 0.1^b (10 z/D)^0.5 below; caller value, no default [-]' },
    bearing_b: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Bearing factor exponent b of Nc (see bearing_a); caller value, no default [-]' },
    k_max: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Normalised maximum stiffness, Kmax; caller value, no default [-]' },
  },
};

function crossCheck(args) {
  if (args.su_mudline_kpa === 0 && args.su_gradient_kpa_per_m === 0) {
    return 'the shear strength profile is zero: su_mudline_kpa and su_gradient_kpa_per_m cannot both be 0';
  }
  return null;
}

// seabed_nonlinear_soil.bearing_factor: z/D within 1e-9 (relative) of 0.1 counts as on the edge.
function isClose(x, y, relTol) {
  return Math.abs(x - y) <= relTol * Math.max(Math.abs(x), Math.abs(y));
}

function bearingFactor(x, a, b) {
  if (x >= SHALLOW_Z_OVER_D || isClose(x, SHALLOW_Z_OVER_D, 1e-9)) return a * x ** b;
  return a * SHALLOW_Z_OVER_D ** b * (10.0 * x) ** 0.5;
}

function compute(args) {
  const problem = crossCheck(args);
  if (problem) throw new RefusedInput(problem);
  const z = args.pipe_penetration_m;
  const d = args.contact_diameter_m;
  const nc = bearingFactor(z / d, args.bearing_a, args.bearing_b);
  const pu = nc * (args.su_mudline_kpa + args.su_gradient_kpa_per_m * z) * d;
  const zeta = (z * args.k_max) / d;
  const p = (zeta / (1.0 + zeta)) * pu;
  const result = {
    bearing_factor: nc,
    ultimate_resistance_kn_per_m: pu,
    resistance_kn_per_m: p,
    secant_stiffness_kpa: z > 0 ? p / z : 0,
  };
  if (!Object.values(result).every(Number.isFinite)) throw new RefusedInput('The resistance falls outside the numeric range of this screen');

  return {
    result,
    method: 'su(z) = su0 + rho z; Nc = a (z/D)^b for z/D >= 0.1 and Nc(0.1) (10 z/D)^0.5 below; Pu(z) = Nc su(z) D; '
      + 'zeta = z Kmax / D; initial penetration P(z) = zeta / (1 + zeta) Pu(z). The secant stiffness is P/z, 0 at z = 0 (its limit).',
    references: [
      'Randolph, M. and Quiggin, P. (2009), Non-linear hysteretic seabed model for catenary pipeline contact, OMAE2009-79259, '
        + 'Eqs (1), (3) and (4), p. 4 (public copy at www.orcina.com/wp-content/uploads/OMAE2009-79259.pdf)',
    ],
    citations: [{
      code_id: 'omae2009-79259', publisher: 'ASME (OMAE 2009 conference paper)', revision: null, section: 'Eqs (1), (3), (4), p. 4',
      note: 'A conference paper, not a standard; a, b and Kmax are caller inputs because the paper gives typical values, not defaults.',
    }, {
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'geotechnical.seabed_nonlinear_soil.initial_penetration_curve',
      note: 'Parity with digitalmodel is a second implementation of the same equations, not an independent validation.',
    }],
    assumptions: [
      'Undrained clay with strength rising linearly from the mudline; the contact diameter D is the caller\'s.',
      'Initial (virgin) penetration only: uplift, suction decay, repenetration and the soil extra buoyancy are excluded.',
    ],
    validity_range: [
      'The paper gives typical, not default, values: (a, b) from (5, 0.2) to (6.5, 0.3) and Kmax 150 to 250 for soft clay (pp. 4-5).',
      `The clause locator of a design code for these values is ${NOT_ESTABLISHED}.`,
      'The result is a screen and approves no design. No pass or fail is given.',
    ],
    warnings: [],
  };
}

const unitChecks = [
  {
    field: 'contact_diameter_m', unit: 'm', low: 0.1, high: 1.6,
    basis: 'pipeline and riser outside diameters of about 4 to 60 inches (0.1 to 1.5 m) with coating',
    hint: 'A diameter in millimetres must be divided by 1000 and in inches multiplied by 0.0254.',
  },
];

// Invented inputs: soft clay with the rounded paper values a 6, b 0.25 and Kmax 200 (digitalmodel test_seabed_nonlinear_soil_7322.py).
const EXAMPLE = {
  pipe_penetration_m: 0.05,
  contact_diameter_m: 0.5,
  su_mudline_kpa: 1,
  su_gradient_kpa_per_m: 1.5,
  bearing_a: 6,
  bearing_b: 0.25,
  k_max: 200,
};

module.exports = {
  name: 'seabed_penetration_resistance',
  title: 'Catenary pipe penetration resistance on clay (non-linear seabed)',
  description: 'Initial-penetration resistance (kN/m) and secant stiffness of a pipe on clay, Randolph and Quiggin (2009) model. Screen, no verdict.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: [
    'digitalmodel.geotechnical.seabed_nonlinear_soil.bearing_factor',
    'digitalmodel.geotechnical.seabed_nonlinear_soil.ultimate_penetration_resistance_kn_per_m',
    'digitalmodel.geotechnical.seabed_nonlinear_soil.initial_penetration_curve',
  ],
  source: 'mcp-server/tools/seabed-penetration-resistance.js',
  links: {},
  // Randolph and Quiggin (2009) is a conference paper; no design-code edition or clause is established.
  editionBasis: EDITION_NOT_ESTABLISHED,
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The tool example by hand (Randolph and Quiggin 2009, Eqs 1, 3 and 4): D 0.5 m, su 1 + 1.5 z kPa, a 6, b 0.25, '
        + 'Kmax 200 at z 0.05 m gives Nc = 6 x 0.1^0.25 = 3.374, Pu = 1.8136 kN/m, zeta 20 and P = 20/21 Pu = 1.7272 kN/m; the '
        + 'normalised secant stiffness Kmax/(1 + zeta) gives the paper\'s 167, 100 and 40 at z/D 0.001, 0.005 and 0.02 (p. 5). '
        + 'Parity with digitalmodel seabed_nonlinear_soil covers the other cases. No published load-penetration test is pinned.',
    },
    known_limits: [
      'Initial (virgin) penetration only: uplift, suction decay and repenetration of the hysteretic model are not covered.',
      'a, b and Kmax are caller inputs; the paper gives typical soft-clay ranges, not design values.',
    ],
  },
  catalog: {
    label: { text: 'seabed penetration resistance', intro: 'estimate the clay resistance under a catenary pipe' },
    page: {
      summary: 'Ultimate and initial-penetration resistance per metre of a pipe pressed into clay whose strength rises with depth, '
        + 'with the secant stiffness, from the Randolph and Quiggin (2009) non-linear seabed model. Screen, no pass or fail.',
      basis: 'Randolph and Quiggin (2009), OMAE2009-79259, Eqs (1), (3) and (4), as implemented by digitalmodel',
      example: 'A pipe with a 0.5 m contact diameter is pressed 0.05 m into soft clay with 1 kPa at the mudline rising 1.5 kPa/m. With a = 6, b = 0.25 '
        + 'and Kmax = 200, what are the penetration resistance and the secant stiffness?',
    },
  },
};
