'use strict';

// Issue #582 (P198): mcp-server/catalogue.json holds one entry per Deckhand tool and is generated from the tool
// modules by scripts/mcp/build-catalogue.js. This test fails when a tool is missing from the catalogue, when the
// catalogue names a tool that does not exist, or when any entry drifts from its tool module.

const fs = require('fs');
const path = require('path');
const { loadTools } = require('../../mcp-server/catalog');
const { buildCatalogue, catalogueProblems, unitOf, CATALOGUE_FILE } = require('../../scripts/mcp/build-catalogue');

const committed = JSON.parse(fs.readFileSync(CATALOGUE_FILE, 'utf8'));
const tools = loadTools();

test('the committed catalogue equals the catalogue generated from the tool modules', () => {
  expect(catalogueProblems(committed)).toEqual([]);
  expect(committed).toStrictEqual(buildCatalogue(tools));
});

test('every tool has exactly one entry and every entry names a tool', () => {
  const names = committed.tools.map(e => e.name);
  expect(new Set(names).size).toBe(names.length);
  expect([...names].sort()).toEqual(tools.map(t => t.name).sort());
});

test('a tool missing from the catalogue and an entry without a tool are both reported', () => {
  const missing = { ...committed, tools: committed.tools.slice(1) };
  expect(catalogueProblems(missing)).toContain(`${committed.tools[0].name}: tool missing from the catalogue`);
  const extra = { ...committed, tools: [...committed.tools, { ...committed.tools[0], name: 'no_such_tool' }] };
  expect(catalogueProblems(extra)).toContain('no_such_tool: catalogue names a tool that does not exist');
});

test('an entry carries name, domain, purpose, inputs with units, method references, status, version and source', () => {
  const entry = committed.tools.find(e => e.name === 'berthing_energy');
  expect(entry).toMatchObject({
    name: 'berthing_energy',
    domain: 'tug',
    purpose: require('../../mcp-server/tools/berthing-energy').description,
    status: 'live',
    digitalmodel_source: ['digitalmodel.tug.fendering.berthing_energy'],
    method_references: [expect.stringContaining('PIANC MarCom WG33')],
  });
  expect(entry.version).toBe(committed.server_version);
  expect(entry.inputs.find(i => i.name === 'approach_speed_m_s')).toStrictEqual({
    name: 'approach_speed_m_s', type: 'number', unit: 'm/s', required: true, description: 'Normal [m/s]',
  });
  expect(entry.inputs.find(i => i.name === 'mass_coefficient')).toMatchObject({ unit: 'dimensionless', required: false });
});

test('a unit is read only from a closing bracket in the input description', () => {
  expect(unitOf('Outside diameter [mm]')).toBe('mm');
  expect(unitOf('Default 0.7 [dimensionless]')).toBe('dimensionless');
  expect(unitOf('Seamless/ERW 0.7, DSAW 0.6')).toBeNull();
  expect(unitOf(undefined)).toBeNull();
});
