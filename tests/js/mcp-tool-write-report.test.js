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
