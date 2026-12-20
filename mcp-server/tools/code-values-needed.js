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

/** An input of a calculation, as an optional input here. */
const caseInput = (calculation, field) => {
  const { enum: options, description } = BY_NAME.get(calculation).inputSchema.properties[field];
  return { enum: options, description: `Optional, for ${calculation} only. ${description}` };
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['calculation'],
  properties: {
    calculation: { enum: [...BY_NAME.keys()], description: 'The calculation that is to use values from the user\'s edition' },
    ...Object.fromEntries(Object.entries(CASE_INPUTS).flatMap(([name, fields]) => fields.map(field => [field, caseInput(name, field)]))),
  },
};

function crossCheck(args) {
  const allowed = CASE_INPUTS[args.calculation];
  const other = Object.keys(args).find(key => key !== 'calculation' && !allowed.includes(key));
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

function compute({ calculation, ...args }) {
  const tool = BY_NAME.get(calculation);
  const spec = tool.codeValues;
  const held = spec.ours(args);
  const { references, citations } = tool.compute({ ...tool.example, ...args });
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
  title: 'Values needed from your own edition of a code',
  description:
    'Use this when the user names an edition or year of a standard that we do not have, for example a newer DNV-RP-C203, DNV-ST-F101 or '
    + 'DNV-RP-B401, or wants a calculation with the values of their own copy of the code. Lists the values the calculation needs from the code: '
    + 'name, unit (a reference thickness is in mm), meaning, ordinary range, the chapter subject where it normally stands, the edition we '
    + 'checked and our value. Then read the values in the user\'s document in the chat, let the user confirm them, and call the calculation with '
    + 'code_values. The document stays with the user. Supply the name of the calculation. Screening result only. '
    + 'Show the notice in the result word for word.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [],
  source: 'mcp-server/tools/code-values-needed.js',
  links: {},
  // Issue #374 record: the module of each calculation names the record of its check.
  editionBasis: ({ calculation, ...args }) => {
    const tool = BY_NAME.get(calculation);
    return editionBasisFor(tool, { ...tool.example, ...args });
  },
  example: { calculation: 'sn_fatigue_life', detail_class: 'F', environment: 'air' },
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    instructions: {
      text: 'the list of code values to supply when a user works to an edition not held here',
    },
    label: {
      text: 'values from your own code edition',
      intro: 'list the values to supply from your own code edition',
    },
    page: {
      summary:
        'Lists the values that a calculation needs from a code: name, unit, meaning, ordinary range, where the value '
        + 'normally stands, the edition checked for the tool and its value there. Use it when you work to another '
        + 'edition. Covers S-N fatigue, DNV pressure containment and anode design.',
      basis: 'The edition checked for each calculation',
      example:
        'I work to a later edition of DNV-RP-C203 than yours. Which values do you need from it to calculate the fatigue '
        + 'life of a class F weld in air?',
    },
  },
};
