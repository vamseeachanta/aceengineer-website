/**
 * riser_min_top_tension: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('riser_min_top_tension', () => {
  const tool = TOOLS.find(t => t.name === 'riser_min_top_tension');
  const { call } = server();
  const run = args => call(tool.name, args).structuredContent;
  const DM_MUD = 1025 + 3950 / 9.80665;

  test('the tool example, worked by hand', () => {
    // Ai = pi 0.48^2 / 4 = 0.180956 m2; contents = Ai x 9.80665e-3 x (1400 x 1525 - 1025 x 1500) = 1060.305 kN.
    // T_SRmin = 6000 x 1.05 - 4500 x 0.96 + 1060.305 = 3040.305 kN; T_min = 3040.305 x 6 / (0.9 x 5) = 4053.740 kN.
    const { result } = run(tool.example);
    expect(result.internal_area_m2).toBeCloseTo(0.180956, 6);
    expect(result.contents_kn).toBeCloseTo(1060.305, 3);
    expect(result.slip_ring_tension_kn).toBeCloseTo(3040.305, 3);
    expect(result.tensioner_system_factor).toBeCloseTo(4 / 3, 12);
    expect(result.minimum_top_tension_kn).toBeCloseTo(4053.740, 3);
    expect(result.top_tension_none_lost_kn).toBeCloseTo(3040.305 / 0.9, 3);
  });

  test('the digitalmodel test values: T_SRmin 2220.75 kN and 1000 kN x 8 / (0.9 x 7) x 1.02', () => {
    // tests/drilling_riser/test_stackup_doc_verified.py: Ws 2000, Bn 800, Ai 0.15, 14.0 and 10.05 kN/m3 over 1500 m.
    // The tool fixes seawater at 1025 kg/m3, so the mud density keeps the Python difference of 3.95 kN/m3 over equal columns.
    const slip = run({
      riser_type: 'drilling', steel_submerged_weight_kn: 2000, buoyancy_uplift_kn: 800,
      internal_diameter_m: Math.sqrt(4 * 0.15 / Math.PI), mud_density_kg_m3: DM_MUD, mud_column_m: 1500,
      seawater_column_m: 1500, n_tensioners: 8, efficiency: 0.9, fleet_angle_factor: 1.02,
    }).result;
    expect(slip.slip_ring_tension_kn).toBeCloseTo(2220.75, 9);
    // tests/drilling_riser/test_assembly.py::test_minimum_top_tension_16q_composition: linear in T_SRmin.
    expect(slip.minimum_top_tension_kn / slip.slip_ring_tension_kn * 1000).toBeCloseTo(1000 * (8 / (0.9 * 7)) * 1.02, 9);
  });

  test('the parts add up to the slip-ring tension and to the minimum top tension', () => {
    const second = { ...tool.example, f_wt: 1.03, f_bt: 0.9, n_tensioners: 8, efficiency: 0.95, fleet_angle_factor: 1.04 };
    for (const args of [tool.example, second]) {
      const r = run(args).result;
      const slip = r.pipe_weight_kn + r.buoyancy_kn + r.contents_kn + r.weight_tolerance_kn + r.buoyancy_loss_kn;
      expect(slip).toBeCloseTo(r.slip_ring_tension_kn, 9);
      expect(slip + r.tensioner_lost_kn + r.fleet_angle_kn).toBeCloseTo(r.minimum_top_tension_kn, 9);
    }
  });

  test('one tensioner lost raises the tension by N over N - 1 against none lost', () => {
    const { result } = run({ ...tool.example, n_tensioners: 4 });
    expect(result.minimum_top_tension_kn / result.top_tension_none_lost_kn).toBeCloseTo(4 / 3, 12);
  });

  test('a production riser is refused, with the reason', () => {
    const reply = call(tool.name, { ...tool.example, riser_type: 'production' });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/drilling risers only.*API RP 16Q minimum tension of a marine drilling riser.*API STD 2RD/);
  });

  test('the factors used are stated, and a factor given replaces the digitalmodel value', () => {
    expect(run(tool.example).assumptions.join(' ')).toMatch(/f_wt 1\.05 \(the value digitalmodel holds.*f_bt 0\.96 \(the value digitalmodel holds/);
    const given = run({ ...tool.example, f_bt: 0 });
    expect(given.assumptions.join(' ')).toMatch(/f_bt 0 \(as given\)/);
    expect(given.result.buoyancy_loss_kn).toBe(tool.example.buoyancy_uplift_kn);
  });

  test('a mud level below the sea surface and a light mud are flagged', () => {
    const { warnings } = run({ ...tool.example, mud_density_kg_m3: 1000, mud_column_m: 1400 });
    expect(warnings.join(' ')).toMatch(/mud column \(1400 m\) is shorter than the seawater column \(1500 m\)/);
    expect(warnings.join(' ')).toMatch(/contents term is -\d+.* below zero/);
  });

  test('no verdict and no PASS: the result says it is a screening estimate and approves nothing', () => {
    const reply = run(tool.example);
    expect(JSON.stringify(reply)).not.toMatch(/\bPASS\b/);
    expect(reply.validity_range[0]).toMatch(/screening estimate.*approves no design/);
  });
});
