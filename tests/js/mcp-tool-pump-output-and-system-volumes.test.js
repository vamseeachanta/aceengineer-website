'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { checkCase } = require('../../scripts/mcp-live-check');
const { resultDigest } = require('../../mcp-server/digest');
const { server: released } = require('./mcp-tools/_helpers');
const { server, toolNamed, golden, ROOT, NOTICE } = require('./mcp-tools/_draft')();
const { tool: name, cases } = require('./fixtures/mcp-golden/drafts/pump_output_and_system_volumes.json');
const { digitalmodel } = require('../parity/mcp-parity/drafts/pump_output_and_system_volumes.json');
const { field } = cases[0].arguments;
const { si } = cases[1].arguments;
const { post, call, handle } = server();

test('only an opted-in server exposes the draft and its unit-labelled inputs', () => {
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  expect(released().post(list).json.result.tools.some(t => t.name === name)).toBe(false);
  const hidden = released().post({ ...list, method: 'tools/call', params: { name, arguments: { field } } });
  expect(hidden.json.error.message).toMatch(/Unknown tool/);
  const tool = post(list).json.result.tools.find(t => t.name === name);
  expect(tool.annotations.readOnlyHint).toBe(true);
  expect(tool.inputSchema).toMatchObject({ minProperties: 1, maxProperties: 1, additionalProperties: false });
  for (const [system, diameter, length, volume] of [['field', 'in', 'ft', 'bbl'], ['si', 'mm', 'm', 'm³']]) {
    const group = tool.inputSchema.properties[system];
    expect(group.required).toEqual(expect.arrayContaining(['spm', 'sections', 'surface_volume']));
    const { pump, sections, surface_volume, volume_per_stroke, spm } = group.properties;
    expect(spm.title).toContain('[strokes/min]');
    expect(surface_volume.title).toContain('[' + volume + ']');
    expect(volume_per_stroke.title).toContain('[' + volume + '/stroke]');
    expect(sections.items.properties.length.title).toContain('[' + length + ']');
    for (const key of ['liner', 'rod_diameter', 'stroke']) expect(pump.properties[key].title).toContain('[' + diameter + ']');
    for (const key of ['hole_diameter', 'pipe_od', 'pipe_id']) {
      expect(sections.items.properties[key].title).toContain('[' + diameter + ']');
    }
  }
  expect(golden.cases.filter(c => c.tool === name)).toHaveLength(cases.length);
  expect(toolNamed(name).example).toEqual({ field });
});

test.each(cases)('$label matches independent hand calculations through tools/call', c => {
  const reply = call(name, c.arguments);
  expect(checkCase(reply, c)).toEqual([]);
  const out = reply.structuredContent;
  expect(JSON.parse(reply.content[0].text)).toEqual(out);
  expect(out.notice).toBe(NOTICE);
  expect(out.review.status).toBe('provisional');
  expect(out.review.digest).toBe(resultDigest(out));
  expect(out.inputs).toEqual(c.arguments);
  expect(out.sensitivity).toMatch(/^Sensitivity: [^\r\n]+$/);
  expect(reply.content.at(-1).text).toContain('report reference ' + out.review.digest.slice(7, 19));
  expect(out.method.citations.map(citation => 'digitalmodel.' + citation.section)).toEqual(out.code.ported_from.functions);
  for (const citation of out.method.citations) expect(citation.revision).toBe(digitalmodel.commit);
  expect(out.method.description).toContain(c.arguments.si ? '1000' : '42');
  expect(out.assumptions.join(' ')).toContain(out.result.volume_per_stroke_unit);
  expect(out.validity_range.join(' ')).toContain('pipe OD');
  expect(out.result.section_capacities).toHaveLength((c.arguments.field || c.arguments.si).sections.length);
});

test('a field duplex retains swept delivery while stopped and an SI triplex can be ideal', () => {
  const stopped = call(name, { field: { ...field, spm: 0, pump: { ...field.pump, kind: 'duplex', rod_diameter: 2 } } }).structuredContent;
  // Two pairs of 9π and 8π in², 12 in stroke, 0.9 efficiency.
  expect(stopped.result.volume_per_stroke).toBeCloseTo(367.2 * Math.PI / 9702, 14);
  expect(stopped.result.flow_rate).toBe(0);
  expect(stopped.warnings.join(' ')).toMatch(/Circulation time is not established/);
  const triplex = { kind: 'triplex', liner: 200, stroke: 300, efficiency: 1 };
  const ideal = call(name, { si: { ...si, pump: triplex } }).structuredContent.result;
  // 3 × 0.01π m² × 0.3 m = 0.009π m³. At 50 strokes/min this gives 450π L/min.
  expect(ideal.volume_per_stroke).toBeCloseTo(0.009 * Math.PI, 14);
  expect(ideal.flow_rate).toBeCloseTo(450 * Math.PI, 10);
});

