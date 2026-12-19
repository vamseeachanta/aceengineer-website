'use strict';

// Port of digitalmodel.marine_operations.towing.check_towing_gear, with forces in tonnes-force.
const { RefusedInput } = require('./common');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['continuous_bollard_pull_t', 'towing_area'],
  properties: {
    continuous_bollard_pull_t: { type: 'number', minimum: 0.1, maximum: 1000, description: 'Certified maximum continuous static bollard pull of the tug [tonnes-force], without an efficiency reduction' },
    towing_area: { type: 'string', enum: ['benign', 'other'], description: 'benign for a benign weather area, other for every other area. Ask the user; use other when the area has not been agreed as benign' },
    selected_mbl_t: { type: 'number', minimum: 0.1, maximum: 10000, description: 'Optional certified minimum breaking load of the towline to check [tonnes-force]' },
  },
};

function crossCheck() {
  return null;
}

function compute(args) {
  const bp = args.continuous_bollard_pull_t;
  const factor = args.towing_area === 'benign' ? 2 : Math.min(3, Math.max(2, (220 - bp) / 60));
  const required = factor * bp;
  const leg = required + Math.min(0.25 * required, 40);
  const selected = args.selected_mbl_t;
  const checked = selected !== undefined;
  const utilisation = checked ? required / selected : null;
  if (![required, leg, checked ? utilisation : 0].every(Number.isFinite)) {
    throw new RefusedInput('The required breaking load falls outside the numeric range of this screen');
  }
  const warnings = [];
  if (checked && selected < required) {
    warnings.push('The selected towline is weaker than the required minimum breaking load.');
  }
  return {
    result: {
      required_towline_mbl_t: required,
      bollard_pull_factor: factor,
      required_bridle_leg_ulc_t: leg,
      towline_utilisation: utilisation,
      towline_strong_enough: checked ? selected >= required : null,
    },
    method: 'Required towline minimum breaking load = factor × continuous bollard pull BP. In a benign area the factor is 2.0. '
      + 'In other areas it is 3.0 up to 40 t, (220 − BP)/60 from 40 t to 100 t and 2.0 above 100 t. '
      + 'Each bridle leg needs the required towline load plus the smaller of 25 percent and 40 t. '
      + 'Utilisation is the required load divided by the selected line breaking load.',
    references: ['DNV-ST-N001 (December 2023), 11.13.3, Table 11-18 (towline) and 11.13.3.5 (bridle leg)'],
    citations: [{
      code_id: 'dnv-st-n001', publisher: 'DNV', revision: '2023', section: '11.13.3, Table 11-18, and 11.13.3.5',
      note: 'Clauses as implemented and cited in digitalmodel marine_operations.towing. Classification rules for the tug itself can require a higher factor.',
    }],
    assumptions: [
      'One tug with a normal symmetric two-leg bridle. Forces are in tonnes-force (9806.65 N).',
      'The full continuous bollard pull is used, with no relief for an oversized tug.',
    ],
    validity_range: [
      'Towing outside ice. Towage in ice has separate, higher requirements.',
      'A short deployable towline can require a higher breaking load under 11.13.4.7. This tool does not check towline length.',
      'This is a minimum strength rule, not a dynamic towline analysis. Shackles, pennants, towing connections and certificates are not checked.',
      'Tool limits are a bollard pull of 0.1 to 1000 t and a selected breaking load of 0.1 to 10000 t.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'towline_load',
  title: 'Required towline breaking load (DNV-ST-N001)',
  description:
    'Find the minimum breaking load a towline needs for a tug of given continuous bollard pull, by DNV-ST-N001 (December 2023) 11.13.3, Table 11-18, '
    + 'with the bridle leg capacity and the utilisation of a chosen line. One tug, outside ice. Towline length, dynamic load and the '
    + 'classification rules of the tug are not checked. '
    + 'Supply bollard pull in tonnes-force and whether the towing area is benign. The breaking load of a chosen line '
    + 'in tonnes-force is optional. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.marine_operations.towing.check_towing_gear'],
  source: 'mcp-server/tools/towline-load.js',
  links: {},
  // Issue #374: no record shows the cited clause checked against an edition.
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  example: { continuous_bollard_pull_t: 60, towing_area: 'other', selected_mbl_t: 200 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'required towline breaking load to DNV-ST-N001',
    },
    label: {
      text: 'towline strength',
      intro: 'find the towline strength a tug needs',
    },
    page: {
      summary:
        'Minimum towline breaking load in tonnes-force from the tug bollard pull, with the bridle leg '
        + 'capacity and the utilisation of a chosen line. Towage in ice, towline length and tug class '
        + 'rules are not covered.',
      basis: 'DNV-ST-N001, Table 11-18',
      example:
        'What minimum breaking load does the towline need for a tug with a continuous bollard pull of '
        + '60 tonnes, towing outside a benign area, and is a 200 tonne line strong enough?',
    },
  },
};
