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
