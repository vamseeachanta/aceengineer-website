'use strict';

// Issue #582 (pilot P198): the catalogue entry of one Deckhand tool plus one worked example.
// The entry is read from mcp-server/catalogue.json (scripts/mcp/build-catalogue.js). The worked example is the
// tool's own example input and the reply the tool gives to it in this release. Stores no input; no network call.

const path = require('path');
const { applyUnitCheck } = require('../unit-check');
const { outcomeWithCodeValues } = require('../code-values');

const CATALOGUE_FILE = path.join(__dirname, '..', 'catalogue.json');

let catalogueCache = null;
const catalogue = () => (catalogueCache ||= require(CATALOGUE_FILE));
// Read on call: the registry loads this module, so it cannot be read while this module loads.
const releaseTool = name => require('../catalog').loadTools().find(tool => tool.name === name);
const entryOf = name => catalogue().tools.find(entry => entry.name === name);

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['tool'],
  properties: {
    tool: {
      type: 'string',
      pattern: '^[a-z0-9_]{2,64}$',
      title: 'Name from find_tool',
      description: 'Deckhand tool name, for example pipe_burst (find_tool gives names for a job)',
    },
  },
};

function crossCheck({ tool }) {
  return entryOf(tool) && releaseTool(tool)
    ? null
    : `tool: no Deckhand tool named ${tool}; call find_tool with the job to get a tool name`;
}

/** The reply of the tool to its own example, as the server gives it (unit checks and code values included). */
function workedExample(tool) {
  const args = JSON.parse(JSON.stringify(tool.example));
  const outcome = args.code_values ? outcomeWithCodeValues(tool, args) : applyUnitCheck(tool, args, tool.compute(args));
  return {
    prompt: (tool.catalog && tool.catalog.page && tool.catalog.page.example) || null,
    arguments: args,
    result: outcome.result,
    warnings: outcome.warnings,
    method_references: outcome.references,
  };
}

function compute({ tool }) {
  const entry = entryOf(tool);
  const module_ = releaseTool(tool);
  return {
    result: { tool, entry, worked_example: workedExample(module_), server_version: catalogue().server_version },
    method: 'Catalogue entry from mcp-server/catalogue.json, unchanged. Worked example: the example input of the tool '
      + 'and the result, warnings and references the tool returns for it in this release.',
    references: ['mcp-server/catalogue.json (Deckhand tool catalogue of this release)'],
    assumptions: [
      'The worked example shows the form of a call and its reply; its inputs are illustrative, not design values.',
      'The reply of the tool is not checked again here; call the tool for the full reply with its assumptions and validity range.',
    ],
    validity_range: ['The tools of this release, as listed in its catalogue.'],
    warnings: [],
  };
}

module.exports = {
  name: 'tool_details',
  title: 'Details of one Deckhand tool',
  listDescription: 'Read-only catalogue entry of one Deckhand tool and one worked example.',
  description: 'Catalogue entry of one Deckhand tool (domain, purpose, inputs with units, methods, status) and one worked example. Read-only; calculates nothing new.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: [],
  source: 'mcp-server/tools/tool-details.js',
  links: {},
  example: { tool: 'wave_number' },
  catalog: {
    label: {
      text: 'tool details',
      intro: 'read the inputs and a worked example of a tool',
    },
    page: {
      summary:
        'Gives the catalogue entry of one Deckhand tool, with its domain, purpose, inputs and units, method '
        + 'references and status, and one worked example: the example input of the tool and its reply.',
      basis: 'Deckhand tool catalogue of this release',
      example: 'What inputs does the Deckhand tool for wavelength in finite depth take, and what does a worked call return?',
    },
  },
};
