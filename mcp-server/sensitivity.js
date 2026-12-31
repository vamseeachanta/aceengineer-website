'use strict';

// The synthetic cases come from digitalmodel. Only the case selection depends
// on the call. No new calculation or perturbation of the caller's inputs.
const { class_drivers: drivers, sweeps } = require('./data/sensitivity.json');

function exampleFor(name, args, cases) {
  switch (name) {
    case 'cathodic_protection_anode_design': return args.anode_type === 'flush_mount' ? 'flush' : 'stand-off';
    case 'sn_fatigue_life': return args.code_values ? 'synthetic curve' : 'library';
    case 'mudmat_bearing_capacity': return args.condition;
    case 'decline_and_eur': return args.model;
    default: return Object.keys(cases)[0];
  }
}

const percent = value => `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`;

function sensitivity(tool, args) {
  const { name } = tool;
  if (drivers[name]) {
    return `Sensitivity: based on past experience for ${tool.catalog.label.text}, ${drivers[name]} (comparable cases not established).`;
  }

  const sweep = sweeps[name];
  if (!sweep) return 'Sensitivity: not established.';
  const example = exampleFor(name, args, sweep.cases);
  const changes = sweep.cases[example];
  if (!changes) return 'Sensitivity: not established.';
  // The sweep stores code parameters in a dictionary. MCP uses the field name
  // alone, and the caller may have used the library value.
  const pairs = Object.entries(changes).map(([path, [minus, plus]]) => {
    const field = path.replace(/^code_values\.values\./, '');
    return `${field} ${percent(minus)}/${percent(plus)}`;
  });
  return `Sensitivity: ${sweep.metric} change (${example} synthetic example, not your inputs; -10%/+10% input) — ${pairs.join(', ')}.`;
}

module.exports = { sensitivity };
