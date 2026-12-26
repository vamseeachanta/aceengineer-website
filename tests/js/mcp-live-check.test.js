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

test('the shear-only pile accepts the observed processor difference but still checks displacement', async () => {
  const c = golden.cases.find(c => c.tool === 'lateral_pile_response' && c.arguments.head_shear_kn === 10 && c.outcome);
  const reply = await localCaller()(c.tool, c.arguments);
  const result = reply.structuredContent.result;
  result.moment_balance_kn_m = -4.8793788306295775e-8;
  expect(checkCase(reply, c)).toEqual([]);
  result.head_displacement_m *= 1 + 2e-9;
  expect(checkCase(reply, c)).toEqual([expect.stringContaining('result.head_displacement_m')]);
});

test('a moment imbalance of 0.1% of the applied head moment fails', async () => {
  const c = golden.cases.find(c => c.tool === 'lateral_pile_response' && c.arguments.head_moment_kn_m < 0 && c.outcome);
  const reply = await localCaller()(c.tool, c.arguments);
  reply.structuredContent.result.moment_balance_kn_m = 1e-3 * c.arguments.head_moment_kn_m;
  expect(checkCase(reply, c)).toEqual([expect.stringContaining('result.moment_balance_kn_m')]);
});

test('rotation closure can round to zero but cannot lose 0.1% of the imposed angle', async () => {
  const c = golden.cases.find(c => c.tool === 'stress_joint_profile' && c.outcome);
  const reply = await localCaller()(c.tool, c.arguments);
  reply.structuredContent.result.residual_deg = 0;
  expect(checkCase(reply, c)).toEqual([]);
  reply.structuredContent.result.residual_deg = 1e-3 * c.arguments.theta_deg;
  expect(checkCase(reply, c)).toEqual([expect.stringContaining('result.residual_deg')]);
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

describe('followCatalogue (find_tool records)', () => {
  const { followCatalogue } = require('../../scripts/mcp-live-check');
  const find = job => TOOLS.find(t => t.name === 'find_tool').compute({ job }).result;
  const burst = find('Burst pressure of a subsea pipeline');
  const none = find('bake a sourdough loaf');
  const withScore = (k, score) => ({ ...burst, matches: burst.matches.map((m, i) => (i === k ? { ...m, score } : m)) });
  const diffsOf = actual => followCatalogue('find_tool', actual, burst)[2];

  test('a run on the committed catalogue passes, and a tie keeps its order', () => {
    expect(diffsOf(burst)).toEqual([]);
    expect(followCatalogue('find_tool', none, none)[2]).toEqual([]);
    expect(diffsOf(withScore(1, burst.matches[0].score))).toEqual([]);
  });

  test.each([
    ['a missing matches list', (() => { const { matches, ...r } = none; return r; })(), 'matches: field required'],
    ['a null matches list', { ...none, matches: null }, 'matches: must not be null'],
  ])('a no-match reply with %s is refused', (_label, actual, text) => {
    const diffs = followCatalogue('find_tool', actual, none)[2];
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toContain(text);
  });

  test.each([
    ['NaN', NaN], ['Infinity', Infinity], ['null', null], ['true', true], ['a string', '26.182'],
    ['a Date', new Date(0)], ['a BigInt', 26n], ['zero', 0], ['a negative score', -1],
  ])('a score of %s is refused', (_label, score) => {
    const diffs = diffsOf(withScore(0, score));
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatch(/^result: not a find_tool result\. Input refused\. matches\.0\.score: /);
  });

  test.each([
    ['NaN', NaN], ['a fraction', 90.5], ['false', false], ['a string', '91'], ['missing', undefined],
  ])('a tool count of %s is refused', (_label, count) => {
    const actual = { ...burst, catalogue_tools: count };
    if (count === undefined) delete actual.catalogue_tools;
    const diffs = diffsOf(actual);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toContain('catalogue_tools');
  });

  test.each([
    ['null', null], ['undefined', undefined], ['true', true], ['an array', []], ['a string', '{}'], ['an empty object', {}],
  ])('a result of %s is refused, on either side', (_label, value) => {
    expect(diffsOf(value)[0]).toMatch(/^result: not a find_tool result/);
    expect(followCatalogue('find_tool', burst, value)[2][0]).toMatch(/^expected: not a find_tool result/);
  });

  test('a rising score, an unknown key and a stale count are reported', () => {
    expect(diffsOf(withScore(2, burst.matches[0].score + 1))).toEqual([expect.stringMatching(/are not descending$/)]);
    expect(diffsOf({ ...burst, extra: 1 })[0]).toContain('unknown field');
    const [actual, expected] = followCatalogue('find_tool', burst, { ...burst, catalogue_tools: 85 });
    expect(compare(actual, expected, 'result', [])).toEqual([]);
    expect(compare({ ...actual, catalogue_tools: 85 }, expected, 'result', [])).toEqual(['result.catalogue_tools: 85 differs from 91'.replace('91', String(burst.catalogue_tools))]);
  });

  test('another tool passes through unchanged', () => {
    const r = { score: NaN };
    expect(followCatalogue('pipe_burst', r, r)).toEqual([r, r, []]);
  });
});
