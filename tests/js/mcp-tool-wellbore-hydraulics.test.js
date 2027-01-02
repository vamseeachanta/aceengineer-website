/**
 * wellbore_hydraulics: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed forms of digitalmodel well.drilling.hydraulics worked by hand, not the tool.
 */
const { renderReport } = require('../../scripts/mcp-report');
const { answer } = require('../../scripts/mcp/report-answer');
const { server, toolNamed } = require('./mcp-tools/_helpers');

const WELL = {
  pipe_od_in: 5, hole_in: 8.5, mud_ppg: 10, flow_gpm: 400, tvd_ft: 10000, measured_depth_ft: 10000,
  pv_cp: 20, yp_lbf_100ft2: 15,
};
const call = args => server().call('wellbore_hydraulics', args);
const invalidNumbers = [true, false, null, NaN, Infinity, '400', 'bad', '2026-12-30', '12:30', [], {}, new Date(0)];

describe('wellbore_hydraulics', () => {
  test('tool example by hand: 400 gpm in 8.5 x 5 in, 271 psi annular loss, ECD 10.52 ppg', () => {
    const r = call(WELL).structuredContent.result;
    const av = 24.51 * 400 / (3.5 * 13.5); // 207.49 ft/min
    expect(r.annular_velocity_ft_min).toBeCloseTo(av, 9);
    const loss = (20 * av / (59850 * 3.5 ** 2) + 15 / (200 * 3.5)) * 10000; // 270.89 psi
    expect(r.annular_loss_psi).toBeCloseTo(loss, 9);
    expect(r.ecd_ppg).toBeCloseTo(10 + loss / (0.052 * 10000), 12);
    expect(r.capped_cleaning_velocity_ratio).toBe(1);
    expect(r).not.toHaveProperty('cuttings_transport_ratio');
  });

  test('the reply, catalogue and report distinguish the capped velocity ratio from transport efficiency', () => {
    const reply = call(WELL).structuredContent;
    const html = renderReport(JSON.stringify(reply));
    const lead = html.match(/<span class="lead">(.+?)<\/span>/)[1];
    const tool = toolNamed('wellbore_hydraulics');
    for (const text of [lead, reply.method.description, tool.description, tool.catalog.page.summary]) {
      expect(text).toMatch(/capped ratio to the assumed 120 ft\/min cleaning velocity/i);
      expect(text).toMatch(/cuttings transport efficiency is unknown/i);
    }
    expect(lead).toMatch(/cleaning velocity is 1\./);
    expect(html).toContain('Capped ratio to assumed cleaning velocity');
    expect(html).not.toMatch(/cuttings[ _]transport[ _]ratio|\bCTR\b/i);
  });

  test('friction runs over the measured depth, ECD divides by the vertical depth', () => {
    const r = call({ ...WELL, measured_depth_ft: 15000 }).structuredContent.result;
    const base = call(WELL).structuredContent.result;
    expect(r.annular_loss_psi).toBeCloseTo(1.5 * base.annular_loss_psi, 9);
    expect(r.ecd_ppg).toBeCloseTo(10 + r.annular_loss_psi / (0.052 * 10000), 12);
  });

  test('a slow pump gives a ratio below 1 and a hole-cleaning warning; no flow gives zero loss', () => {
    const slow = call({ ...WELL, flow_gpm: 150 }).structuredContent;
    expect(slow.result.capped_cleaning_velocity_ratio).toBeCloseTo(24.51 * 150 / 47.25 / 120, 12);
    expect(slow.warnings.join(' ')).toMatch(/below 120 ft\/min/);
    const still = call({ ...WELL, flow_gpm: 0 }).structuredContent.result;
    expect(still.capped_cleaning_velocity_ratio).toBe(0);
    expect(still.annular_loss_psi).toBe(0);
    expect(still.ecd_ppg).toBe(10);
  });

  test('refuses a pipe as wide as the hole and a measured depth shorter than the vertical depth, by name', () => {
    expect(call({ ...WELL, pipe_od_in: 8.5 }).content[0].text).toMatch(/pipe_od_in must be less than hole_in/);
    expect(call({ ...WELL, measured_depth_ft: 9000 }).content[0].text).toMatch(/measured_depth_ft must not be less than tvd_ft/);
  });

  test('direct calculations and saved reports refuse missing or nonnumeric inputs by name', () => {
    const tool = toolNamed('wellbore_hydraulics');
    const reply = call(WELL).structuredContent;
    for (const field of Object.keys(WELL)) {
      const { [field]: omitted, ...rest } = WELL;
      for (const inputs of [rest, ...invalidNumbers.map(value => ({ ...WELL, [field]: value }))]) {
        expect(() => tool.compute(inputs)).toThrow(field);
        expect(() => answer({ ...reply, inputs })).toThrow(field);
      }
    }
  });

  test('the report requires finite results and a velocity ratio between zero and one', () => {
    const reply = call(WELL).structuredContent;
    for (const field of Object.keys(reply.result)) {
      for (const value of [undefined, ...invalidNumbers]) {
        const result = { ...reply.result, [field]: value };
        expect(() => answer({ ...reply, result })).toThrow(field);
      }
    }
    for (const ratio of [-1, 1.1]) {
      const result = { ...reply.result, capped_cleaning_velocity_ratio: ratio };
      expect(() => answer({ ...reply, result })).toThrow('capped_cleaning_velocity_ratio');
    }
  });
});
