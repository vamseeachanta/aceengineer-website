'use strict';

const fs = require('fs');
const path = require('path');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { discover, fields } = require('../mcp-acceptance/discovery');
const { BASE_TOOLS } = require('../mcp-acceptance/list-limit');
// One baseline per tool, fixtures/mcp-discovery/<tool>.json. The fields of the tools on main at d63432a were
// captured from its tools/list reply; a later tool adds its own file. No Git history needed in CI.
const DIR = path.join(__dirname, 'fixtures', 'mcp-discovery');
const main = Object.fromEntries(fs.readdirSync(DIR).filter(f => f.endsWith('.json')).sort()
  .map(f => [f.slice(0, -'.json'.length), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]));
const { tools } = discover(createHandler, false);

test('both protocols publish the same tools in the same order, and the tools of main keep their order', () => {
  expect(discover(createHandler, true).tools).toEqual(tools);
  expect(tools.map(t => t.name).filter(name => BASE_TOOLS.includes(name))).toEqual(BASE_TOOLS);
});

test('every tool has a baseline file and every baseline file has a tool', () => {
  expect(Object.keys(main).sort()).toEqual(tools.map(t => t.name).sort());
});

test.each(tools)('$name keeps every field, unit, constraint and default from main', tool => {
  expect(fields(tool.inputSchema)).toStrictEqual(main[tool.name].fields);

  // Also check the entire field label against the validator, including shared definitions.
  const validator = TOOLS.find(t => t.name === tool.name).inputSchema;
  expect(fields(tool.inputSchema, { includeLabels: true })).toStrictEqual(fields(validator, { includeLabels: true }));
});

// These instructions and limits live in prose, outside JSON Schema's numeric bounds: `guidance` in each file.
test.each(tools)('$name retains method references and warnings', tool => {
  const { guidance } = main[tool.name];
  expect(guidance.length).toBeGreaterThan(0);
  const text = JSON.stringify(tool).toLowerCase();
  for (const phrase of guidance) expect(text).toContain(phrase.toLowerCase());
});
