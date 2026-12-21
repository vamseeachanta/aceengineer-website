'use strict';

const assert = require('node:assert/strict');
const { server, TOOLS, golden, toolNamed } = require('./_helpers');

function argumentsFor(name, scenario) {
  const cases = golden.cases.filter(c => c.tool === name && c.outcome).map(c => c.arguments);
  if (!scenario) return cases[0];
  if (name === 'mudmat_bearing_capacity') return cases.find(a => a.condition === scenario);
  if (name === 'decline_and_eur') return cases.find(a => a.model === scenario);
  if (name === 'cathodic_protection_anode_design') {
    return cases.find(a => a.anode_type === (scenario === 'flush' ? 'flush_mount' : 'stand_off'));
  }
  if (scenario === 'synthetic curve') {
    const { fields, ours } = toolNamed(name).codeValues;
    const own = ours(cases[0]);
    const values = fields.filter(f => !f.when || f.when(cases[0]))
      .map(({ field, unit }) => ({ field, unit, value: own[field] }));
    return { ...cases[0], code_values: { standard: 'Example', edition: 'A', clause: 'B', values } };
  }
  return cases[0];
}

// build_sensitivity.py supplies expectations from the map and CSVs on stdin.
function checkLines({ class_drivers: classes, sweeps, excluded }) {
  const { call } = server();
  const names = TOOLS.map(tool => tool.name);
  assert.deepEqual([...Object.keys(classes), ...Object.keys(sweeps), ...excluded].sort(), names.sort());
  for (const { name, catalog } of TOOLS) {
    function check(scenario, expected) {
      const reply = call(name, argumentsFor(name, scenario));
      const label = [name, scenario].filter(Boolean).join(' / ');
      assert.equal(reply.isError, false, label);
      for (const body of [reply.structuredContent, JSON.parse(reply.content[0].text)]) {
        assert.equal(body.sensitivity, expected, label);
      }
    }

    if (classes[name]) {
      check(null, `Sensitivity: based on past experience for ${catalog.label.text}, ${classes[name]} (comparable cases not established).`);
    } else if (sweeps[name]) {
      const { metric, cases } = sweeps[name];
      for (const [scenario, changes] of Object.entries(cases)) {
        const pairs = Object.entries(changes).map(([field, values]) => {
          const input = field.replace(/^code_values\.values\./, '');
          return `${input} ${values.map(value => percent.format(value) + '%').join('/')}`;
        });
        check(scenario, `Sensitivity: ${metric} change (${scenario} example, -10%/+10% input) — ${pairs.join(', ')}.`);
      }
    } else {
      check(null, 'Sensitivity: not established.');
    }
  }
}

const percent = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'always', useGrouping: false,
});

if (require.main === module) checkLines(JSON.parse(require('node:fs').readFileSync(0, 'utf8')));

module.exports = { argumentsFor };