test.each([
  ['field', field, 1800 * 3 / 291.6, 9300 * 3 / 291.6],
  ['si', si, 0.16 / 0.0084, 0.95 / 0.0084],
])('%s results feed circulation without surface volume or a second efficiency correction', (units, a, down, up) => {
  const { pipe_volume, annular_volume, volume_per_stroke } = call(name, { [units]: a }).structuredContent.result;
  const result = call('circulation_time_and_ecd', {
    [units]: { pipe_volume, annular_volume, volume_per_stroke, spm: a.spm,
      return_line_volume: 0, mud_weight: units === 'si' ? 1000 : 10, tvd: 100, annular_pressure_loss: 0 },
  }).structuredContent.result;
  expect(result.surface_to_bit_strokes).toBeCloseTo(down, 10);
  expect(result.bottoms_up_strokes).toBeCloseTo(up, 10);
});

const changePump = pump => ({ field: { ...field, pump: { ...field.pump, ...pump } } });
const changeRow = row => ({ si: { ...si, sections: [si.sections[0], { ...si.sections[0], ...row }] } });
test.each([
  [{}, /exactly one/],
  [{ field, si }, /exactly one/],
  [{ field: { ...field, liner_mm: 152.4 } }, /unknown field/],
  [{ field: { ...field, pump: undefined } }, /pump.*volume_per_stroke/],
  [{ field: { ...field, volume_per_stroke: 0.1 } }, /pump.*volume_per_stroke/],
  [{ si: { ...si, pump: undefined, volume_per_stroke: 0 } }, /greater than 0 m³\/stroke/],
  [changePump({ kind: 'single' }), /kind.*one of/],
  [changePump({ liner: 0 }), /liner.*greater than 0 in/],
  [changePump({ stroke: -1 }), /stroke.*greater than 0 in/],
  [changePump({ efficiency: undefined }), /efficiency.*required/],
  [changePump({ efficiency: true }), /efficiency.*number/],
  [changePump({ efficiency: 0 }), /efficiency.*greater than 0/],
  [changePump({ efficiency: 90 }), /efficiency.*at most 1/],
  [changePump({ efficiency: 1 + Number.EPSILON }), /efficiency/],
  [changePump({ rod_diameter: 1 }), /rod_diameter.*duplex/],
  [changePump({ kind: 'duplex' }), /duplex.*rod_diameter/],
  [changePump({ kind: 'duplex', rod_diameter: 0 }), /rod_diameter.*greater than 0/],
  [changePump({ kind: 'duplex', rod_diameter: 6 }), /rod_diameter.*liner/],
  [{ field: { ...field, spm: -1 } }, /spm.*at least 0/],
  [{ field: { ...field, surface_volume: undefined } }, /surface_volume.*required/],
  [{ si: { ...si, surface_volume: -1 } }, /surface_volume.*at least 0 m³/],
  [{ field: { ...field, sections: [] } }, /sections.*at least 1/],
  [changeRow({ length: 0 }), /length.*greater than 0 m/],
  [changeRow({ pipe_id: 0 }), /pipe_id.*greater than 0 mm/],
  [changeRow({ pipe_id: 100 }), /sections.1.*pipe_id.*pipe_od/],
  [changeRow({ hole_diameter: 100 }), /sections.1.*pipe_od.*hole_diameter/],
  [changeRow({ washout_factor: undefined }), /washout_factor.*required/],
  [changeRow({ washout_factor: 1 - Number.EPSILON }), /washout_factor/],
  [changeRow({ washout_factor: 0.5 }), /washout_factor.*at least 1/],
  [changeRow({ pipe_od_in: 5 }), /unknown field/],
  [changeRow({ length: '100' }), /length.*number/],
  [changePump({ liner: Number.MAX_VALUE }), /numeric range/],
  [changePump({ stroke: Number.MIN_VALUE }), /numeric range/],
  [changeRow({ hole_diameter: Number.MAX_VALUE }), /numeric range/],
  [{ si: { ...si, spm: Number.MAX_VALUE } }, /numeric range/],
])('refuses %j without a partial result or report', (args, problem) => {
  const reply = call(name, args);
  expect(reply.isError).toBe(true);
  expect(reply.content).toHaveLength(1);
  expect(reply.content[0].text).toMatch(problem);
  expect(reply.structuredContent).toBeUndefined();
});

test('a nonfinite diameter is refused at the JSON boundary', () => {
  const message = { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { si } } };
  const reply = handle({
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message).replace('"pipe_id":80', '"pipe_id":1e999'),
  });
  expect(JSON.parse(reply.body).result.content[0].text).toMatch(/si\.sections\.0\.pipe_id: must be a finite number/);
});

