'use strict';

// Issue #415: lists the values that a calculation takes from a code, so that a user who works to an edition we do not
// have can read them in their own copy. Reads no document and calculates nothing.

const { editionBasisFor } = require('./common');
const { neededFields, limitText, CANNOT_REPRESENT } = require('../code-values');

// Tools that take code_values, with the inputs that decide which values apply.
const CALCULATIONS = [require('./sn-fatigue-life'), require('./pipe-pressure-containment-dnv'), require('./anode-design')];
const BY_NAME = new Map(CALCULATIONS.map(tool => [tool.name, tool]));
const CASE_INPUTS = {
  sn_fatigue_life: ['detail_class', 'environment'],
  pipe_pressure_containment_dnv: ['safety_class'],
  cathodic_protection_anode_design: ['b401_edition'],
};

// Issue #509: the code that each calculation takes values from, by its identifier. The earlier numbers of each code (the
// DNV GL numbers of 2014 to 2020, and DNV-OS-F101 before them) lead to the same calculation. Other codes, such as NFPA 70
// or ASME B31.3, have no calculation here yet and are refused.
const CODE_IDS = {
  'DNV-RP-C203': 'sn_fatigue_life',
  'DNVGL-RP-C203': 'sn_fatigue_life',
  'DNVGL-RP-0005': 'sn_fatigue_life',
  'DNV-ST-F101': 'pipe_pressure_containment_dnv',
  'DNVGL-ST-F101': 'pipe_pressure_containment_dnv',
  'DNV-OS-F101': 'pipe_pressure_containment_dnv',
  'DNV-RP-B401': 'cathodic_protection_anode_design',
  'DNVGL-RP-B401': 'cathodic_protection_anode_design',
};
const codeKey = text => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
const BY_CODE = new Map(Object.entries(CODE_IDS).map(([id, calculation]) => [codeKey(id), calculation]));

/** The calculation named directly or through code_id, or the reason there is none. The reason never repeats the input. */
function target({ calculation, code_id: codeId }) {
  const byCode = codeId === undefined ? undefined : BY_CODE.get(codeKey(codeId));
  if (codeId !== undefined && !byCode) {
    return { problem: `code_id: no calculation here takes values from that code yet. Codes covered: ${Object.keys(CODE_IDS).join(', ')}. `
      + 'Do not guess values for another code' };
  }
  if (calculation !== undefined && byCode && calculation !== byCode) return { problem: `code_id: that code belongs to ${byCode}, not to the calculation given` };
  if (calculation === undefined && !byCode) return { problem: 'calculation: field required, not given. Add it, or give code_id' };
  return { calculation: calculation ?? byCode };
}

/** An input of a calculation, as an optional input here. */
const caseInput = (calculation, field) => {
  const { enum: options } = BY_NAME.get(calculation).inputSchema.properties[field];
  return { enum: options, description: calculation };
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  // No input is required by the schema: calculation or code_id names the calculation, and crossCheck refuses a call with
  // neither. code_id has no title, to keep tools/list within its size limit (checked by the MCP server Jest suite).
  properties: {
    calculation: { enum: [...BY_NAME.keys()] },
    code_id: { type: 'string', maxLength: 40, pattern: '^[A-Za-z0-9][A-Za-z0-9 .-]*$' },
    ...Object.fromEntries(Object.entries(CASE_INPUTS).flatMap(([name, fields]) => fields.map(field => [field, caseInput(name, field)]))),
  },
};

function crossCheck(args) {
  const { calculation, problem } = target(args);
  if (problem) return problem;
  const allowed = CASE_INPUTS[calculation];
  const other = Object.keys(args).find(key => key !== 'calculation' && key !== 'code_id' && !allowed.includes(key));
  return other ? `${other}: not an input of this calculation; it takes ${allowed.join(' and ')}` : null;
}

/** Our value of a field, or null with the reason. */
function ourValue(spec, field, held) {
  if (held[field] !== undefined) return { our_value: held[field] };
  return {
    our_value: null,
    our_value_note: spec.oursNeeds ? `Depends on ${spec.oursNeeds}. Give it here to see our value.` : 'Not ours to state: the calculation takes it as an input.',
  };
}

function compute({ calculation: named, code_id: codeId, ...args }) {
  const { calculation } = target({ calculation: named, code_id: codeId });
  const tool = BY_NAME.get(calculation);
  const spec = tool.codeValues;
  const held = spec.ours(args);
  const { references, citations } = spec.sources ? spec.sources(args) : tool.compute({ ...tool.example, ...args });
  return {
    result: {
      calculation,
      standard_we_checked: spec.standard,
      edition_we_checked: spec.edition(args),
      ordinary_range_basis: 'AceEngineer judgement, not from a standard',
      values: neededFields(spec, args).map(f => ({
        field: f.field,
        unit: f.unit,
        meaning: f.meaning,
        ordinary_range: [f.low, f.high],
        refused_unless: limitText(f),
        where_it_normally_stands: f.stands,
        ...ourValue(spec, f.field, held),
      })),
      formulas: spec.formulas,
      kept_from_our_method: spec.kept,
      cannot_represent: CANNOT_REPRESENT,
      next_step: 'Read each value in the user\'s own document, in the chat with the user, and let the user confirm it. Then call the calculation with '
        + 'code_values: standard, edition, clause and the values, each with field, value and unit. Do not send the document or any of its text. '
        + 'Do not guess a value, and do not use our value in place of one that is missing.',
    },
    method: 'List of the values that the calculation takes from a code. Nothing is calculated.',
    references,
    citations,
    assumptions: ['The place in the code is a chapter subject. Numbering and wording differ between editions.'],
    validity_range: ['The calculations that accept code_values, which are the options of the calculation input.'],
    warnings: [],
  };
}

module.exports = {
  name: 'code_values_needed',
  listTitle: 'Code values',
  title: 'Values needed from your own edition of a code',
  description: 'Call first for other editions. Lists fields, units and ranges. Confirm every field and unit with the user. Send all via code_values. Never send document text.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [],
  source: 'mcp-server/tools/code-values-needed.js',
  links: {},
  // Issue #374 record: the module of each calculation names the record of its check.
  editionBasis: ({ calculation, code_id: codeId, ...args }) => {
    const tool = BY_NAME.get(target({ calculation, code_id: codeId }).calculation);
    return editionBasisFor(tool, { ...tool.example, ...args });
  },
  example: { calculation: 'sn_fatigue_life', detail_class: 'F', environment: 'air' },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: {
      text: 'values from your own code edition',
      intro: 'list the values to supply from your own code edition',
    },
    page: {
      summary:
        'Lists the values that a calculation needs from a code: name, unit, meaning, ordinary range, where the value '
        + 'normally stands, the edition checked for the tool and its value there. Use it when you work to another '
        + 'edition. Covers S-N fatigue, DNV pressure containment and anode design; code_id finds the calculation from the code.',
      basis: 'The edition checked for each calculation',
      example:
        'I work to a later edition of DNV-RP-C203 than yours. Which values do you need from it to calculate the fatigue '
        + 'life of a class F weld in air?',
    },
  },
};
