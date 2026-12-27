/**
 * hull_resistance_holtrop: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparator: the numerical example of Holtrop and Mennen (1982), International Shipbuilding Progress 29 (335),
 * p. 170, as asserted in digitalmodel tests/naval_architecture/test_hull_resistance_holtrop_7715.py:
 * S 7381.45 m2, 1+k1 1.156, RF 869.63 kN, RAPP 8.83 kN, RW 557.11 kN, RB 0.049 kN, RTR 0, RT 1793.26 kN,
 * PE 23 063 kW at 25 kn.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('hull_resistance_holtrop', () => {
  const tool = TOOLS.find(t => t.name === 'hull_resistance_holtrop');
  const { call } = server();
  const run = args => call('hull_resistance_holtrop', args);
  const ok = args => run(args).structuredContent;

  test('the example is the H82 p. 170 ship at 25 kn', () => {
    expect(tool.example.length_waterline_m).toBe(205);
    expect(tool.example.displacement_volume_m3).toBe(37500);
    expect(tool.example.speeds_knots).toContain(25);
  });

  test('reproduces every printed component of the H82 p. 170 example within 0.1 %', () => {
    const { result: r } = ok({ ...tool.example, speeds_knots: [25] });
    expect(r.wetted_surface_m2 / 7381.45 - 1).toBeLessThan(1e-5);
    expect(Math.abs(r.form_factor_1_plus_k1 - 1.156)).toBeLessThan(5e-4);
    const row = r.by_speed[0];
    expect(row.status).toBe('computed');
    for (const [key, printed] of [['rf_n', 869.63e3], ['rapp_n', 8.83e3], ['rw_n', 557.11e3], ['rt_n', 1793.26e3],
      ['pe_kw', 23063]]) {
      expect(Math.abs(row[key] / printed - 1)).toBeLessThan(1e-3);
    }
    expect(Math.abs(row.rb_n - 49)).toBeLessThan(0.5);
    expect(row.rtr_n).toBe(0);
    expect(row.froude_number).toBeCloseTo(25 * 1852 / 3600 / Math.sqrt(9.80665 * 205), 12);
  });

  test('RT is the sum of the components and PE is RT V', () => {
    for (const row of ok(tool.example).result.by_speed.filter(x => x.status === 'computed')) {
      const k1 = ok(tool.example).result.form_factor_1_plus_k1;
      expect(row.rt_n).toBeCloseTo(row.rf_n * k1 + row.rapp_n + row.rw_n + row.rb_n + row.rtr_n + row.ra_n, 6);
      expect(row.pe_kw).toBeCloseTo(row.rt_n * row.speed_m_s / 1000, 9);
    }
  });

  test('a speed above Fn = 0.4 is not established and the others are still computed', () => {
    const { result: r } = ok({ ...tool.example, speeds_knots: [25, 40] });
    expect(r.by_speed[0].status).toBe('computed');
    expect(r.by_speed[1].status).toBe('not established');
    expect(r.by_speed[1].rt_n).toBeNull();
    expect(r.by_speed[1].reason).toMatch(/Fn = 0\.459 exceeds the wave-resistance range Fn <= 0\.4/);
  });

  test('a hull outside the form envelope is warned, not refused', () => {
    const out = ok({ ...tool.example, beam_m: 60, displacement_volume_m3: 70000 });
    expect(out.warnings.join(' ')).toMatch(/L\/B = 3\.417 is outside 3\.9 to 9\.5/);
    expect(out.result.by_speed[0].status).toBe('computed');
  });

  test('refuses a block coefficient above 1, a bulb above 0.6 TF and unmatched appendage lists', () => {
    expect(run({ ...tool.example, displacement_volume_m3: 70000 }).isError).toBe(true);
    expect(run({ ...tool.example, bulb_centre_height_m: 6.5 }).isError).toBe(true);
    expect(run({ ...tool.example, appendage_form_factors: [] }).isError).toBe(true);
  });

  test('the result is a calm-water screen and no powering prediction', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/calm water/);
  });
});
