/**
 * write_report: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The step results come from live calls of other Deckhand tools in the same server, never from this tool.
 */
const { server, TOOLS, NOTICE, golden } = require('./mcp-tools/_helpers');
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
    // stability_weight also fails its own is_stable flag, which the answer names first.
    expect(answer.trim().split('\n')[0]).toBe('- FAILED: step 2 (stability_weight): is_stable = false; it passes at true.');
    expect(answer).toContain('Overall: not met. 1 pass/fail flag(s) failed, listed first; 1 reported utilisation(s) exceed 1.0');
    expect(result.verdict).toBe('not met');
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
    expect(answer).toMatch(/^\n*- FAILED: step 1 \(pipeline_wall_check\): checks\[0\]\.pass_fail = FAIL\./);
    expect(answer).toContain('- FAILED: step 1 (pipeline_wall_check): overall = FAIL; it passes at PASS.');
  });

  test('a workflow result brings the assumptions and validity range of each of its step tools', () => {
    const wall = envelopeOf('pipeline_wall_check');
    expect(wall.assumptions).toContain("Each step's own assumptions are in steps.");
    const { result } = report({ results: [wall], include_html: true }).structuredContent;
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
    const { result } = report({ results: [envelopeOf('hole_stress_concentration')], include_html: true }).structuredContent;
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

// The simulated test after PR #925: a report said "every reported utilisation is at or below 1.0" while its own
// propagating_buckle step showed the pipe at 1,500 m beyond the transition depth (external / propagating 1.04).
describe('write_report never gives an all-clear over a failed flag', () => {
  // One handler per call: these tests make more calls than the rate limit of one handler allows.
  const call = (name, args) => server().call(name, args);
  const run = (name, args) => {
    const reply = call(name, args);
    if (reply.isError) throw new Error(reply.content[0].text);
    return reply.structuredContent;
  };
  const answerOf = markdown => markdown.split('## Answer')[1].split('## Inputs')[0];
  const ALL_CLEAR = /every reported utilisation is at or below 1\.0|every pass\/fail flag passed/;
  // X65, 12.75 in OD with a wall chosen so that 1,500 m is 4 % beyond the transition depth.
  const deepPipe = { outside_diameter_m: 0.32385, wall_thickness_m: 0.0206, smys_mpa: 448.16, water_depth_m: 1500 };

  test('a propagating buckle beyond its transition depth heads the answer, and no all-clear is given', () => {
    const berth = run('berthing_energy', toolNamed('berthing_energy').example);
    expect(berth.result.utilisation).toBeLessThanOrEqual(1);
    const buckle = run('propagating_buckle', deepPipe);
    expect(buckle.result.external_to_propagating_ratio).toBeGreaterThan(1);
    expect(buckle.result.external_to_propagating_ratio).toBeLessThan(1.1);
    const { result } = call('write_report', { results: [berth, buckle] }).structuredContent;
    const answer = answerOf(result.markdown);
    expect(answer).not.toMatch(ALL_CLEAR);
    expect(answer.trim().split('\n').slice(0, 2)).toEqual([
      '- FAILED: step 2 (propagating_buckle): depth_exceeds_arrestor_limit = true; it passes at false.',
      '- FAILED: step 2 (propagating_buckle): depth_exceeds_transition = true; it passes at false.',
    ]);
    expect(answer).toContain('Overall: not met. 2 pass/fail flag(s) failed, listed first.');
    expect(result.verdict).toBe('not met');
    expect(result.failed_flags.map(f => f.field)).toEqual(['depth_exceeds_arrestor_limit', 'depth_exceeds_transition']);
  });

  test('every golden case of every tool with a failed declared flag gives no all-clear and names the flag first', () => {
    const covered = new Set();
    const withFlags = TOOLS.filter(t => (t.verdicts || []).length && t.name !== 'write_report');
    for (const tool of withFlags) {
      for (const c of golden.cases.filter(g => g.tool === tool.name && g.outcome)) {
        const envelope = run(tool.name, c.arguments);
        // Failed as the tool declares it: a held value other than the pass value, a withheld verdict excepted.
        const failed = tool.verdicts.filter(v => {
          const value = envelope.result[v.field];
          return value !== undefined && value !== null && value !== 'CHECK_UNITS' && value !== v.pass
            && (typeof v.pass === 'boolean' || v.fail === value || /fail|exceed/i.test(value));
        });
        if (!failed.length) continue;
        covered.add(tool.name);
        const reply = call('write_report', { results: [envelope] });
        expect([tool.name, c.label, reply.isError]).toEqual([tool.name, c.label, false]);
        const { result } = reply.structuredContent;
        const answer = answerOf(result.markdown);
        expect([tool.name, c.label, ALL_CLEAR.test(answer)]).toEqual([tool.name, c.label, false]);
        expect([tool.name, c.label, result.verdict]).toEqual([tool.name, c.label, 'not met']);
        const first = answer.trim().split('\n')[0];
        expect([tool.name, c.label, first.startsWith(`- FAILED: step 1 (${tool.name}): `)]).toEqual([tool.name, c.label, true]);
        for (const v of failed) expect(answer).toContain(`(${tool.name}): ${v.field} = `);
      }
    }
    // Most tools with flags have a failing golden case; this keeps the cover from shrinking unseen.
    expect(covered.size).toBeGreaterThanOrEqual(12);
  });

  test('no golden case of any tool gets an all-clear while a result field reads fail or exceeds', () => {
    const failing = (value, key = '') => {
      if (Array.isArray(value)) return value.flatMap((v, i) => failing(v, `${key}[${i}]`));
      if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => failing(v, key ? `${key}.${k}` : k));
      return typeof value === 'string' && /^(fail|exceeds)/i.test(value) ? [key] : [];
    };
    let checked = 0;
    const tooDeep = new Set();
    for (const c of golden.cases.filter(g => g.outcome && g.tool !== 'write_report')) {
      const envelope = run(c.tool, c.arguments);
      const reply = call('write_report', { results: [envelope] });
      // A result nested deeper than the JSON-RPC limit of 10 levels cannot be sent back as a step (cost_scope_crosscheck).
      if (!reply) { tooDeep.add(c.tool); continue; }
      if (reply.isError) continue; // a result that is not a report step (none today)
      const { result } = reply.structuredContent;
      const fields = failing(envelope.result);
      if (!fields.length) continue;
      checked += 1;
      expect([c.tool, c.label, fields, result.verdict]).toEqual([c.tool, c.label, fields, 'not met']);
      expect([c.tool, c.label, ALL_CLEAR.test(answerOf(result.markdown))]).toEqual([c.tool, c.label, false]);
    }
    expect(checked).toBeGreaterThanOrEqual(20);
    expect([...tooDeep]).toEqual(['cost_scope_crosscheck']);
  });

  test('undeclared flags: a status of fail or a false rating_satisfied is a failed flag', () => {
    const cover = golden.cases.find(g => g.tool === 'buried_pipe_cover_screen' && g.outcome
      && JSON.stringify(g.outcome.result).includes('"status":"fail"'));
    const { result } = call('write_report', { results: [run(cover.tool, cover.arguments)] }).structuredContent;
    expect(result.verdict).toBe('not met');
    expect(answerOf(result.markdown).trim().split('\n')[0]).toMatch(/^- FAILED: step 1 \(buried_pipe_cover_screen\): [\w.]*status = fail\.$/);
    const fault = golden.cases.find(g => g.tool === 'fault_current_point_to_point' && g.outcome && g.outcome.result.rating_satisfied === false);
    const r2 = call('write_report', { results: [run(fault.tool, fault.arguments)] }).structuredContent.result;
    expect(r2.failed_flags).toEqual([{ step: 1, tool: 'fault_current_point_to_point', field: 'rating_satisfied', value: false }]);
  });

  test('a verdict that is neither pass nor fail gives not established, not an all-clear', () => {
    const viv = run('riser_viv_screen', toolNamed('riser_viv_screen').example);
    const { result } = call('write_report', { results: [viv] }).structuredContent;
    if (viv.result.screening_pass_fail === 'pass') {
      expect(result.verdict).toBe('met');
    } else {
      expect(['not met', 'not established']).toContain(result.verdict);
      expect(answerOf(result.markdown)).not.toMatch(ALL_CLEAR);
    }
    const noDepth = run('propagating_buckle', { ...deepPipe, water_depth_m: undefined });
    const plain = call('write_report', { results: [run('berthing_energy', toolNamed('berthing_energy').example), noDepth] });
    const { result: r2 } = plain.structuredContent;
    expect(r2.verdict).toBe('not established');
    expect(answerOf(r2.markdown)).toContain('step 2 (propagating_buckle) reports none of its pass/fail flags');
    expect(answerOf(r2.markdown)).not.toMatch(ALL_CLEAR);
  });

  test('an all-clear needs every utilisation at or below 1.0 and every flag passed', () => {
    const shallow = run('propagating_buckle', { ...deepPipe, water_depth_m: 100 });
    expect(shallow.result.depth_exceeds_transition).toBe(false);
    const { result } = call('write_report', { results: [run('berthing_energy', toolNamed('berthing_energy').example), shallow] }).structuredContent;
    expect(result.verdict).toBe('met');
    expect(answerOf(result.markdown)).toContain('Overall: every reported utilisation is at or below 1.0 and every pass/fail flag passed');
  });

  test('a status_aft of not established (tug_push_alongside) gives not established, not an all-clear', () => {
    const pull = golden.cases.find(g => g.tool === 'tug_push_alongside' && g.outcome && g.outcome.result.status_aft === 'not established');
    const envelope = run(pull.tool, pull.arguments);
    expect([envelope.result.status_forward, envelope.result.status_aft, envelope.result.utilisation_aft]).toEqual(['pass', 'not established', null]);
    const { result } = call('write_report', { results: [envelope] }).structuredContent;
    expect(result.verdict).toBe('not established');
    expect(answerOf(result.markdown)).not.toMatch(ALL_CLEAR);
    expect(answerOf(result.markdown)).toContain('status_aft');
    // sized (no tug count given) describes the result and is no verdict: the example stays met on its utilisations.
    const sized = run('tug_push_alongside', toolNamed('tug_push_alongside').example);
    expect([sized.result.status_forward, sized.result.status_aft]).toEqual(['sized', 'sized']);
    expect(call('write_report', { results: [sized] }).structuredContent.result.verdict).toBe('met');
  });

  test('a declared redundancy that fails (critical_power_capacity_screen) gives not met while utilisation is below 1.0', () => {
    const cases = [
      // [inputs, utilisation in normal operation, declared shortfall kW by hand, verdict]
      [{ design_it_load_kw: 1500, topology: 'N+1', path_ratings_kw: [475, 475, 475, 475] }, 1500 / 1900, 1500 - 3 * 475, 'not met'],
      [{ design_it_load_kw: 1000, topology: '2N', path_ratings_kw: [900, 900] }, 500 / 900, 1000 - 900, 'not met'],
      [{ design_it_load_kw: 1000, topology: 'N+3', path_ratings_kw: [400, 400, 400, 400] }, 1000 / 1600, 1000 - 400, 'not met'],
      [{ design_it_load_kw: 950, topology: 'N+1', path_ratings_kw: [1000, 300, 300, 300] }, 950 / 1900, 950 - 900, 'not met'],
      // N declares no redundancy: not fault tolerant, but met.
      [{ design_it_load_kw: 900, topology: 'N', path_ratings_kw: [500, 450] }, 900 / 950, 0, 'met'],
      [{ design_it_load_kw: 1350, topology: 'N+1', path_ratings_kw: [475, 475, 475, 475] }, 1350 / 1900, 0, 'met'],
    ];
    for (const [args, util, short, verdict] of cases) {
      const envelope = run('critical_power_capacity_screen', args);
      expect(envelope.result.utilisation).toBeCloseTo(util, 12);
      expect(envelope.result.utilisation).toBeLessThan(1);
      expect(envelope.result.declared_redundancy_shortfall_kw).toBeCloseTo(short, 9);
      expect(envelope.result.declared_redundancy_met).toBe(short === 0);
      const { result } = call('write_report', { results: [envelope] }).structuredContent;
      expect([args, result.verdict]).toEqual([args, verdict]);
      if (verdict === 'not met') {
        expect(answerOf(result.markdown).trim().split('\n')[0])
          .toBe('- FAILED: step 1 (critical_power_capacity_screen): declared_redundancy_met = false; it passes at true.');
      }
    }
  });
});

describe('write_report takes an unchanged result sent without its warnings', () => {
  const { call } = server();
  const buckle = () => call('propagating_buckle', { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, water_depth_m: 600 }).structuredContent;

  test('the warnings of the recomputation are used, and the report says so', () => {
    const full = buckle();
    expect(full.warnings.length).toBeGreaterThan(0);
    const { warnings, ...sent } = full;
    const reply = call('write_report', { results: [sent] });
    expect(reply.isError).toBe(false);
    const { result, warnings: notes } = reply.structuredContent;
    for (const w of full.warnings) expect(result.markdown).toContain(`- ${w}`);
    expect(result.markdown).toContain('Step 1 (propagating_buckle) was sent with its warnings left out; the result matched the recomputation');
    expect(notes).toEqual([expect.stringMatching(/^Step 1 \(propagating_buckle\): warnings sent left out; /)]);
    // Changed warnings are replaced too; the result itself is what is checked.
    const changed = call('write_report', { results: [{ ...full, warnings: [] }] }).structuredContent;
    expect(changed.result.markdown).toContain('was sent with its warnings changed');
  });

  test('a changed result is still refused when its warnings are left out', () => {
    const { warnings, ...sent } = buckle();
    const edited = { ...sent, result: { ...sent.result, depth_exceeds_transition: false } };
    delete edited.review;
    const reply = call('write_report', { results: [edited] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/results\.0: the result of propagating_buckle does not match a recomputation/);
  });
});

describe('write_report reply size', () => {
  const { call } = server();

  test('the reply text is the Markdown; HTML comes only with include_html', () => {
    const steps = ['hole_stress_concentration', 'berthing_energy', 'pipeline_wall_check']
      .map(name => call(name, toolNamed(name).example).structuredContent);
    const plain = call('write_report', { results: steps });
    expect(plain.isError).toBe(false);
    const { result } = plain.structuredContent;
    expect(result.html).toBeUndefined();
    expect(plain.content[0].text.startsWith(result.markdown)).toBe(true);
    expect(plain.content[0].text).toMatch(/\n---\nverdict: \w[\w ]*; input_hash sha256:[0-9a-f]{64}\. /);
    expect(plain.content[0].text.length).toBeLessThan(result.markdown.length + 300);
    const withHtml = call('write_report', { results: steps, include_html: true });
    expect(withHtml.structuredContent.result.html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(withHtml.structuredContent.result.markdown).toBe(result.markdown);
  });
});