test('documented field and SI inputs and warnings match the hand cases', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs/mcp/drafts', name + '.md'), 'utf8');
  const inputs = [...doc.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(m => JSON.parse(m[1]));
  expect(inputs).toEqual([{ field }, { si }]);
  for (const c of cases) for (const warning of c.outcome.warnings) expect(doc).toContain(warning);
});

test('a 10% stroke rate increase changes only flow at fixed delivery', () => {
  const base = call(name, cases[2].arguments).structuredContent;
  const faster = call(name, { field: { ...cases[2].arguments.field, spm: 55 } }).structuredContent;
  expect(base.sensitivity).toMatch(/10%.*stroke rate.*flow by 10%/);
  // 0.1 bbl/stroke × 55 strokes/min × 42 US gal/bbl.
  expect(faster.result).toEqual({ ...base.result, flow_rate: 231 });
});

test('the reference identifies a renderable local report with the correct flow axis', () => {
  const env = jest.replaceProperty(process, 'env', { ...process.env, MCP_DRAFT_TOOLS: '1' });
  try {
    jest.isolateModules(() => {
      const { renderReport } = require('../../scripts/mcp-report');
      const { asLocalResult } = require('../../scripts/mcp/report-code');
      for (const c of cases) {
        const reply = call(name, c.arguments);
        const out = reply.structuredContent;
        const html = renderReport(JSON.stringify(asLocalResult(out)));
        const visible = html.match(/<main>([\s\S]+?)<\/main>/)[1];
        expect(visible).toContain(out.review.digest);
        expect(visible).toContain('<span>' + out.review.digest.slice(7, 19) + '</span>');
        expect(visible).toContain(out.sensitivity);
        expect(visible).toContain(out.result.capacity_unit);
        expect(visible).toContain(out.result.volume_per_stroke_unit);
        expect(visible).not.toMatch(/NaN|Infinity|undefined|\[object Object\]/);
        // Main's layout: the product brand in the stamp, the answer on page 1, the inputs line in the group's units.
        const { product_name } = require('../../scripts/mcp/report-brand.json');
        expect(visible).toContain(`<span class="product">${product_name}</span></span><span>Draft calculation report</span>`);
        expect(visible).not.toContain('AceEngineer &nbsp; / &nbsp; Draft calculation report');
        expect(visible).toContain(`The pump delivers `);
        const group = c.arguments.field || c.arguments.si;
        const unit = c.arguments.field ? 'in' : 'mm';
        expect(visible).toMatch(group.pump
          ? new RegExp(`Inputs as supplied: Pump type ${group.pump.kind} · Liner bore [0-9.]+ ${unit} · `)
          : new RegExp(`Inputs as supplied: Known delivery [0-9.]+ ${out.result.volume_per_stroke_unit} · Stroke rate `));
        expect(visible).toContain('tests/js/fixtures/mcp-golden/drafts/pump_output_and_system_volumes.json, nearest');
        if (out.result.flow_rate) expect(visible).toMatch(new RegExp(`<td>Pump flow</td><td>[0-9.,]+</td><td>${out.result.flow_rate_unit}</td>`));
        if (out.result.flow_rate) {
          expect(visible).toContain('Pump flow (' + out.result.flow_rate_unit + ')');
          expect(visible).toContain('Stroke rate (strokes/min)');
        } else {
          expect(out.sensitivity).toBe('Sensitivity: not established.');
          expect(visible).toMatch(/No sensitivity plot.*stroke rate is zero/);
        }
      }
    });
  } finally {
    env.restore();
  }
});

test('the field hand case gives the same inventory and pump delivery in SI', () => {
  // Exact definitions: 25.4 mm/in, 12 in/ft and 42 × 231 in³/bbl.
  const cubicMetres = 42 * 231 * 0.0254 ** 3;
  const metric = call(name, { si: {
    pump: { kind: 'triplex', liner: 152.4, stroke: 304.8, efficiency: 0.9 },
    spm: 100,
    sections: [
      { length: 30.48, hole_diameter: 254, pipe_od: 127, pipe_id: 101.6, washout_factor: 1 },
      { length: 15.24, hole_diameter: 203.2, pipe_od: 152.4, pipe_id: 50.8, washout_factor: 1.125 },
    ],
    surface_volume: 20 * cubicMetres,
  } }).structuredContent.result;
  const hand = cases[0].outcome.result;
  for (const key of ['hole_volume', 'pipe_volume', 'annular_volume', 'total_volume',
    'open_end_displacement', 'closed_end_displacement', 'volume_per_stroke']) {
    expect(metric[key]).toBeCloseTo(hand[key] * cubicMetres, 11);
  }
  expect(metric.flow_rate).toBeCloseTo(hand.flow_rate * 3.785411784, 9);
});
