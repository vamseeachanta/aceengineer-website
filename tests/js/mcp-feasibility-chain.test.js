'use strict';

// The feasibility chain of docs/mcp/FEASIBILITY.md runs through tools/call
// without a refusal, and the values carried by hand are the ones the page lists.
const { runChain } = require('../../scripts/mcp/feasibility-chain');

test('every step of the invented feasibility chain is answered', () => {
  const { steps } = runChain();
  expect(steps.map(s => s.tool)).toEqual([
    'wave_number', 'seabed_pressure', 'scatter_workability', 'mooring_catenary',
    'current_drag', 'pipe_burst', 'pipe_collapse', 'weather_window',
    'bollard_pull_required', 'towline_load', 'sling_tension',
    'cost_scope_crosscheck', 'cost_escalation_factor', 'decline_and_eur',
  ]);
  for (const s of steps) {
    for (const value of Object.values(s.result)) expect(value).not.toBeUndefined();
  }
});

test('the hand-carried values are listed on the page', () => {
  const page = require('fs').readFileSync(require('path').join(__dirname, '../../docs/mcp/FEASIBILITY.md'), 'utf8');
  const { handCopies } = runChain();
  expect(handCopies).toHaveLength(8);
  for (const h of handCopies) {
    const field = (h.to.match(/[a-z_]+\.[a-z_.]+/) || ['NPV'])[0];
    expect(page).toContain(field);
  }
});

// PR #477 review r2: the page's towing numbers follow the tools' replies, so a
// change of a constant (air density 1.22 -> 1.222 kg/m3) cannot leave them stale.
test('the towing numbers on the page are the ones the chain computes', () => {
  const page = require('fs').readFileSync(require('path').join(__dirname, '../../docs/mcp/FEASIBILITY.md'), 'utf8');
  const { steps } = runChain();
  const pull = steps.find(s => s.tool === 'bollard_pull_required').result.required_bollard_pull_tf;
  const mbl = steps.find(s => s.tool === 'towline_load').result.required_towline_mbl_t;
  expect(page).toContain(`| Installation | \`bollard_pull_required\` | ${pull.toFixed(2)} t |`);
  expect(page).toContain(`| Installation | \`towline_load\` | towline MBL ${mbl} t |`);
  expect(page).toContain(`The required bollard pull, ${pull.toFixed(2)} t, ${Math.ceil(pull)} t rounded up to a tug,`);
});
