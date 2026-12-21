'use strict';

// Golden cases omit the review and method text. Get those from a local call,
// then check the complete recorded outcome before using the reply. The reply is
// saved as the local server saves it (--results-dir), with the digest of this
// checkout's mcp-server/ source, so the report draws the sensitivity curve.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHandler } = require('../../mcp-server/server');
const { cases } = require('../../tests/js/fixtures/mcp-golden');
const { renderReport } = require('../mcp-report');
const { asLocalResult } = require('./report-code');
const { identity } = require('../../mcp-server/run-register');

const examples = [
  ['pipe', 'pipe_pressure_containment_dnv', args => args.design_pressure_mpa === 25],
  ['fatigue', 'sn_fatigue_life', args => args.detail_class === 'F' && args.thickness_mm === 25],
  ['anode', 'cathodic_protection_anode_design', args => args.anode_type === 'stand_off' && args.surface_area_m2 === 8000],
  ['mooring', 'mooring_catenary', args => args.horizontal_tension_kn === 500 && args.submerged_weight_kg_per_m === 100],
  ['lease', 'bsee_lease_history', args => args.lease === 'G02756'],
];

for (const [name, tool, match] of examples) {
  const sample = cases.find(c => c.tool === tool && c.outcome && match(c.arguments));
  const body = JSON.stringify({
    jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: sample.arguments },
  });
  const reply = createHandler({ env: {} })({ method: 'POST', headers: { 'content-type': 'application/json' }, body });
  const structured = JSON.parse(reply.body).result.structuredContent;
  const { result, warnings, method } = structured;
  assert.deepStrictEqual({ result, warnings, references: method.references }, sample.outcome);
  const saved = asLocalResult(structured, sample.arguments);
  // Fixed issue date and first number per tool in the example register.
  Object.assign(saved, identity(tool, saved.digest, '2026-12-20', 1), { written_at: '2026-12-20' });
  fs.writeFileSync(path.join(__dirname, `../../docs/mcp/${name}-draft.html`), renderReport(JSON.stringify(saved)));
}
