/**
 * critical_power_capacity_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are hand arithmetic, as in tests/power/datacenter/test_critical_power_capacity_8057.py of digitalmodel:
 * usable = rating x derating product; N+k on one bus carries the sum; 2N carries the smaller path; block redundant
 * gives each active block load / n_active and the reserve picks up one lost block. Each expected value below is
 * written by hand, not read from the tool or the digitalmodel port.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const CASE = {
  design_it_load_kw: 1350,
  topology: 'N+1',
  path_ratings_kw: [500, 500, 500, 500],
  derating_factors: [{ name: 'ambient', factor: 0.95 }],
};

describe('critical_power_capacity_screen', () => {
  const tool = TOOLS.find(t => t.name === 'critical_power_capacity_screen');
  const { call } = server();
  const run = args => call('critical_power_capacity_screen', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the 1350 kW N+1 hall', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.datacenter.critical_power_capacity.critical_power_capacity_screen']);
  });

  test('N+1: 4 x 475 kW usable = 1900 kW; one module lost leaves 1425 kW >= 1350 kW', () => {
    const r = ok(CASE).result;
    expect(r.usable_kw_per_path).toEqual([475, 475, 475, 475]);
    expect(r.usable_kw).toBeCloseTo(1900, 9);
    expect(r.utilisation).toBeCloseTo(1350 / 1900, 14);
    expect(r.worst_single_failure.remaining_kw).toBeCloseTo(1425, 9);
    expect(r.worst_single_failure.shortfall_kw).toBe(0);
    expect([r.concurrently_maintainable, r.fault_tolerant]).toEqual([true, false]);
    expect(r.single_points_of_failure.join(' ')).toMatch(/parallel bus/);
  });

  test('N+1 at 1500 kW: 1500 - 1425 = 75 kW short after one failure; every module is then a SPOF', () => {
    const r = ok({ ...CASE, design_it_load_kw: 1500 }).result;
    expect(r.worst_single_failure.shortfall_kw).toBeCloseTo(75, 9);
    expect(r.concurrently_maintainable).toBe(false);
    expect(r.single_points_of_failure.filter(s => s.startsWith('module'))).toHaveLength(4);
    expect(r.single_points_of_failure[0]).toBe('module 1: its loss leaves 75.0 kW of load not carried');
  });

  test('2N: 2 x 900 kW usable; at 1000 kW one path lost is 100 kW short; at 800 kW it is fault tolerant', () => {
    const base = { design_it_load_kw: 1000, topology: '2N', path_ratings_kw: [1000, 1000], derating_factors: [{ name: 'altitude', factor: 0.9 }] };
    const r = ok(base).result;
    expect(r.usable_kw).toBeCloseTo(900, 9);
    expect(r.path_load_kw).toEqual([500, 500]);
    expect(r.worst_single_failure.shortfall_kw).toBeCloseTo(100, 9);
    const pass = ok({ ...base, design_it_load_kw: 800 });
    expect([pass.result.concurrently_maintainable, pass.result.fault_tolerant]).toEqual([true, true]);
    expect(pass.result.utilisation).toBeCloseTo(400 / 900, 14);
    expect(pass.warnings.join(' ')).toMatch(/dual-corded/);
  });

  test('2N maintenance mode: one path carries all 800 kW, utilisation 800 / 900; a further failure drops it all', () => {
    const r = ok({ design_it_load_kw: 800, topology: '2N', path_ratings_kw: [1000, 1000], derating_factors: [{ name: 'altitude', factor: 0.9 }], maintenance_mode: true }).result;
    expect(r.maintenance_unit).toBe('path A');
    expect(r.path_load_kw).toEqual([0, 800]);
    expect(r.utilisation).toBeCloseTo(800 / 900, 14);
    expect(r.worst_single_failure.shortfall_kw).toBeCloseTo(800, 9);
  });

  test('block redundant: 1500 kW on three 600 kW blocks is 500 kW each; a 400 kW reserve leaves 100 kW short', () => {
    const r = ok({ design_it_load_kw: 1500, topology: 'block_redundant', path_ratings_kw: [600, 600, 600, 600] }).result;
    expect(r.path_load_kw).toEqual([500, 500, 500, 0]);
    expect(r.utilisation).toBeCloseTo(500 / 600, 14);
    expect([r.worst_single_failure.shortfall_kw, r.fault_tolerant]).toEqual([0, true]);
    const small = ok({ design_it_load_kw: 1500, topology: 'block_redundant', path_ratings_kw: [600, 600, 600, 400] }).result;
    expect(small.worst_single_failure.shortfall_kw).toBeCloseTo(100, 9);
  });

  test('a declared N+3 with too few modules and a load above capacity reach the caller as warnings', () => {
    const w = ok({ design_it_load_kw: 1000, topology: 'N+3', path_ratings_kw: [400, 400, 400, 400] }).warnings.join(' ');
    expect(w).toMatch(/declared N\+3 but 4 modules installed against 3 needed/);
    const over = ok({ ...CASE, design_it_load_kw: 2000 });
    expect(over.result.normal_shortfall_kw).toBeCloseTo(100, 9);
    expect(over.warnings.join(' ')).toMatch(/exceeds usable capacity: 100.0 kW/);
  });
});
