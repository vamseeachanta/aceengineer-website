'use strict';

// Port of digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor (#8636).
// The curve and its interpolation live in ../rom31-current, shared with tug_rom31_beam_coefficients.
const { below } = require('../limits');
const { CCT_FIRST: FIRST, currentTransverseFactor } = require('../rom31-current');

const ROM = 'Puertos del Estado ROM 3.1-99 (Spanish edition)';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['water_depth_m', 'draft_m'],
  properties: {
    water_depth_m: { type: 'number', exclusiveMinimum: 0, maximum: 12000, description: 'Water depth at the berth [m]' },
    draft_m: { type: 'number', exclusiveMinimum: 0, maximum: 40, description: 'Ship draft [m]' },
  },
};

// current_transverse_factor rejects a depth below the draft.
function crossCheck(a) {
  return below(a.water_depth_m / a.draft_m, 1.0) ? 'water_depth_m: must not be less than draft_m' : null;
}

function compute(a) {
  const ratio = a.water_depth_m / a.draft_m;
  const warnings = [];
  let value = null;
  let uncertainty = null;
  if (below(ratio, FIRST)) {
    warnings.push('C_CT is not established below 1.2. The reported conflict between the Table 4.2 text and graph is unverified.');
  } else {
    const shared = currentTransverseFactor(a.water_depth_m, a.draft_m);
    ({ value, uncertainty } = shared);
    if (uncertainty === null) {
      warnings.push('Beyond depth/draft 7.0 the deep-water C_CT of 1.00 is assumed pending verification.');
    } else {
      const r = Math.min(ratio, 7.0);
      warnings.push('The Table 4.2 C_CT values and uncertainties are assumed pending verification.');
      if (r > 6) warnings.push('The endpoint C_CT of 1.06 at depth/draft 7.0 was not sampled.');
      if (r >= 5.8) warnings.push('From depth/draft 5.8 to 7.0 the visible edge may overstate C_CT. The uncertainty includes 1.00.');
    }
  }

  const status = value === null ? 'not established' : 'assumed';
  return {
    result: { depth_draft_ratio: ratio, c_ct: value, c_ct_uncertainty: uncertainty, status },
    method: 'Interpolate linearly between assumed Table 4.2 C_CT values from depth/draft 1.2 to 7.0. '
      + 'The endpoint at 7.0 was not sampled. Use each node’s uncertainty and the larger adjacent uncertainty between nodes. '
      + 'From 5.8 to 7.0 the interval includes 1.00. Beyond 7.0 assume 1.00. Below 1.2 return no value.',
    references: [
      `${ROM}: Table 4.2, C_CT graph (p. 134) and deep-water rule, assumed pending verification`,
      'ROM 3.1-99 is free from Puertos del Estado (puertos.es); values and table numbers only',
    ],
    citations: [{
      code_id: 'ROM 3.1-99', publisher: 'Puertos del Estado', revision: '1999 (Spanish edition)',
      section: 'Table 4.2 (graph, p. 134)',
      note: 'The curve and deep-water value are assumed pending verification (digitalmodel #8636).',
    }],
    assumptions: [
      'Current at 90 deg to the centreline (beam current), as in tug_rom31_beam_coefficients.',
      'Water depth and draft at the berth in the same units; only their ratio enters.',
    ],
    validity_range: [
      'Depth/draft from 1.0. C_CT is assumed from 1.2 onward.',
    ],
    warnings,
  };
}

// FFG-7 hull draft 4.389 m (UFC Figure 4-11), the digitalmodel tug test ship, in twice its draft of water.
const EXAMPLE = { water_depth_m: 8.778, draft_m: 4.389 };

module.exports = {
  name: 'tug_rom31_current_factor',
  listTitle: 'ROM beam current factor',
  title: 'Ship beam current factor for depth/draft (ROM 3.1-99)',
  description: 'Assumed ROM 3.1-99 Table 4.2 beam current factor C_CT for depth/draft, the c_ct of tug_rom31_beam_coefficients.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor'],
  source: 'mcp-server/tools/tug-rom31-current-factor.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Linear interpolation of the assumed digitalmodel #8636 values at depth/draft 2.0 and 2.2 '
        + 'gives C_CT = (2.61 + 2.26) / 2 = 2.435 at 2.1.',
    },
    known_limits: [
      'The Table 4.2 curve and deep-water value are assumed pending verification. The 7.0 endpoint was not sampled.',
      'C_CT may be high from 5.8 to 7.0 and is not established below 1.2.',
    ],
  },
  catalog: {
    label: { text: 'ship beam current factor for shallow water by ROM 3.1', intro: 'get the ROM 3.1 beam current factor for a depth and draft' },
    page: {
      summary: 'The assumed beam current pressure factor C_CT for a water depth and draft, used by tug_rom31_beam_coefficients.',
      basis: 'ROM 3.1-99 Table 4.2 (p. 134), curve and deep-water value assumed pending verification',
      example: 'A ship of 4.389 m draft lies alongside in 8.778 m of water. What is its ROM 3.1 beam current factor C_CT?',
    },
  },
};
