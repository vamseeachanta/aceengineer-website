/**
 * pump_suction_npsh: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { answer } = require('../../scripts/mcp/report-answer');
const { JSDOM } = require('jsdom');
const { renderReport } = require('../../scripts/mcp-report');

const tool = () => TOOLS.find(t => t.name === 'pump_suction_npsh');

describe('pump_suction_npsh', () => {
  test('the hand check of #838: NPSHa 11.318 m, PASS at 1.3 x 4 m, TDH 33.8 m', () => {
    const envelope = server().call('pump_suction_npsh', tool().example).structuredContent;
    const r = envelope.result;
    expect(r.npsha_m).toBeCloseTo((101325 - 2300) / (998 * 9.80665) + 2 - 0.8, 12);
    expect(r.npsha_m).toBeCloseTo(11.318, 3);
    expect(r.margin_m).toBeCloseTo(7.318, 3);
    expect(r.required_npsha_m).toBeCloseTo(5.2, 12);
    expect(r.pass_fail).toBe('PASS');
    expect(r.tdh_m).toBeCloseTo(33.8, 12);
    expect(envelope.code.ported_from.functions).toEqual([
      'digitalmodel.process_piping.npsh.check_suction',
      'digitalmodel.process_piping.npsh.npsh_available',
      'digitalmodel.process_piping.npsh.total_dynamic_head',
    ]);
    expect(envelope.method.text || JSON.stringify(envelope.method)).toContain('invented example margin');
  });

  test('the vacuum vessel report keeps the heads and ratios while the unit check withholds the verdict', () => {
    const args = { ...tool().example, surface_pressure_kpa_abs: 4, surface_height_m: 8 };
    const envelope = server().call('pump_suction_npsh', args).structuredContent;
    expect(envelope.result.pass_fail).toBe('CHECK_UNITS');
    expect(envelope.result.npsha_m).toBeCloseTo((4000 - 2300) / (998 * 9.80665) + 8 - 0.8, 12);
    const text = answer(envelope);
    expect(text).toMatch(/verdict.*withheld.*units/i);
    expect(text).not.toMatch(/short|enough|\b(?:pass|fail)\b/i);
    expect(text).toMatch(/7\.374 m.*1\.843.*1\.3\b.*5\.2 m/);
    expect(text).toContain('37.74 m');
  });

  test('the report refuses missing or malformed saved inputs and results before stating a verdict', () => {
    const saved = server().call('pump_suction_npsh', tool().example).structuredContent;
    const invalid = [true, false, null, NaN, Infinity, new Date(0), { days: 1 }, { real: 1, imag: 2 },
      { value: 4, mask: true }, [null, null], ' '];
    for (const section of ['inputs', 'result']) {
      for (const key of Object.keys(saved[section])) {
        const { [key]: omitted, ...rest } = saved[section];
        expect(() => answer({ ...saved, [section]: rest })).toThrow(key);
        for (const bad of key === 'ratio_basis' ? invalid : [...invalid, '4 m', 'P1D', '2026-12-30']) {
          expect(() => answer({ ...saved, [section]: { ...rest, [key]: bad } })).toThrow(key);
        }
      }
    }
  });

  test('a suction lift below the required ratio fails; the suction-only call returns no total head', () => {
    const args = { ...tool().example, surface_height_m: -4.5, suction_loss_m: 1.5, required_ratio: 1.1 };
    for (const k of ['discharge_pressure_kpa_abs', 'discharge_height_m', 'discharge_loss_m']) delete args[k];
    const r = server().call('pump_suction_npsh', args).structuredContent.result;
    expect(r.npsha_m).toBeCloseTo(4.118, 3);
    expect(r.pass_fail).toBe('FAIL');
    expect(r.tdh_m).toBeUndefined();
  });

  test('NPSHa at the required ratio passes; 1e-6 beyond it fails', () => {
    const npsha = (101325 - 2300) / (998 * 9.80665) + (2 - 0.8);
    const call = ratio => server().call('pump_suction_npsh', { ...tool().example, required_ratio: ratio }).structuredContent.result;
    expect(call(npsha / 4).pass_fail).toBe('PASS');
    expect(call(npsha / 4 * (1 + 1e-6)).pass_fail).toBe('FAIL');
  });

  test('a non-positive NPSHa and a gravity flow are reported with warnings', () => {
    const lift = server().call('pump_suction_npsh', { ...tool().example, surface_height_m: -12 }).structuredContent;
    expect(lift.result.npsha_m).toBeLessThan(0);
    expect(lift.warnings.join(' ')).toMatch(/NPSHa is not positive/);
    const gravity = server().call('pump_suction_npsh', { ...tool().example, discharge_height_m: -18, discharge_loss_m: 0.5 }).structuredContent;
    expect(gravity.result.tdh_m).toBeCloseTo(-18.7, 12);
    expect(gravity.warnings.join(' ')).toMatch(/TDH is not positive/);
  });

  test('figure 1 states the saved verdict: a negative NPSHa is below minimum, not a negative passing ratio', () => {
    const figureOf = args => {
      const envelope = server().call('pump_suction_npsh', { ...tool().example, ...args }).structuredContent;
      const html = renderReport(JSON.stringify(envelope), { local: { commit: envelope.code?.commit, sourceDigest: null } });
      const doc = new JSDOM(html).window.document;
      return [envelope.result, doc.querySelector('.figures figure'), doc];
    };
    // NPSHa = (101325 - 2300) / (998 * 9.80665) - 12 - 0.8 = -2.682024 m against 1.3 * 4 = 5.2 m.
    const [lift, liftFigure] = figureOf({ surface_height_m: -12 });
    expect(lift.npsha_m).toBeCloseTo(-2.682024, 6);
    expect(lift.pass_fail).toBe('FAIL');
    expect(liftFigure.textContent).toContain('below minimum');
    expect(liftFigure.textContent).not.toContain('meets minimum');
    expect(liftFigure.querySelector('path.fail')).not.toBeNull();
    const [, okFigure, okDoc] = figureOf({});
    expect(okFigure.textContent).toContain('meets minimum');
    // The required ratio reads as a plain number with its own symbol R, not a dash unit or the shared γf.
    expect(okDoc.querySelector('.summary').textContent).toContain("NPSHa against 1.3 times the maker's NPSHr of 4 m.");
    // Every table that shows the ratio (inputs and results) uses the pump label; none takes γf or a dash unit.
    const ratioRows = [...okDoc.querySelectorAll('tr')].filter(tr => tr.textContent.startsWith('Required ratio'));
    expect(ratioRows.map(tr => tr.textContent.replace(/\s+/g, ''))).toEqual(Array(2).fill('RequiredratioNPSHa/NPSHrR1.3001'));
    expect(okDoc.body.textContent).not.toMatch(/γ_?f/);
    // A near-edge ratio on page 1 is named by the pump label too.
    const [, , nearDoc] = figureOf({ surface_height_m: -4.5, suction_loss_m: 1.5, required_ratio: 1.1 });
    expect(nearDoc.body.textContent).not.toMatch(/γ_?f/);
    expect([...nearDoc.querySelectorAll('tr')].map(tr => tr.textContent.replace(/\s+/g, ' ').trim())
      .filter(t => t.startsWith('Required ratio') && !t.startsWith('Required ratio NPSHa / NPSHr'))).toEqual([]);
    const [held, heldFigure] = figureOf({ surface_pressure_kpa_abs: 4, surface_height_m: 8 });
    expect(held.pass_fail).toBe('CHECK_UNITS');
    expect(heldFigure.textContent).toContain('verdict withheld');
  });
});
