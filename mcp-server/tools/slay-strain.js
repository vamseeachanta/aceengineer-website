'use strict';

// Port of digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check.
const { RefusedInput } = require('./common');
const { atMost, below } = require('../limits');
const { PIPE_DIAMETER_M } = require('../unit-check');

// digitalmodel EPSILON_B_ALLOW_INSTALLATION: an assumed 0.5 % limit, not a value read from API RP 1111.
const ALLOWABLE_STRAIN = 0.005;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['outside_diameter_m', 'sagbend_radius_m', 'overbend_radius_m'],
  properties: {
    outside_diameter_m: { type: 'number', minimum: 0.01, maximum: 5, description: 'Steel pipe outside diameter D [m]' },
    sagbend_radius_m: {
      type: 'number', minimum: 0.1, maximum: 100000,
      description: 'Minimum radius of curvature in the sagbend R_sag [m], at least 10 D',
    },
    overbend_radius_m: {
      type: 'number', minimum: 0.1, maximum: 100000,
      description: 'Radius of curvature over the stinger in the overbend R_over [m], at least 10 D',
    },
  },
};

function crossCheck(args) {
  const tenD = 10 * args.outside_diameter_m;
  if (below(args.sagbend_radius_m, tenD) || below(args.overbend_radius_m, tenD)) {
    return 'each radius must be at least 10 times outside_diameter_m (bending strain at most 5 %)';
  }
  return null;
}

const RADIUS_RANGE = {
  unit: 'm', low: 10, high: 5000,
  basis: 'stinger radii are tens to a few hundred metres, and beyond 5,000 m even a 1.5 m pipe strains only 0.015 %',
  hint: 'A radius in mm must be divided by 1000.',
};
const unitChecks = [
  PIPE_DIAMETER_M,
  { field: 'sagbend_radius_m', ...RADIUS_RANGE },
  { field: 'overbend_radius_m', ...RADIUS_RANGE },
];

function compute(args) {
  const d = args.outside_diameter_m;
  const sag = d / (2 * args.sagbend_radius_m);
  const over = d / (2 * args.overbend_radius_m);
  const utilSag = sag / ALLOWABLE_STRAIN;
  const utilOver = over / ALLOWABLE_STRAIN;
  const pass = atMost(utilSag, 1) && atMost(utilOver, 1);
  const result = {
    pass_fail: pass ? 'PASS' : 'FAIL',
    sagbend_strain: sag,
    overbend_strain: over,
    allowable_strain: ALLOWABLE_STRAIN,
    sagbend_utilisation: utilSag,
    overbend_utilisation: utilOver,
    governing_region: utilOver > utilSag ? 'overbend' : 'sagbend',
  };
  if (![sag, over, utilSag, utilOver].every(x => Number.isFinite(x) && x > 0)) {
    throw new RefusedInput('Bending strain falls outside the numeric range of this screen');
  }
  return {
    result,
    method: 'Bending strain ε = D / (2 R) in the sagbend and the overbend. Utilisation is ε divided by the '
      + 'allowable strain of 0.005. PASS when both utilisations are at most 1.',
    references: ['API RP 1111 section 6.2.1 installation bending strain, as implemented by digitalmodel slay_bending_check'],
    citations: [{
      code_id: 'api-rp-1111', publisher: 'API', revision: null, section: '6.2.1',
      note: 'Section numbering follows digitalmodel. No edition was checked. The 0.5 % limit is a digitalmodel assumption.',
    }],
    assumptions: [
      'The allowable bending strain is an assumed 0.5 % (0.005) for steel pipe during S-lay. It is not a project or code value. '
        + 'Replace it with the limit from the installation specification.',
      'Radii are the minimum radii of curvature of the pipe centreline in each region, from a lay analysis or stinger geometry.',
    ],
    validity_range: [
      'Bending strain from curvature alone. Excludes axial tension, pressure, residual curvature, strain concentration '
        + 'at field joints and local buckling checks.',
      'Tool limits are 0.01 to 5 m outside diameter and radii from 10 D to 100000 m.',
    ],
    warnings: ['The 0.5 % allowable strain is assumed. Confirm the limit for the pipe, coating and lay method.'],
  };
}

module.exports = {
  name: 'slay_strain',
  title: 'S-lay overbend and sagbend bending strain',
  description:
    'Screen S-lay installation bending strain in the overbend and sagbend from the pipe outside diameter and the '
    + 'radius of curvature in each region (ε = D / 2R). Compares both strains with an assumed 0.5 % allowable and '
    + 'returns the utilisations and PASS or FAIL. '
    + 'Supply the outside diameter and both radii in m. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.subsea.pipeline.api_rp_1111_installation.slay_bending_check'],
  source: 'mcp-server/tools/slay-strain.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { outside_diameter_m: 0.32385, sagbend_radius_m: 200, overbend_radius_m: 150 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'S-lay overbend and sagbend bending strain',
    },
    label: {
      text: 'S-lay strain',
      intro: 'check S-lay overbend and sagbend strain',
    },
    page: {
      summary:
        'Bending strain &epsilon; = D/(2R) in the S-lay overbend and sagbend from the outside diameter '
        + 'and the radius of curvature in each region. Both strains are compared with an assumed '
        + 'allowable of 0.5% and the result gives each utilisation and PASS or FAIL. Replace the assumed '
        + 'limit with the installation specification value.',
      basis: 'API RP 1111 section 6.2.1 as implemented by digitalmodel, with an assumed 0.5% limit',
      example:
        'During S-lay of a pipe with a 0.32385 m outside diameter, the sagbend radius is 200 m and the '
        + 'stinger radius is 150 m. What are the overbend and sagbend bending strains, and do they pass '
        + 'the 0.5% screening limit?',
    },
  },
};
