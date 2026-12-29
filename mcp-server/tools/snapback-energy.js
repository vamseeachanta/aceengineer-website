'use strict';

// Port of digitalmodel.tug.towline.snapback_recoil_energy. Gravity is the digitalmodel
// constant 9.80665 m/s2. The elongation at break is a required input here.
const { RefusedInput } = require('./common');
const { exceeds } = require('../limits');

const G = 9.80665;

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['line_load_t', 'line_length_m', 'line_mbl_t', 'elongation_at_break_percent'],
  properties: {
    line_load_t: { type: 'number', minimum: 0.001, maximum: 5000, description: '≤ MBL [tonnes-force]' },
    line_length_m: { type: 'number', minimum: 1, maximum: 5000, description: 'Unloaded [m]' },
    line_mbl_t: { type: 'number', minimum: 0.001, maximum: 5000, description: '[tonnes-force]' },
    elongation_at_break_percent: { type: 'number', minimum: 0.1, maximum: 100, description: '[percent of the unloaded length]' },
  },
};

function crossCheck(args) {
  if (exceeds(args.line_load_t, args.line_mbl_t)) return 'line_load_t must be at most line_mbl_t';
  return null;
}

const unitChecks = [
  {
    field: 'line_mbl_t', unit: 'tonnes-force', low: 1, high: 3500,
    basis: 'the largest offshore mooring chain breaks at about 3,500 t',
    hint: 'A breaking load in kN must be divided by 9.81. Check line_load_t in the same way.',
  },
  {
    field: 'elongation_at_break_percent', unit: 'percent', low: 1, high: 60,
    basis: 'steel wire breaks at about 2 to 4 %, HMPE at about 3.5 %, polyester at 12 to 20 % and nylon at 20 to 50 %',
    hint: 'An elongation given as a fraction must be multiplied by 100: 0.2 is 20 percent.',
  },
];

function compute(args) {
  const load = args.line_load_t * 1000 * G;
  const breakingLoad = args.line_mbl_t * 1000 * G;
  const stiffness = breakingLoad / (args.line_length_m * (args.elongation_at_break_percent / 100));
  const energy = 0.5 * load ** 2 / stiffness / 1000;
  if (!Number.isFinite(energy) || energy <= 0) {
    throw new RefusedInput('The stored energy falls outside the numeric range of this screen');
  }
  return {
    result: {
      stored_energy_kj: energy,
      line_stretch_m: load / stiffness,
      load_to_mbl_ratio: args.line_load_t / args.line_mbl_t,
    },
    method: 'U = F² / (2k), with k = MBL / (L ε) for unloaded length L and elongation at break ε. '
      + 'Loads in tonnes-force are converted with g = 9.80665 m/s2. The stretch is F / k.',
    references: ['Elastic energy of a linear spring, as implemented by digitalmodel snapback_recoil_energy'],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '141aa9fad546739326081a121d16454ac96e5be7',
      section: 'snapback_recoil_energy',
      note: 'Linear spring mechanics only. No mooring or towing standard is applied.',
    }],
    assumptions: [
      'The line stretches linearly up to its minimum breaking load. Synthetic lines are not linear, and a worn line is stiffer or weaker than its data sheet.',
      'All the stored energy counts. Losses inside the line, and energy in the vessel, tails and fittings, are not included.',
    ],
    validity_range: [
      'This is a measure for comparing lines and loads. It does not give the snap-back zone, the recoil speed, the path of the line or a '
        + 'safe standing position, and it has no limit that separates safe from unsafe.',
      'Line load up to the minimum breaking load. Tool limits are 0.001 to 5000 t for each load, 1 to 5000 m of line and 0.1 to 100 percent elongation.',
    ],
    warnings: ['A low value does not mean that a line is safe to stand near. Treat every loaded line as a snap-back hazard.'],
  };
}

module.exports = {
  name: 'snapback_energy',
  title: 'Snap-back energy of a loaded line',
  description: 'Linear spring energy (kJ) and stretch (m) at parting. No recoil speed, zone or safe distance. Quote warning verbatim.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.tug.towline.snapback_recoil_energy'],
  source: 'mcp-server/tools/snapback-energy.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden case worked by hand in its review basis and again in this batch: stretch 0.5 x 50 m x 0.20 = 5 m, '
        + 'energy 0.5 x 980.665 kN x 5 m = 2451.66 kJ (100 t on a 200 t MBL line, 50 m, 20 % elongation at break). Parity with '
        + 'digitalmodel tug.towline.snapback_recoil_energy (141aa9fa): 7 cases. No published snap-back energy example is pinned.',
    },
    known_limits: [
      'Linear stretch up to the minimum breaking load; synthetic lines stiffen with load, so the energy of a real line at a given load can be higher or lower than this.',
      'All the stored energy counts: losses inside the line and energy in the vessel, tails and fittings are not taken off, so the result is an upper value for the line alone.',
      'No snap-back zone, recoil speed, line path or safe distance, and no limit that separates safe from unsafe.',
      'Elongation at break is the user\'s data sheet value; wear and age are not modelled.',
    ],
  },
  example: { line_load_t: 100, line_length_m: 50, line_mbl_t: 200, elongation_at_break_percent: 20 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'line snap-back energy',
      intro: 'calculate the snap-back energy of a loaded line',
    },
    page: {
      summary:
        'Elastic energy in kJ stored in a loaded towline or mooring line when it parts, with the line '
        + 'stretch. For comparing lines and loads. It gives no snap-back zone, recoil speed or safe '
        + 'distance.',
      basis: 'Linear spring energy',
      example:
        'A towline parts at a load of 100 t. It is 50 m long, has a minimum breaking load of 200 t and '
        + 'stretches 20 percent at break. How much elastic energy does it release?',
    },
  },
};
