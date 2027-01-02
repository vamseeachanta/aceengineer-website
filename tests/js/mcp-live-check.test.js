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

test('the exponential fit must report the reference R² basis', async () => {
  const c = golden.cases.find(c => c.tool === 'decline_and_eur' && c.arguments.model === 'exponential' && c.outcome);
  const reply = await localCaller()(c.tool, c.arguments);
  const result = reply.structuredContent.result;
  result.r_squared_basis = 'on logarithmic rates';
  expect(checkCase(reply, c)).toEqual([expect.stringContaining('result.r_squared_basis')]);
  delete result.r_squared_basis;
  expect(checkCase(reply, c)).toContain('result: keys differ');
});

test.each(['structuredContent', 'result', 'method', 'warnings', 'code'])(
  'missing %s fails the step and the live check without stopping the replay', async field => {
    const { runSteps } = require('../../scripts/mcp-run-steps');
    const c = golden.cases.find(c => c.tool === 'pipe_burst' && c.outcome);
    const good = await localCaller()(c.tool, c.arguments);
    const bad = { ...good, content: [{ type: 'text', text: '35.97 MPa' }], structuredContent: { ...good.structuredContent } };
    if (field === 'structuredContent') delete bad.structuredContent;
    else delete bad.structuredContent[field];
    const run = await runSteps(async () => bad, { steps: [c] });
    expect(run.steps[0]).toMatchObject({ ok: false, refusal: 'missing calculation envelope' });
    const replies = [bad, good];
    const report = await runCheck(async () => replies.shift(), { cases: [c, c] });
    expect(report.cases.map(item => item.diffs)).toEqual([['missing calculation envelope'], []]);
  },
);

describe('the step runner needs every calculated output', () => {
  const { runSteps, missingOutput } = require('../../scripts/mcp-run-steps');
  const record = path => require(`../../.planning/dhc1/evidence/fri18-G-MCP/${path}`);
  const burst = record('wf1-pipeline-run.json').steps.find(s => s.id === 'burst');
  const reply = response => ({ content: [{ type: 'text', text: JSON.stringify(response) }], isError: false,
    structuredContent: response });
  const replayBurst = async edit => {
    const response = JSON.parse(JSON.stringify(burst.response));
    edit(response.result);
    const run = await runSteps(async () => reply(response), { steps: [burst, burst] });
    return run.steps[0];
  };

  test('the saved burst reply is recorded as it was', async () => {
    const step = await replayBurst(() => {});
    expect(step.ok).toBe(true);
    expect(step.response.result.burst_pressure_mpa).toBe(35.9654693877551);
  });

  test.each([
    ['null', r => { r.burst_pressure_mpa = null; }, 'result.burst_pressure_mpa: null where number is due'],
    ['removed', r => { delete r.burst_pressure_mpa; }, 'result.burst_pressure_mpa: missing'],
    ['NaN', r => { r.burst_pressure_mpa = NaN; }, 'result.burst_pressure_mpa: not a finite number'],
    ['Infinity', r => { r.burst_pressure_mpa = Infinity; }, 'result.burst_pressure_mpa: not a finite number'],
    ['text', r => { r.burst_pressure_mpa = '35.97'; }, 'result.burst_pressure_mpa: string where number is due'],
    ['boolean', r => { r.burst_pressure_mpa = true; }, 'result.burst_pressure_mpa: boolean where number is due'],
    ['an array', r => { r.burst_pressure_mpa = [35.97]; }, 'result.burst_pressure_mpa: array where number is due'],
    ['a null form', r => { r.form = null; }, 'result.form: null where string is due'],
    ['an extra key', r => { r.burst_pressure_psi = 5216; }, 'result: unexpected burst_pressure_psi'],
  ])('a burst pressure that is %s fails the step', async (_, edit, problem) => {
    const step = await replayBurst(edit);
    expect(step).toMatchObject({ ok: false, refusal: `missing calculation output: ${problem}` });
    expect(step.response).toBeUndefined();
  });

  test('a later valid reply is still recorded after a missing output', async () => {
    const bad = JSON.parse(JSON.stringify(burst.response));
    bad.result.burst_pressure_mpa = null;
    const replies = [reply(bad), reply(burst.response)];
    const run = await runSteps(async () => replies.shift(), { steps: [burst, burst] });
    expect(run.steps.map(s => s.ok)).toEqual([false, true]);
  });

  test('a result the local handler also returns as null is accepted', async () => {
    const c = golden.cases.find(c => c.tool === 'extreme_wave_height' && c.outcome?.result.confidence_interval === null);
    const good = await localCaller()(c.tool, c.arguments);
    const run = await runSteps(async () => good, { steps: [{ id: 'hs', tool: c.tool, arguments: c.arguments }] });
    expect(run.steps[0].ok).toBe(true);
    expect(run.steps[0].response.result.confidence_interval).toBeNull();
  });

  test('nested outputs, array lengths and nested nulls are checked', () => {
    const expected = { a: [{ x: 1, y: null }, { x: 2, y: 3 }] };
    expect(missingOutput({ a: [{ x: 1, y: null }, { x: 2, y: 3 }] }, expected)).toBeNull();
    expect(missingOutput({ a: [{ x: 1, y: null }] }, expected)).toBe('result.a: array length differs');
    expect(missingOutput({ a: [{ x: 1, y: null }, { x: 2, y: null }] }, expected)).toBe('result.a.1.y: null where number is due');
    expect(missingOutput({ a: [{ x: 1, y: null }, { y: 3 }] }, expected)).toBe('result.a.1.x: missing');
    expect(missingOutput({ a: [{ x: 1, y: 7 }, { x: 2, y: 3 }] }, expected)).toBe('result.a.0.y: number where null is due');
  });

  test('a call the local handler refuses is not recorded as a success', async () => {
    const run = await runSteps(async () => reply(burst.response), { steps: [{ ...burst, arguments: {} }] });
    expect(run.steps[0]).toMatchObject({ ok: false,
      refusal: 'missing calculation output: no local result to check the outputs against' });
  });

  test('steps that are not an array are refused', async () => {
    for (const spec of [{}, { steps: null }, { steps: 'burst' }, null]) {
      await expect(runSteps(async () => reply(burst.response), spec)).rejects.toThrow('steps must be an array');
    }
  });
});
