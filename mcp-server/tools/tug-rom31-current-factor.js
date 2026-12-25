'use strict';

// ROM 3.1-99 Table 4.2 current pressure factor C_CT for a water depth and draft, read from the digitised p. 134 graph:
// the c_ct input of tug_rom31_beam_coefficients. Port of digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor
// (#7968, part of digitalmodel#7718), with the same order of arithmetic. Values and table numbers of ROM 3.1-99 only.

const ROM = 'Puertos del Estado ROM 3.1-99 (Spanish edition)';
// rom31_beam_coefficients.CURRENT_TRANSVERSE_FACTOR_CURVE: (depth/draft, C_CT, reading uncertainty in C_CT), read from
// the stroke centre of the p. 134 curve. Between 5.8 and 7.0 the curve lies on the C_CT = 1 grid line and only its upper
// edge is visible, so the read is high there.
const CURVE = [
  [1.2, 5.46, 0.10], [1.3, 4.88, 0.10], [1.4, 4.47, 0.10], [1.5, 4.08, 0.10],
  [1.6, 3.78, 0.10], [1.7, 3.46, 0.10], [1.8, 3.18, 0.10], [1.9, 2.87, 0.10],
  [2.0, 2.61, 0.10], [2.2, 2.26, 0.05], [2.5, 1.93, 0.03], [3.0, 1.67, 0.03],
  [3.5, 1.50, 0.03], [4.0, 1.36, 0.03], [4.5, 1.25, 0.03], [5.0, 1.17, 0.03],
  [5.5, 1.10, 0.03], [6.0, 1.07, 0.07], [7.0, 1.06, 0.06],
];
// Table 4.2 text: C_CT 1.00 in deep water.
const DEEP_WATER_CCT = 1.0;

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
  return a.water_depth_m / a.draft_m < 1.0 ? 'water_depth_m: must not be less than draft_m' : null;
}

function compute(a) {
  const ratio = a.water_depth_m / a.draft_m;
  const warnings = [];
  let value;
  let uncertainty;
  let status;
  if (ratio > CURVE[CURVE.length - 1][0]) {
    value = DEEP_WATER_CCT;
    uncertainty = null;
    status = 'text';
    warnings.push('depth/draft beyond 7.0, the end of the graph: the Table 4.2 text value 1.00 for deep water is used');
  } else if (ratio < CURVE[0][0]) {
    value = null;
    uncertainty = null;
    status = 'not established';
    warnings.push('depth/draft below 1.2: the Table 4.2 text gives 6.00 at 1.00 but the graph reads above 6.4 at 1.07; '
      + 'C_CT is a caller input here');
  } else {
    for (let i = 0; i + 1 < CURVE.length; i += 1) {
      const [x0, y0, u0] = CURVE[i];
      const [x1, y1, u1] = CURVE[i + 1];
      if (x0 <= ratio && ratio <= x1) {
        const t = (ratio - x0) / (x1 - x0);
        value = y0 + t * (y1 - y0);
        uncertainty = Math.max(u0, u1);
        status = 'digitised';
        break;
      }
    }
    warnings.push('C_CT is read from the p. 134 graph, not tabulated in ROM 3.1-99; c_ct_uncertainty is the reading '
      + 'uncertainty.');
    if (ratio >= 5.8) {
      warnings.push('From depth/draft 5.8 to 7.0 the curve lies on the C_CT = 1 grid line and the read is high: the value '
        + 'lies between 1.00 and the one returned.');
    }
  }

  return {
    result: { depth_draft_ratio: ratio, c_ct: value, c_ct_uncertainty: uncertainty, status },
    method: 'Water depth over draft, then linear interpolation in the Table 4.2 C_CT graph (p. 134) digitised at 19 points '
      + 'from depth/draft 1.2 to 7.0, each with its reading uncertainty; the larger of the two bounding uncertainties is '
      + 'returned. Beyond 7.0 the Table 4.2 text value 1.00 for deep water is used. Below 1.2 no value is returned: the text '
      + 'value 6.00 at 1.00 and the graph disagree there.',
    references: [
      `${ROM}: Table 4.2, C_CT graph (p. 134); text values 1.00 in deep water and 6.00 at depth/draft 1.00`,
      'ROM 3.1-99 is free from Puertos del Estado (puertos.es); values and table numbers only',
    ],
    citations: [{
      code_id: 'ROM 3.1-99', publisher: 'Puertos del Estado', revision: '1999 (Spanish edition)',
      section: 'Table 4.2 (graph, p. 134)',
      note: 'Values read from the published graph, as digitised by digitalmodel tug.rom31_beam_coefficients (#7968).',
    }],
    assumptions: [
      'Current at 90 deg to the centreline (beam current), as in tug_rom31_beam_coefficients.',
      'Water depth and draft at the berth in the same units; only their ratio enters.',
    ],
    validity_range: [
      'Depth/draft from 1.0; values from 1.2 to 7.0 from the graph and 1.00 beyond 7.0.',
    ],
    warnings,
  };
}

// FFG-7 hull draft 4.389 m (UFC Figure 4-11), the digitalmodel tug test ship, in twice its draft of water.
const EXAMPLE = { water_depth_m: 8.778, draft_m: 4.389 };

module.exports = {
  name: 'tug_rom31_current_factor',
  title: 'Ship beam current factor for depth/draft (ROM 3.1-99)',
  description: 'ROM 3.1-99 Table 4.2 beam current factor C_CT for water depth over draft, the c_ct of tug_rom31_beam_coefficients.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor'],
  source: 'mcp-server/tools/tug-rom31-current-factor.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'ship beam current factor for shallow water by ROM 3.1', intro: 'get the ROM 3.1 beam current factor for a depth and draft' },
    page: {
      summary: 'The Table 4.2 current pressure factor C_CT of ROM 3.1-99 for a water depth and draft, read from the published '
        + 'graph with its reading uncertainty, as the c_ct input of tug_rom31_beam_coefficients.',
      basis: 'ROM 3.1-99 Table 4.2 graph (p. 134), as digitised by digitalmodel',
      example: 'A ship of 4.389 m draft lies alongside in 8.778 m of water. What is its ROM 3.1 beam current factor C_CT?',
    },
  },
};
