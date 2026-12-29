'use strict';

// Port of digitalmodel.marine_operations.towing.check_towing_gear, with forces in tonnes-force.
const { RefusedInput, followsEdition } = require('./common');
const { atLeast, below, exceeds } = require('../limits');

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['continuous_bollard_pull_t', 'towing_area'],
  properties: {
    continuous_bollard_pull_t: { type: 'number', minimum: 0.1, maximum: 1000, description: 'Certified, unreduced [tonnes-force]' },
    towing_area: { type: 'string', enum: ['benign', 'other'], description: 'Use other unless agreed benign' },
    selected_mbl_t: { type: 'number', minimum: 0.1, maximum: 10000, description: '[tonnes-force]' },
  },
};

function crossCheck() {
  return null;
}

const MAX_MBL_TO_PULL = 10;
const unitChecks = [
  {
    field: 'continuous_bollard_pull_t', unit: 'tonnes-force', low: 2, high: 500,
    basis: 'harbour launches pull a few tonnes and the strongest anchor handlers less than 500 t',
    hint: 'A pull in kN must be divided by 9.81.',
  },
  {
    field: 'selected_mbl_t', unit: 'tonnes-force', low: 4, high: 1000,
    basis: 'twice the pull of a 2 t launch is 4 t and twice the pull of a 500 t tug is 1,000 t',
    hint: 'A breaking load in kN must be divided by 9.81.',
  },
  {
    // The required factor is 2 to 3. A load in kN raises an ordinary 2 to 6 to 20 to 60.
    relation: ({ continuous_bollard_pull_t: pull, selected_mbl_t: mbl }) => (
      mbl !== undefined && exceeds(mbl / pull, MAX_MBL_TO_PULL)
        ? 'Check the unit of selected_mbl_t. It is read in tonnes-force, and it is more than 10 times the bollard pull. The ordinary range is 2 to 10 '
          + 'times, because the rule asks for 2 to 3 times. A breaking load in kN must be divided by 9.81.'
        : null),
  },
];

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
  if (checked && below(selected, required)) {
    warnings.push('The selected towline is weaker than the required minimum breaking load.');
  }
  return {
    result: {
      required_towline_mbl_t: required,
      bollard_pull_factor: factor,
      required_bridle_leg_ulc_t: leg,
      towline_utilisation: utilisation,
      towline_strong_enough: checked ? atLeast(selected, required) : null,
    },
    method: 'Required towline minimum breaking load = factor × continuous bollard pull BP. In a benign area the factor is 2.0. '
      + 'In other areas it is 3.0 up to 40 t, (220 − BP)/60 from 40 t to 100 t and 2.0 above 100 t. '
      + 'Each bridle leg needs the required towline load plus the smaller of 25 percent and 40 t. '
      + 'Utilisation is the required load divided by the selected line breaking load.',
    references: [
      'Noble Denton 0030/ND Rev 6.1 (June 2016), 13.2.1, Table 13-1 and 13.2.4: the edition checked, value by value, by digitalmodel '
        + '(citations/edition_evidence.yaml, noble-denton-0030nd-2016-towing-gear)',
      'DNV-ST-N001 (December 2023), 11.13.3, Table 11-18 (towline) and 11.13.3.5 (bridle leg): clause locators assumed, as cited by '
        + 'digitalmodel; not checked against that edition',
    ],
    citations: [{
      code_id: 'noble-denton-0030nd', publisher: 'Noble Denton', revision: '2016-06 (Rev 6.1)', section: '13.2.1, Table 13-1, and 13.2.4',
      note: 'Edition against which digitalmodel checked the eight towline and connection values.',
    }, {
      code_id: 'dnv-st-n001', publisher: 'DNV', revision: '2023-12', section: '11.13.3, Table 11-18, and 11.13.3.5 (assumed)',
      note: 'Successor of Noble Denton 0030/ND. Locators as cited in digitalmodel marine_operations.towing; not checked against this edition. '
        + 'Classification rules for the tug itself can require a higher factor.',
    }],
    assumptions: [
      'One tug with a normal symmetric two-leg bridle. Forces are in tonnes-force (9806.65 N).',
      'The full continuous bollard pull is used, with no relief for an oversized tug.',
    ],
    validity_range: [
      'Towing outside ice. Towage in ice has separate, higher requirements.',
      'A short deployable towline can require a higher breaking load under DNV-ST-N001 11.13.4.7 (locator assumed). This tool does not check towline length.',
      'This is a minimum strength rule, not a dynamic towline analysis. Shackles, pennants, towing connections and certificates are not checked.',
      'Tool limits are a bollard pull of 0.1 to 1000 t and a selected breaking load of 0.1 to 10000 t.',
    ],
    warnings,
  };
}

module.exports = {
  name: 'towline_load',
  title: 'Towline breaking load (Noble Denton)',
  description: 'Towline and bridle minimum (tf), Noble Denton 0030/ND; DNV-ST-N001 clauses assumed. One tug, no ice. '
    + 'No length, dynamic or class check.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [{ field: 'towline_strong_enough', pass: true }],
  portedFrom: ['digitalmodel.marine_operations.towing.check_towing_gear'],
  source: 'mcp-server/tools/towline-load.js',
  links: {},
  // Issue #374 record: digitalmodel src/digitalmodel/citations/edition_evidence.yaml, noble-denton-0030nd-2016-towing-gear.
  // It compares the eight towline and connection values one by one with Noble Denton 0030/ND Rev 6.1, 28 June 2016,
  // 13.2.1, Table 13-1 and 13.2.4; all are equal. DNV-ST-N001 replaced that guideline; its clause locators were not checked.
  editionBasis: followsEdition('Noble Denton 0030/ND', 'Rev 6.1, 2016-06', 'DNV-ST-N001'),
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks against Noble Denton 0030/ND Rev 6.1 (June 2016), 13.2.1, Table 13-1 and 13.2.4, whose eight values '
        + 'digitalmodel compared one by one (citations/edition_evidence.yaml): 60 t in other areas, (220 - 60) / 60 x 60 = 160 t and a '
        + 'bridle leg of 160 + min(40, 40) = 200 t; 30 t in a benign area, 2 x 30 = 60 t and a leg of 60 + min(15, 40) = 75 t. The '
        + 'golden cases were generated from digitalmodel marine_operations.towing (052064d7), so they are not an independent check. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Minimum-strength rule only: snatch loads in a seaway are not computed, and the dynamic towline tension can exceed this result.',
      'DNV-ST-N001 clause locators are assumed and not checked against the December 2023 edition.',
      'Towline length is not checked: a short deployable towline can require a higher breaking load than this result.',
      'Towage in ice and tug class rules are not covered; either can require a higher factor than this result.',
      'Shackles, pennants, towing connections and certificates are not checked.',
    ],
  },
  example: { continuous_bollard_pull_t: 60, towing_area: 'other', selected_mbl_t: 200 },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'towline strength',
      intro: 'find the towline strength a tug needs',
    },
    page: {
      summary:
        'Minimum towline breaking load in tonnes-force from the tug bollard pull, with the bridle leg '
        + 'capacity and the utilisation of a chosen line. Towage in ice, towline length and tug class '
        + 'rules are not covered.',
      basis: 'Noble Denton 0030/ND Rev 6.1, Table 13-1, as checked by digitalmodel; DNV-ST-N001 Table 11-18 assumed',
      example:
        'What minimum breaking load does the towline need for a tug with a continuous bollard pull of '
        + '60 tonnes, towing outside a benign area, and is a 200 tonne line strong enough?',
    },
  },
};
