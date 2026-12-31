/**
 * write_report: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The step results come from live calls of other Deckhand tools in the same server, never from this tool.
 */
const { server, TOOLS, NOTICE } = require('./mcp-tools/_helpers');
const { resultDigest } = require('../../mcp-server/digest');

const toolNamed = name => TOOLS.find(t => t.name === name);

describe('write_report', () => {
  const { call } = server();
  const envelopeOf = name => {
    const reply = server().call(name, toolNamed(name).example);
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };
  const report = args => call('write_report', args);

  test('a report from two earlier results puts the answer first and has every section', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const weld = envelopeOf('weld_preheat');
    const reply = report({ title: 'Plate and weld screen', project: 'Example 1', results: [hole, weld] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.steps).toBe(2);
    const md = result.markdown;
    const headings = md.split('\n').filter(line => /^#{1,2} /.test(line));
    expect(headings).toEqual([
      '# Plate and weld screen',
      '## Answer',
      '## Inputs',
      '## Step 1: hole_stress_concentration',
      '## Step 2: weld_preheat',
      '## Assumptions and validity range',
      '## Review',
      '## Continual improvement',
    ]);
    expect(md).toContain('Project: Example 1');
    // Inputs as read, with the unit of the field in the source tool.
    expect(md).toContain('| 1 | remote_stress_mpa | 100 | MPa |');
    expect(md).toContain(`kt | ${Number(hole.result.kt.toPrecision(6))}`);
    expect(md).toContain(NOTICE);
    for (const ref of hole.method.references) expect(md).toContain(ref);
    // The review block stays blank.
    expect(md).toMatch(/\| Reviewer \|\s+\|/);
    expect(md).toMatch(/\| Decision \|\s+\|/);
  });

  test('the governing check is the highest utilisation over the steps', () => {
    const berth = envelopeOf('berthing_energy');
    const stability = envelopeOf('stability_weight');
    const { result } = report({ results: [berth, stability] }).structuredContent;
    const top = stability.result.lateral_utilisation;
    expect(top).toBeGreaterThan(1);
    expect(top).toBeGreaterThan(berth.result.utilisation);
    expect(result.governing).toEqual({ step: 2, tool: 'stability_weight', field: 'lateral_utilisation', utilisation: top });
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    expect(answer).toContain(`Governing check: lateral_utilisation = ${Number(top.toPrecision(6))} in step 2 (stability_weight)`);
    expect(answer).toContain('Overall: 1 reported utilisation(s) exceed 1.0');
  });

  test('a report built from a pipeline_wall_check result states its governing check and overall verdict', () => {
    const wall = envelopeOf('pipeline_wall_check');
    const reply = report({ title: 'Pipeline wall check', results: [wall] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.tools).toEqual(['pipeline_wall_check']);
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    // The highest utilisation names its check, and here it is the workflow's own governing check.
    const k = wall.result.checks.findIndex(row => row.check === wall.result.governing_check);
    const top = wall.result.checks[k].utilisation;
    expect(Math.max(...wall.result.checks.map(row => row.utilisation))).toBe(top);
    expect(answer).toContain(`Governing check: checks[${k}].utilisation = ${Number(top.toPrecision(6))} `
      + `(${wall.result.governing_check}) in step 1 (pipeline_wall_check)`);
    expect(answer).toContain(`Step 1 (pipeline_wall_check): overall = ${wall.result.overall}.`);
  });

  test('a failing pipeline_wall_check result reports overall FAIL in the answer', () => {
    const args = { ...toolNamed('pipeline_wall_check').example, wall_thickness_m: 0.006 };
    const wall = server().call('pipeline_wall_check', args).structuredContent;
    expect(wall.result.overall).toBe('FAIL');
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = result.markdown.split('## Answer')[1].split('## Inputs')[0];
    expect(answer).toContain('Step 1 (pipeline_wall_check): overall = FAIL.');
  });

  test('a workflow result brings the assumptions and validity range of each of its step tools', () => {
    const wall = envelopeOf('pipeline_wall_check');
    expect(wall.assumptions).toContain("Each step's own assumptions are in steps.");
    const { result } = report({ results: [wall] }).structuredContent;
    const section = result.markdown.split('## Assumptions and validity range')[1].split('## Review')[0];
    wall.steps.forEach((step, j) => {
      expect(section).toContain(`### Step 1.${j + 1}: ${step.tool}`);
      for (const line of [...step.assumptions, ...step.validity_range]) expect(section).toContain(`- ${line}`);
    });
    expect(result.html).toContain(`<h3>Step 1.4: ${wall.steps[3].tool}</h3>`);
  });

  test('an edited result number is refused', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const edited = JSON.parse(JSON.stringify(hole));
    edited.result.kt *= 0.9;
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: the review digest does not match/);
    // A digest is not a signature: an edit with a recomputed digest is caught by running the tool again.
    edited.review.digest = resultDigest(edited);
    const forged = report({ results: [edited] });
    expect(forged.isError).toBe(true);
    expect(forged.content[0].text).toMatch(/results\.0: the result of hole_stress_concentration does not match a recomputation/);
  });

  test('an edited input is refused by its input_hash', () => {
    const hole = envelopeOf('hole_stress_concentration');
    const edited = JSON.parse(JSON.stringify(hole));
    edited.inputs.remote_stress_mpa = 50;
    const reply = report({ results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: input_hash does not match/);
  });

  test('the HTML is one page with no external assets or scripts', () => {
    const { result } = report({ results: [envelopeOf('hole_stress_concentration')] }).structuredContent;
    const html = result.html;
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).not.toMatch(/<script|<link|<img|<iframe|\ssrc=|url\(|@import/i);
    expect(html).toContain(NOTICE);
  });

  test('a report is one logged call', () => {
    const entries = [];
    const s = server({ log: entry => entries.push(entry) });
    const hole = envelopeOf('hole_stress_concentration');
    expect(s.call('write_report', { results: [hole] }).isError).toBe(false);
    expect(entries.filter(e => e.event === 'mcp_tool_call').map(e => e.tool)).toEqual(['write_report']);
  });
});

test('workflow report preserves minimum walls and respects strict equality', () => {
  const { call } = server();
  const wall = TOOLS.find(t => t.name === 'pipeline_wall_check');
  for (const args of [wall.example, { ...wall.example, water_depth_m: 360.2840320061017 }]) {
    const result = call(wall.name, args).structuredContent;
    const { markdown } = call('write_report', { results: [result] }).structuredContent.result;
    expect(markdown).toContain(String(result.result.governing_required_wall_thickness_m));
    for (const row of result.result.checks) expect(markdown).toContain(String(row.required_wall_thickness_m));
    if (result.result.overall === 'FAIL') expect(markdown).not.toContain('demand within capacity');
  }
});

describe('the overall line counts only a failing verdict as a failure', () => {
  const { call } = server();
  const answerOf = (name, args) => {
    const step = call(name, args).structuredContent;
    const reply = call('write_report', { results: [step] });
    expect(reply.isError).toBe(false);
    return reply.structuredContent.result.markdown.split('## Answer')[1].split('## Inputs')[0];
  };
  const example = name => toolNamed(name).example;

  test.each([
    ['sn_fatigue_life', { thickness_mm: 5.994 }, 'pass_fail'],
    ['weather_window', { hs_limit_m: 6.006 }, 'pass_fail'],
    ['casing_kick_tolerance', { trip_margin_ppg: 0.0999 }, 'pass_fail'],
  ])('a pass withheld by the unit check (%s) is open, not a failure', (name, change, field) => {
    const answer = answerOf(name, { ...example(name), ...change });
    expect(answer).toContain(`${field} = CHECK_UNITS`);
    expect(answer).not.toContain('not within limits');
    expect(answer).toContain('Overall: no overall pass is given');
  });

  test("riser_viv_screen 'escalate' is open, not a failure", () => {
    const golden = require('./fixtures/mcp-golden/riser_viv_screen.json').cases[0].arguments;
    const answer = answerOf('riser_viv_screen', golden);
    expect(answer).toContain('screening_pass_fail = escalate');
    expect(answer).not.toContain('not within limits');
    expect(answer).toContain('Overall: no overall pass is given');
  });

  test('a declared failing value still fails: text FAIL, and true where the pass is false', () => {
    // pipe_burst declares pass: 'PASS' and no fail value: 100 MPa against its allowable gives utilisation 2.20 and FAIL.
    const burst = answerOf('pipe_burst', {
      ...example('pipe_burst'), net_internal_pressure_mpa: 100, burst_design_factor: 0.9, pressure_type: 'design_pressure',
    });
    expect(burst).toContain('Overall: not within limits: pass_fail = FAIL in step 1 (pipe_burst).');
    // propagating_buckle declares pass: false, so true is the failing value (3000 m is past the arrestor limit).
    const buckle = answerOf('propagating_buckle', { ...example('propagating_buckle'), water_depth_m: 3000 });
    expect(buckle).toContain('Overall: not within limits: depth_exceeds_arrestor_limit = true');
  });
});
