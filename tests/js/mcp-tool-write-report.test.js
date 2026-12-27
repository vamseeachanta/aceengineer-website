/**
 * write_report: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * The step results come from live calls of other Deckhand tools in the same server, never from this tool.
 */
const { server, TOOLS, NOTICE } = require('./mcp-tools/_helpers');
const { resultDigest } = require('../../mcp-server/digest');

const toolNamed = name => TOOLS.find(t => t.name === name);

describe('write_report', () => {
  const { call } = server();
  const envelopeOf = (name, changes = {}) => {
    const reply = server().call(name, { ...toolNamed(name).example, ...changes });
    expect(reply.isError).toBe(false);
    return reply.structuredContent;
  };
  const report = args => call('write_report', args);

  const answers = results => {
    const { markdown, html } = report({ results }).structuredContent.result;
    return [markdown.split('## Answer')[1].split('## Inputs')[0], html.split('<h2>Answer</h2>')[1].split('<h2>Inputs</h2>')[0]];
  };

  test('a failed download check overrides a water utilisation of 0.5', () => {
    const cover = envelopeOf('buried_pipe_cover_screen', { required_download_n_per_m: 10000 });
    expect(cover.result.download.margin_n_per_m).toBeCloseTo(-1408.573, 3);
    for (const answer of answers([cover])) {
      expect(answer).toContain('download.status = fail');
      expect(answer).toContain('sinking.status = not established');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('both buckle limits fail even without a numeric utilisation', () => {
    const buckle = envelopeOf('propagating_buckle');
    for (const answer of answers([buckle])) {
      expect(answer).toContain('depth_exceeds_arrestor_limit = true');
      expect(answer).toContain('depth_exceeds_transition = true');
      expect(answer).not.toContain('No step reports');
    }
    for (const answer of answers([envelopeOf('berthing_energy'), buckle])) {
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a withheld stability verdict stays withheld below unity', () => {
    const stability = envelopeOf('stability_weight', { horizontal_peak_n_per_m: 1, lift_peak_n_per_m: 100 });
    expect(stability.result.is_stable).toBeNull();
    for (const answer of answers([stability])) {
      expect(answer).toContain('is_stable = null');
      expect(answer).toMatch(/withheld.*units/i);
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('false is a pass for the buckle exceedance flags', () => {
    const buckle = envelopeOf('propagating_buckle', { water_depth_m: 100 });
    for (const answer of answers([buckle, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('depth_exceeds_arrestor_limit = false');
      expect(answer).toContain('demand within capacity');
    }
  });

  test('a string verdict awaiting unit confirmation blocks a favourable answer', () => {
    const pipe = envelopeOf('pipe_combined_loading', { internal_pressure_mpa: 60, external_pressure_mpa: 50 });
    for (const answer of answers([pipe])) {
      expect(answer).toContain('pass_fail = CHECK_UNITS');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test('a failed verdict with supplied factors survives a pass with the default factors', () => {
    const tool = toolNamed('pipe_pressure_containment_dnv');
    const ours = tool.codeValues.ours(tool.example);
    const values = tool.codeValues.fields.filter(f => !f.when || f.when(tool.example))
      .map(({ field, unit }) => ({ field, unit, value: field === 'gamma_m' ? 1.2 : ours[field] }));
    const pipe = envelopeOf(tool.name, { design_pressure_mpa: 30, code_values: { standard: 'Example', edition: '2030', clause: '1.2', values } });
    for (const answer of answers([pipe, envelopeOf('berthing_energy')])) {
      expect(answer).toContain('with_supplied_values.design_pressure_within_maop = false');
      expect(answer).toContain('with_our_values.design_pressure_within_maop = true');
      expect(answer).not.toContain('demand within capacity');
    }
  });

  test.each([
    ['spudcan_clay_crust_punch_through', {}, 'Peak loads for N = 6.34 and N = 6.05', 'spread_ratio: 1.02886'],
    ['spudcan_clay_crust_punch_through', { soft_gradient_kpa_m: 1 }, 'N = 6.34 only', 'spread_ratio: 1'],
    ['line_pressure_drop', {}, 'Swamee-Jain and Colebrook-White', 'swamee_jain_spread_percent: 0.57107'],
    ['line_pressure_drop', { flow_m3_h: 0.1 }, 'Both friction factors use 64/Re', 'swamee_jain_spread_percent: 0'],
  ])('%s identifies the basis of the spread with %j', (name, changes, basis, spread) => {
    const { markdown, html } = report({ results: [envelopeOf(name, changes)] }).structuredContent.result;
    for (const text of [markdown, html]) {
      expect(text).not.toContain('Spread between codes');
      expect(text).toContain(basis);
      expect(text).toContain(spread);
    }
  });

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
