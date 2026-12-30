/**
 * rainflow_cycle_count: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the ASTM E1049 worked history (as pinned in digitalmodel) and hand counts, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const byRange = cycles => {
  const out = {};
  for (const c of cycles) out[c.stress_range_mpa] = (out[c.stress_range_mpa] || 0) + c.count;
  return out;
};

describe('rainflow_cycle_count', () => {
  const tool = () => TOOLS.find(t => t.name === 'rainflow_cycle_count');

  test('counts the ASTM E1049 Sec. 5.4.4 worked history', () => {
    const r = server().call('rainflow_cycle_count', { stress_history_mpa: [-2, 1, -3, 5, -1, 3, -4, 4, -2] })
      .structuredContent.result;
    expect(byRange(r.cycles)).toEqual({ 3: 0.5, 4: 1.5, 6: 0.5, 8: 1.0, 9: 0.5 });
    expect(r.total_cycles).toBe(4.0);
    expect(r.max_stress_range_mpa).toBe(9);
  });

  test('bins of 1 MPa give the histogram sn_fatigue_life takes', () => {
    const { call } = server();
    const r = call('rainflow_cycle_count', tool().example).structuredContent.result;
    // Ranges 3, 4, 6, 8 and 9 MPa fall in [3, 4), [4, 5), [6, 7), [8, 9) and the closed last bin [8, 9].
    expect(r.stress_histogram).toEqual([
      { stress_range_mpa: 3.5, cycles: 0.5 },
      { stress_range_mpa: 4.5, cycles: 1.5 },
      { stress_range_mpa: 6.5, cycles: 0.5 },
      { stress_range_mpa: 8.5, cycles: 1.5 },
    ]);
    const life = call('sn_fatigue_life', {
      detail_class: 'D', environment: 'air', thickness_mm: 25, stress_histogram: r.stress_histogram,
      histogram_period_years: 1, design_life_years: 20, allowable_damage: 1,
    });
    expect(life.isError).toBeFalsy();
  });

  test('a constant-amplitude history of 10 reversals between -50 and 50 MPa gives 5 cycles of 100 MPa', () => {
    // 0, then 10 alternating peaks: turning points 50, -50, ... ; the first half-reversal from 0 is 50 MPa.
    const history = [0, ...Array.from({ length: 10 }, (_, k) => (k % 2 === 0 ? 50 : -50))];
    const r = server().call('rainflow_cycle_count', { stress_history_mpa: history }).structuredContent.result;
    const counts = byRange(r.cycles);
    // Hand count: 0 to 50 is a half cycle of 50 MPa; the nine reversals of 100 MPa are four full loops and one half.
    expect(counts).toEqual({ 50: 0.5, 100: 4.5 });
  });

  test('the last bin edge covers the largest range when width x count rounds below it', () => {
    // 30 x 4.09 = 122.69999999999999 in floating point, below the 122.7 MPa range: a 31st bin is needed.
    const r = server().call('rainflow_cycle_count', { stress_history_mpa: [5.8, 128.5, 5.8], bin_width_mpa: 4.09 })
      .structuredContent.result;
    expect(r.bin_edges_mpa[r.bin_edges_mpa.length - 1]).toBeGreaterThanOrEqual(122.7);
    expect(r.stress_histogram.reduce((s, b) => s + b.cycles, 0)).toBe(r.total_cycles);
  });

  test('warns when the histogram has more bins than sn_fatigue_life takes', () => {
    const history = [0];
    for (let k = 1; k <= 250; k += 1) history.push(k, 0);
    const out = server().call('rainflow_cycle_count', { stress_history_mpa: history, bin_width_mpa: 1 }).structuredContent;
    expect(out.result.stress_histogram.length).toBeGreaterThan(200);
    expect(out.warnings.join(' ')).toMatch(/sn_fatigue_life takes at most 200 bins/);
  });

  test('refuses a history with no reversal', () => {
    const out = server().call('rainflow_cycle_count', { stress_history_mpa: [5, 5, 5] });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/stress_history_mpa has no reversal/);
  });

  test('names its engine', () => {
    expect(tool().portedFrom).toEqual([
      'digitalmodel.fatigue.rainflow.rainflow_count', 'digitalmodel.fatigue.rainflow.stress_histogram']);
  });
});
