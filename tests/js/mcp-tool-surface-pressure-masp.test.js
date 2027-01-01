/**
 * surface_pressure_masp: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed forms of digitalmodel well.drilling.masp worked by hand, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 0.052;
const WELL = {
  water_depth_ft: 5000, air_gap_ft: 0, total_depth_ft: 20000, shoe_depth_ft: 15000, mud_ppg: 14,
  shoe_fg_ppg: 15, influx_height_ft: 1000, influx_ppg: 3, seawater_ppg: 8.5,
  overbalance_ppg: 0.5, fg_offset_ppg: 0, hc_fraction: 0.33, applied_psi: 0,
  hole_in: 12.25, pipe_od_in: 5,
};
const call = args => server().call('surface_pressure_masp', args).structuredContent;

describe('surface_pressure_masp', () => {
  test('tool example by hand: full evacuation governs at 10,920 psi', () => {
    const r = call(WELL).result;
    expect(r.bottom_hole_psi).toBeCloseTo(G * 13.5 * 20000, 9); // 14,040 psi
    expect(r.shut_in_surface_psi).toBeCloseTo(G * ((14 - 3) * 1000 - 0.5 * 20000), 9); // 52 psi
    expect(r.masp_partial_psi).toBeCloseTo(14040 - G * 20000 * (0.33 * 3 + 0.67 * 14), 9); // 3,255.2 psi
    expect(r.masp_full_psi).toBeCloseTo(14040 - G * 3 * 20000, 9); // 10,920 psi
    expect(r.mudline_differential_psi).toBeCloseTo(14040 - G * 3 * 1000 - G * 14 * 14000 - G * 8.5 * 5000, 9); // 1,482 psi
    expect(r.masp_shoe_psi).toBeCloseTo(G * 15000 * 1, 9); // 780 psi
    expect(r.influx_volume_bbl).toBeCloseTo(Math.PI / 4 * (12.25 ** 2 - 25) / 144 * 1000 / 5.615, 9);
    expect(r.masp_psi).toBe(r.masp_full_psi);
    expect(r.governing_case).toBe('full_evacuation');
    expect(r.mud_column_holds_well).toBe(false);
  });

  test('an influx that exactly balances the overbalance gives zero shut-in pressure and a column that does not hold', () => {
    // (MW - rho_i) h_i = dMW_ob TD: (14 - 4) x 1000 = 0.5 x 20000.
    const r = call({ ...WELL, influx_ppg: 4 }).result;
    expect(r.shut_in_surface_psi).toBe(0);
    expect(r.mud_column_holds_well).toBe(false);
  });

  test('a heavier column holds the well and says so', () => {
    const out = call({ ...WELL, influx_height_ft: 500 });
    expect(out.result.shut_in_surface_psi).toBeCloseTo(G * (11 * 500 - 10000), 9);
    expect(out.result.mud_column_holds_well).toBe(true);
    expect(out.warnings.join(' ')).toMatch(/does not flow with this influx/);
  });

  test('refuses a shoe above the mudline and an influx longer than the hole below it', () => {
    expect(server().call('surface_pressure_masp', { ...WELL, shoe_depth_ft: 4000 }).isError).toBe(true);
    expect(server().call('surface_pressure_masp', { ...WELL, influx_height_ft: 16000 }).isError).toBe(true);
  });

  test('water depth is from sea level, total and shoe depths from the air-gap datum', () => {
    // WD 300 ft, air gap 80 ft, h_i 650 ft: mudline 380 ft below datum, 19,620 ft of hole below it.
    // 14,040 - 0.052 x 3 x 650 - 0.052 x 14 x 18,970 - 0.052 x 8.5 x 300 = -4.16 psi.
    const args = { ...WELL, water_depth_ft: 300, air_gap_ft: 80, influx_height_ft: 650 };
    expect(call(args).result.mudline_differential_psi).toBeCloseTo(-4.16, 9);
    // Entering the datum-to-mudline 380 ft as water depth is a different well: +18.72 psi,
    // 0.052 x (14 - 8.5) x 80 = 22.88 psi higher.
    expect(call({ ...args, water_depth_ft: 380 }).result.mudline_differential_psi).toBeCloseTo(18.72, 9);
    const text = call(args).assumptions.join(' ');
    expect(text).toMatch(/water_depth_ft is measured from sea level/);
    expect(text).toMatch(/total_depth_ft and shoe_depth_ft are measured from the well datum, air_gap_ft above sea level/);
    expect(text).not.toMatch(/from one datum/);
  });

  test('mud weight exactly at the shoe limit gives a zero shoe-limited pressure and no warning', () => {
    // 10.7 - 1.4 = 9.3 ppg: 0.052 x 15000 x 0 = 0 psi (the raw arithmetic leaves -1.39e-12).
    const out = call({ ...WELL, mud_ppg: 9.3, shoe_fg_ppg: 10.7, fg_offset_ppg: -1.4 });
    expect(out.result.masp_shoe_psi).toBe(0);
    expect(out.warnings.join(' ')).not.toMatch(/shoe-limited pressure is negative/);
    // 0.1 ppg further over the limit still warns: 0.052 x 15000 x -0.1 = -78 psi.
    const over = call({ ...WELL, mud_ppg: 9.4, shoe_fg_ppg: 10.7, fg_offset_ppg: -1.4 });
    expect(over.result.masp_shoe_psi).toBeCloseTo(-78, 9);
    expect(over.warnings.join(' ')).toMatch(/shoe-limited pressure is negative/);
  });

  test('influx density exactly at the pore-pressure gradient gives zero evacuation pressures and no negative warning', () => {
    // 8.6 - 0.3 = 8.3 ppg: full = 0.052 x 8.3 x 8000 - 0.052 x 8.3 x 8000 = 0 (raw arithmetic -9.09e-13).
    const args = { ...WELL, mud_ppg: 8.6, overbalance_ppg: 0.3, influx_ppg: 8.3, hc_fraction: 1,
      total_depth_ft: 8000, shoe_depth_ft: 8000, shoe_fg_ppg: 15 };
    const out = call(args);
    expect(out.result.masp_full_psi).toBe(0);
    expect(out.result.masp_partial_psi).toBe(0);
    expect(out.result.masp_psi).toBe(0);
    expect(out.warnings.join(' ')).not.toMatch(/Every surface case is negative/);
    // A 0.1 ppg heavier influx is a real negative case: 0.052 x -0.1 x 8000 = -41.6 psi.
    const heavier = call({ ...args, influx_ppg: 8.4 });
    expect(heavier.result.masp_full_psi).toBeCloseTo(-41.6, 9);
    expect(heavier.warnings.join(' ')).toMatch(/Every surface case is negative/);
  });

  test('an influx that exactly fills the hole below the mudline is accepted with one-decimal inputs', () => {
    // 20000.3 - 5000 - 80.1 = 14920.2 ft (the raw difference is 14920.199999999999).
    const args = { ...WELL, air_gap_ft: 80.1, total_depth_ft: 20000.3, shoe_depth_ft: 20000.3, influx_height_ft: 14920.2 };
    expect(server().call('surface_pressure_masp', args).isError).toBeFalsy();
    expect(server().call('surface_pressure_masp', { ...args, influx_height_ft: 14920.3 }).isError).toBe(true);
  });

  test('the calculation report states the datum assumption readably', () => {
    const { renderReport } = require('../../scripts/mcp-report');
    const report = renderReport(JSON.stringify(call(WELL)));
    expect(report).toContain('measured from the well datum, air gap above sea level, so the mudline is at water depth + air gap below the datum');
    expect(report).not.toMatch(/above sea level above sea level/);
  });

  test('names its engine and states its limits', () => {
    const tool = TOOLS.find(t => t.name === 'surface_pressure_masp');
    expect(tool.portedFrom).toEqual(['digitalmodel.well.drilling.masp.masp_screen']);
    expect(tool.evidence.known_limits.length).toBeGreaterThan(0);
  });
});
