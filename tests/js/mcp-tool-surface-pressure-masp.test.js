/**
 * surface_pressure_masp: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed forms of digitalmodel well.drilling.masp worked by hand, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 0.052;
const WELL = {
  water_depth_ft: 5000, air_gap_ft: 0, total_depth_ft: 20000, shoe_depth_ft: 15000, mud_ppg: 14,
  shoe_fracture_ppg: 15, influx_height_ft: 1000, influx_ppg: 3, seawater_ppg: 8.5,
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

  test('names its engine and states its limits', () => {
    const tool = TOOLS.find(t => t.name === 'surface_pressure_masp');
    expect(tool.portedFrom).toEqual(['digitalmodel.well.drilling.masp.masp_screen']);
    expect(tool.evidence.known_limits.length).toBeGreaterThan(0);
  });
});
