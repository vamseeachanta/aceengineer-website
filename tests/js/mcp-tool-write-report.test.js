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

  const answerOf = md => md.split('## Answer')[1].split('## Inputs')[0];
  const wallCheck = over => {
    const reply = server().call('pipeline_wall_check', { ...toolNamed('pipeline_wall_check').example, ...over });
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };

  test('a report built from a pipeline_wall_check result states its governing check and overall verdict', () => {
    const wall = envelopeOf('pipeline_wall_check');
    const reply = report({ title: 'Pipeline wall check', results: [wall] });
    expect(reply.isError).toBe(false);
    const { result } = reply.structuredContent;
    expect(result.tools).toEqual(['pipeline_wall_check']);
    const answer = answerOf(result.markdown);
    // The workflow's own governing check (thickest required wall); here it also has the highest utilisation.
    expect(wall.result.governing_check).toBe('specific_gravity');
    expect(answer).toContain('Governing check: specific_gravity in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + `(governing_required_wall_thickness_m = ${String(wall.result.governing_required_wall_thickness_m)} m), as that step defines it.`);
    expect(answer).toContain('Highest utilisation: checks[3].utilisation = 0.873918 (specific_gravity) in step 1 (pipeline_wall_check)');
    expect(answer).toContain(`Step 1 (pipeline_wall_check): overall = ${wall.result.overall}.`);
  });

  // Required walls by hand (API RP 1111 p_p = 24 SMYS (t/D)^2.4, limit 0.80 p_p = 1025 x 9.81 x h; SG = 1 from the
  // steel, 900 kg/m3 coating 3 mm thick and 1025 kg/m3 water areas on D = 0.32385 m): buckle 9.937965 mm at 200 m and
  // 11.767083 mm at 300 m; specific gravity 10.992897 mm at any depth.
  test('a failing workflow names the check that needs the thickest wall, not the highest utilisation', () => {
    const wall = wallCheck({ wall_thickness_m: 0.006 });
    expect(wall.result.overall).toBe('FAIL');
    expect(wall.result.governing_check).toBe('specific_gravity');
    expect(wall.result.governing_required_wall_thickness_m * 1000).toBeCloseTo(10.992897, 5);
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Governing check: specific_gravity in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + `(governing_required_wall_thickness_m = ${String(wall.result.governing_required_wall_thickness_m)} m), as that step defines it.`);
    expect(answer).toContain('Highest utilisation: checks[2].utilisation = 3.357 (propagating_buckle) in step 1 (pipeline_wall_check)');
    expect(answer).not.toContain('Governing check: checks[');
    expect(answer).toContain('Step 1 (pipeline_wall_check): overall = FAIL.');
    expect(result.html).toContain('<li>Governing check: specific_gravity in step 1 (pipeline_wall_check)');
    expect(result.html).not.toContain('<li>Governing check: checks[');
    expect(result.governing).toEqual({ step: 1, tool: 'pipeline_wall_check', field: 'governing_check', check: 'specific_gravity',
      required_wall_thickness_m: wall.result.governing_required_wall_thickness_m });
    expect(result.highest_utilisation).toEqual({ step: 1, tool: 'pipeline_wall_check', field: 'checks[2].utilisation',
      utilisation: wall.result.checks[2].utilisation, check: 'propagating_buckle' });
  });

  test('a passing workflow at 300 m names propagating buckle as governing although specific gravity has the highest utilisation', () => {
    const wall = wallCheck({ water_depth_m: 300 });
    expect(wall.result.overall).toBe('PASS');
    expect(wall.result.governing_check).toBe('propagating_buckle');
    expect(wall.result.governing_required_wall_thickness_m * 1000).toBeCloseTo(11.767083, 5);
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Governing check: propagating_buckle in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + `(governing_required_wall_thickness_m = ${String(wall.result.governing_required_wall_thickness_m)} m), as that step defines it.`);
    expect(answer).toContain('Highest utilisation: checks[3].utilisation = 0.873918 (specific_gravity)');
    expect(result.html).toContain('<li>Governing check: propagating_buckle in step 1');
    expect(result.governing.check).toBe('propagating_buckle');
    expect(result.highest_utilisation.check).toBe('specific_gravity');
  });

  test('two workflow steps each name their own governing check and no single one is named across them', () => {
    const { result } = report({ results: [wallCheck({}), wallCheck({ water_depth_m: 300 })] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Step 1 (pipeline_wall_check) governing check: specific_gravity');
    expect(answer).toContain('Step 2 (pipeline_wall_check) governing check: propagating_buckle');
    expect(answer).not.toContain('Governing check:');
    expect(answer).toContain('2 steps state their own governing check');
    expect(result.governing).toBeNull();
    expect(result.highest_utilisation).toMatchObject({ step: 1, check: 'specific_gravity' });
  });

  test('a workflow step does not take over governing from a failing step of another tool', () => {
    const stability = envelopeOf('stability_weight');
    expect(stability.result.lateral_utilisation).toBeGreaterThan(1);
    const { result } = report({ results: [stability, wallCheck({})] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(result.governing).toBeNull();
    expect(result.highest_utilisation).toMatchObject({ step: 1, tool: 'stability_weight', field: 'lateral_utilisation' });
    // The first line is the failing step's utilisation, not the passing workflow's check.
    expect(answer.trim().split('\n')[0]).toBe(`- Highest utilisation: lateral_utilisation = ${Number(stability.result.lateral_utilisation.toPrecision(6))} `
      + 'in step 1 (stability_weight), the highest of 6 utilisations reported.');
    expect(answer).not.toContain('Governing check:');
    expect(answer).toContain('Step 2 (pipeline_wall_check) governing check: specific_gravity');
    expect(answer).toContain('no single governing check is named across the steps');
    // The workflow verdict does not hide the other step's utilisation above 1.0.
    expect(answer).toContain('Overall: 1 reported utilisation(s) exceed 1.0');
  });

  test('a workflow step next to a passing plain tool still names no single governing check', () => {
    const berth = envelopeOf('berthing_energy');
    expect(berth.result.utilisation).toBeLessThanOrEqual(1);
    const { result } = report({ results: [wallCheck({}), berth] }).structuredContent;
    expect(result.governing).toBeNull();
    expect(answerOf(result.markdown)).not.toContain('demand within capacity');
  });

  // 261 m: buckle wall 0.0111037... m by hand, so a wall rounded to six figures (0.0111037) fails the buckle check.
  test('the governing required wall is printed unrounded, so the printed wall passes the check', () => {
    const wall = wallCheck({ water_depth_m: 261 });
    expect(wall.result.governing_check).toBe('propagating_buckle');
    const need = wall.result.governing_required_wall_thickness_m;
    expect(need * 1000).toBeCloseTo(11.10372, 4);
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain(`(governing_required_wall_thickness_m = ${String(need)} m)`);
    expect(answer).not.toContain('= 0.0111037 m)');
    const printed = Number(answer.match(/governing_required_wall_thickness_m = ([0-9.e-]+) m/)[1]);
    expect(wallCheck({ water_depth_m: 261, wall_thickness_m: printed }).result.overall).toBe('PASS');
    expect(wallCheck({ water_depth_m: 261, wall_thickness_m: 0.0111037 }).result.overall).toBe('FAIL');
  });

  test('a workflow check met at no wall is named as governing with that reason', () => {
    // Steel at 500 kg/m3, no coating, empty: SG = 500 (D^2 - (D - 2t)^2) / (1025 D^2) < 1 at every wall;
    // at t = 0.0127 m, 1 / SG = 13.602168 by hand.
    const wall = wallCheck({ steel_density_kg_m3: 500, coating_thickness_m: 0 });
    expect(wall.result.governing_required_wall_thickness_m).toBeNull();
    const { result } = report({ results: [wall] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).toContain('Governing check: specific_gravity in step 1 (pipeline_wall_check), the check that needs the thickest wall '
      + '(not met at any wall within the tool limits), as that step defines it.');
    expect(answer).toContain('Highest utilisation: checks[3].utilisation = 13.6022 (specific_gravity)');
    expect(result.governing).toMatchObject({ check: 'specific_gravity', required_wall_thickness_m: null });
  });

  // Input domain of write_report (checked by validate.js against inputSchema, then by checked()): results is a list of
  // 1 to 8 objects with tool and input_hash texts of the given patterns and inputs and result objects, unchanged;
  // title and project are texts of at most 120 and 80 characters. Arguments arrive as JSON, so a NaN token is
  // malformed JSON and 1e400 reads as Infinity; neither reaches the report.
  test('write_report refuses every out-of-domain value of each input', () => {
    const { handle } = server();
    const wall = wallCheck({});
    const raw = args => {
      const body = `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"write_report","arguments":${args}}}`;
      const reply = handle({ method: 'POST', headers: { 'content-type': 'application/json' }, body });
      return reply.body ? JSON.parse(reply.body) : null;
    };
    const refused = reply => (reply.error !== undefined) || reply.result.isError === true;
    const item = JSON.stringify(wall);
    const bad = ['true', 'false', 'null', 'NaN', '1e400', '-0', '7', '"abc"', '""', '"2026-12-26T00:00:00Z"', '[]', '{}'];
    const withItem = (key, v) => `{"results":[${item.slice(0, -1)},${JSON.stringify(key)}:${v}}]}`;
    for (const v of bad) {
      if (v !== '[]') expect(refused(raw(`{"results":${v}}`))).toBe(true);
      expect(refused(raw(`{"results":[${v}]}`))).toBe(true);
      for (const key of ['tool', 'input_hash', 'inputs', 'result']) expect(refused(raw(withItem(key, v)))).toBe(true);
      if (!v.startsWith('"')) {
        expect(refused(raw(`{"results":[${item}],"title":${v}}`))).toBe(true);
        expect(refused(raw(`{"results":[${item}],"project":${v}}`))).toBe(true);
      }
    }
    expect(refused(raw(`{"results":[${item}],"title":${JSON.stringify('x'.repeat(121))}}`))).toBe(true);
    expect(refused(raw(`{"results":[${item}],"project":${JSON.stringify('x'.repeat(81))}}`))).toBe(true);
    // A fully missing field, and a whole checks column removed from the workflow result.
    for (const key of ['tool', 'input_hash', 'inputs', 'result']) {
      const { [key]: dropped, ...rest } = wall;
      expect(refused(raw(JSON.stringify({ results: [rest] })))).toBe(true);
    }
    const noColumn = JSON.parse(item);
    noColumn.result.checks.forEach(row => { delete row.required_wall_thickness_m; });
    expect(refused(raw(JSON.stringify({ results: [noColumn] })))).toBe(true);
    const otherGoverning = JSON.parse(item);
    otherGoverning.result.governing_check = 'propagating_buckle';
    expect(refused(raw(JSON.stringify({ results: [otherGoverning] })))).toBe(true);
    // The same item unchanged is accepted, so the refusals above come from the values given.
    expect(refused(raw(`{"results":[${item}],"title":"2026-12-26","project":"09:30"}`))).toBe(false);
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
