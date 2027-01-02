#!/usr/bin/env node
'use strict';

// Builds mcp-server/catalogue.json, one entry per Deckhand tool, from the tool modules (issue #582, pilot P198).
//
//   node scripts/mcp/build-catalogue.js           write the catalogue
//   node scripts/mcp/build-catalogue.js --check   exit 1 when the committed catalogue differs from the tool modules
//
// Every field comes from the tool module; nothing is typed in by hand:
//   name, title, purpose      name, title and description of the module
//   domain                    engine domain of the first ported digitalmodel function (deckhand when none);
//                             it must be one of PUBLIC_DOMAINS, else the build fails
//   inputs                    the top-level properties of inputSchema; unit from the closing [unit] of the
//                             description, null when the description gives none (enums, nested objects)
//   method_references         the references the tool returns for its own example. Where the tool's edition basis
//                             is "not established", a reference that names a standard (STANDARD_DESIGNATION of
//                             mcp-server/tools/common.js) and a clause locator is marked "Assumed (edition not
//                             established): " unless it already says assumed (#585 after-merge read, point 3)
//   edition_basis             the edition basis the tool returns for its own example (editionBasisFor); null when the
//                             tool states none
//   status                    live: a module in mcp-server/tools/ is served by this release. The in-proof,
//                             in-build and promised stages are in the deckhand_status snapshot.
//   version                   the server version of this release (tools carry no version of their own)
//   digitalmodel_source       portedFrom of the module
//   checked_against,          evidence of the module (#768, mcp-server/evidence.js): what the tool was checked
//   known_limits              against, and its known limits; null while the tool is on EVIDENCE_PENDING
//
// PUBLIC_FIELDS overrides public fields of a named tool; the override is checked against PUBLIC_DOMAINS too.

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CATALOGUE_FILE = path.join(ROOT, 'mcp-server', 'catalogue.json');
const STATUSES = ['in build', 'in proof', 'live', 'retired'];

// Domain names a catalogue entry may carry. A tool with any other domain fails the build.
const PUBLIC_DOMAINS = [
  'asset_integrity', 'bsee', 'cathodic_protection', 'cost', 'current_loads', 'deckhand', 'drilling_riser',
  'economics', 'fatigue', 'field_development', 'geotechnical', 'hse', 'hydrodynamics', 'hydrostatics', 'infrastructure',
  'lifting_lug',
  'marine_operations', 'marine_ops', 'materials', 'metocean', 'modules', 'naval_architecture', 'power', 'process_piping',
  'production_engineering', 'riser', 'specialized', 'structural', 'subsea', 'thermal', 'tug', 'viv_screening',
  'weather_window', 'well', 'wind_energy', 'wind_propulsion',
];

// Public fields that replace the generated ones, keyed by tool name.
const PUBLIC_FIELDS = {
  cash_flow_value: {
    domain: 'economics',
    digitalmodel_source: [
      'worldenergydata field economics: net present value and payback',
      'worldenergydata.common.finance.internal_rates_of_return',
    ],
  },
  resource_volumetrics: {
    domain: 'field_development',
    digitalmodel_source: [
      'worldenergydata.reservoir.resource_estimation.run_resource_estimation',
      'worldenergydata.reservoir.resource_estimation.summarize_resources',
    ],
  },
};

const { loadTools, domainOf } = require(path.join(ROOT, 'mcp-server', 'catalog'));
const { evidenceOf } = require(path.join(ROOT, 'mcp-server', 'evidence'));
const { EDITION_NOT_ESTABLISHED, STANDARD_DESIGNATION, editionBasisFor } = require(path.join(ROOT, 'mcp-server', 'tools', 'common'));

// A clause locator: a section, table, equation, annex, appendix, chapter or clause word, a section sign, or a
// dotted clause number such as 3.2.4.1.
const LOCATOR = /\b(?:Sec\.|Section|Table|Eqs?\.|[Ee]quations?|Annex|App\.|Appendix|Ch\.|Clause)\s*\S|§|\b\d+(?:\.\d+)+\b/;
const ASSUMED = 'Assumed (edition not established): ';

/** Unit in the closing square brackets of an input description, or null. */
function unitOf(description) {
  const match = /\[([^\]]+)\]\s*$/.exec(typeof description === 'string' ? description : '');
  return match ? match[1].trim() : null;
}

function typeOf(schema) {
  if (schema.type) return schema.type;
  if (schema.enum) return 'enum';
  return 'not stated';
}

function inputsOf(tool) {
  const schema = tool.inputSchema || {};
  const required = new Set(schema.required || []);
  return Object.entries(schema.properties || {}).map(([name, property]) => {
    const input = { name, type: typeOf(property), unit: unitOf(property.description), required: required.has(name) };
    if (property.enum) input.values = property.enum;
    if (property.description) input.description = property.description;
    return input;
  });
}

