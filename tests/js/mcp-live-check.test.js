/**
 * scripts/mcp-live-check.js replays the reference cases against an endpoint.
 * Here it runs against the local handler, so it needs no network.
 */
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { runCheck, checkCase, compare } = require('../../scripts/mcp-live-check');
const golden = require('./fixtures/mcp-golden');

function localCaller() {
  // One call per reference case, all within the same minute: the per-client limit (300 a minute) must not refuse
  // the cases after the 300th, so the limit is set to the number of calls the cases count as (a workflow counts one per step).
  const { TOOLS } = require('../../mcp-server/server');
  const counts = c => (TOOLS.find(t => t.name === c.tool) || {}).stepCount || 1;
  const handle = createHandler({ env: {}, callsPerMinute: golden.cases.reduce((n, c) => n + counts(c), 0) });
  let id = 0;
  return async (name, args) => {
    id += 1;
    const reply = handle({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }),
    });
    return JSON.parse(reply.body).result;
  };
}

test('every reference case passes against the local server', async () => {
  const report = await runCheck(localCaller(), golden);
  expect(report.total).toBe(golden.cases.length);
  expect(report.cases.filter(c => !c.pass)).toEqual([]);
  expect(Object.keys(report.tools).sort()).toEqual(TOOLS.map(tool => tool.name).sort());
});

test('a number outside the tolerance is reported', () => {
  expect(compare(1 + 2e-9, 1, 'result.x', [])).toHaveLength(1);
  expect(compare(1 + 5e-10, 1, 'result.x', [])).toEqual([]);
});

test('counts must match exactly and a wrong refusal is caught', async () => {
  expect(compare(11, 12, 'result.number_of_anodes', [])).toHaveLength(1);
  const refusal = golden.cases.find(c => c.refused);
  const call = localCaller();
  const result = await call(refusal.tool, refusal.arguments);
  expect(checkCase(result, refusal)).toEqual([]);
  expect(checkCase(result, { ...refusal, refused: 'something else' })).toEqual(['refusal text differs']);
  const good = golden.cases.find(c => c.outcome);
  expect(checkCase(result, good).length).toBeGreaterThan(0);
});

test('the step runner records results and refusals in order', async () => {
  const { runSteps } = require('../../scripts/mcp-run-steps');
  const good = golden.cases.find(c => c.tool === 'pipe_burst' && c.outcome);
  const bad = golden.cases.find(c => c.tool === 'pipe_burst' && c.refused);
  const run = await runSteps(localCaller(), { title: 't', steps: [
    { id: 'a', tool: 'pipe_burst', arguments: good.arguments },
    { id: 'b', tool: 'pipe_burst', arguments: bad.arguments },
  ] });
  expect(run.steps.map(s => [s.id, s.ok])).toEqual([['a', true], ['b', false]]);
  expect(run.steps[0].response.result).toEqual(good.outcome.result);
  expect(run.steps[1].refusal).toBe(bad.refused);
});