/** The edition basis the tool returns for its own example, or null when the tool states none. */
function editionBasisOf(tool) {
  if (!tool.editionBasis) return null;
  const basis = editionBasisFor(tool, tool.example);
  if (typeof basis !== 'string' || !basis) throw new Error(`${tool.name}: editionBasis must give a text for the example`);
  return basis;
}

/** A reference as published: a standard clause of a tool whose edition was not established is marked assumed. */
function publicReference(text, basis) {
  if (basis !== EDITION_NOT_ESTABLISHED || typeof text !== 'string') return text;
  if (!STANDARD_DESIGNATION.test(text) || !LOCATOR.test(text) || /\bassumed\b/i.test(text)) return text;
  return `${ASSUMED}${text}`;
}

function methodReferences(tool, basis = editionBasisOf(tool)) {
  if (tool.name === 'deckhand_status') return ['Release snapshot of public GitHub state'];
  const { references } = tool.compute({ ...tool.example });
  return references && references.length ? references.map(text => publicReference(text, basis)) : ['not stated'];
}

function entryOf(tool, version) {
  const override = PUBLIC_FIELDS[tool.name] || {};
  const domain = override.domain || domainOf(tool);
  if (!PUBLIC_DOMAINS.includes(domain)) {
    throw new Error(`${tool.name}: domain ${domain} is not in PUBLIC_DOMAINS of scripts/mcp/build-catalogue.js`);
  }
  const basis = editionBasisOf(tool);
  return {
    name: tool.name,
    title: tool.title,
    domain,
    purpose: tool.description,
    inputs: inputsOf(tool),
    method_references: methodReferences(tool, basis),
    edition_basis: basis,
    status: 'live',
    version,
    digitalmodel_source: override.digitalmodel_source || tool.portedFrom || [],
    ...evidenceOf(tool),
  };
}

function buildCatalogue(tools = loadTools()) {
  const { SERVER_INFO } = require(path.join(ROOT, 'mcp-server', 'server'));
  return {
    description: 'Deckhand tool catalogue, generated by scripts/mcp/build-catalogue.js from mcp-server/tools/. '
      + 'Do not edit by hand.',
    server_version: SERVER_INFO.version,
    statuses: STATUSES,
    tools: tools.map(tool => entryOf(tool, SERVER_INFO.version)),
  };
}

/** Problems of a catalogue against the tool modules; an empty list when it matches. */
function catalogueProblems(catalogue, tools = loadTools()) {
  const problems = [];
  const entries = Array.isArray(catalogue && catalogue.tools) ? catalogue.tools : [];
  if (!entries.length) problems.push('tools: missing or empty');
  const live = new Map(tools.map(tool => [tool.name, tool]));
  const fresh = new Map(buildCatalogue(tools).tools.map(entry => [entry.name, entry]));
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.name)) problems.push(`${entry.name}: listed more than once`);
    seen.add(entry.name);
    if (!live.has(entry.name)) {
      problems.push(`${entry.name}: catalogue names a tool that does not exist`);
      continue;
    }
    if (!STATUSES.includes(entry.status)) problems.push(`${entry.name}: status ${entry.status} is not one of ${STATUSES.join(', ')}`);
    if (JSON.stringify(entry) !== JSON.stringify(fresh.get(entry.name))) problems.push(`${entry.name}: entry differs from its tool module`);
  }
  for (const name of live.keys()) if (!seen.has(name)) problems.push(`${name}: tool missing from the catalogue`);
  return problems;
}

const serialise = catalogue => `${JSON.stringify(catalogue, null, 2)}\n`;

function main(argv) {
  if (argv.includes('--check')) {
    const committed = fs.existsSync(CATALOGUE_FILE) ? JSON.parse(fs.readFileSync(CATALOGUE_FILE, 'utf8')) : {};
    const problems = catalogueProblems(committed);
    if (!problems.length && fs.readFileSync(CATALOGUE_FILE, 'utf8') !== serialise(buildCatalogue())) {
      problems.push('catalogue.json: content matches but the file layout differs; rerun the builder');
    }
    for (const problem of problems) console.error(problem);
    if (problems.length) {
      console.error('Run: node scripts/mcp/build-catalogue.js');
      return 1;
    }
    console.log(`catalogue.json matches ${committed.tools.length} tools`);
    return 0;
  }
  const catalogue = buildCatalogue();
  fs.writeFileSync(CATALOGUE_FILE, serialise(catalogue));
  console.log(`wrote ${path.relative(ROOT, CATALOGUE_FILE)} with ${catalogue.tools.length} tools`);
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = {
  buildCatalogue, catalogueProblems, unitOf, publicReference, ASSUMED, CATALOGUE_FILE, STATUSES, PUBLIC_DOMAINS, PUBLIC_FIELDS,
};
