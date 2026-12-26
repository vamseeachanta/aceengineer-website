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
    expect(over.warnings.join(' ')).toMatch(/exceeds usable capacity \(1900\.0 kW\): 100\.0 kW/);
  });

  // Follow-up to #610 (after-merge read): one test per review point, each failing on main 92ab89ab.
  describe('after-merge read of #610', () => {
    const report = require('../../scripts/mcp/report-tools/critical_power_capacity_screen');

    test('point 1: the worst 2N path is the larger shortfall whatever the order of the ratings', () => {
      // 1000 - 999.9999999985 = 1.5e-9 kW > 1e-9 kW; 1000 - 999.9999999992 = 0.8e-9 kW.
      const args = ratings => ({ design_it_load_kw: 1000, topology: '2N', path_ratings_kw: ratings });
      const a = ok(args([999.9999999985, 999.9999999992])).result;
      const b = ok(args([999.9999999992, 999.9999999985])).result;
      for (const r of [a, b]) {
        expect(r.worst_single_failure.shortfall_kw).toBeCloseTo(1.5e-9, 13);
        expect(r.worst_single_failure.remaining_kw).toBe(999.9999999985);
        expect([r.concurrently_maintainable, r.fault_tolerant]).toEqual([false, false]);
      }
      expect([a.worst_single_failure.unit, b.worst_single_failure.unit]).toEqual(['path B', 'path A']);
    });

    test('point 2: nine 700000.1 kW modules carry 6300000.9 kW exactly; N+1 of ten is concurrently maintainable', () => {
      const r = ok({ design_it_load_kw: 6300000.9, topology: 'N+1', path_ratings_kw: Array(10).fill(700000.1) }).result;
      expect(r.usable_kw).toBe(7000001);
      expect(r.worst_single_failure.shortfall_kw).toBeLessThanOrEqual(1e-9);
      expect(r.concurrently_maintainable).toBe(true);
    });

    test('point 3: [400, 800, 600] blocks carry 2 x 400 = 800 kW under equal shares, not the 1200 kW sum', () => {
      const r = ok({ design_it_load_kw: 1000, topology: 'block_redundant', path_ratings_kw: [400, 800, 600] });
      expect(r.result.usable_kw).toBe(800);
      expect(r.result.installed_usable_kw).toBe(1800);
      expect(r.result.normal_shortfall_kw).toBe(100);
      const w = r.warnings.join(' ');
      expect(w).toMatch(/exceeds usable capacity \(800\.0 kW\): 100\.0 kW not carried/);
      expect(w).toMatch(/equal shares let 800\.0 kW of the 1200\.0 kW rating of the loaded blocks be used/);
      // At 800 kW the 400 kW block takes exactly its 400 kW share: no shortfall, and usable equals the load.
      const edge = ok({ design_it_load_kw: 800, topology: 'block_redundant', path_ratings_kw: [400, 800, 600] }).result;
      expect([edge.normal_shortfall_kw, edge.usable_kw]).toEqual([0, 800]);
      // With block 1 out the 400 kW reserve takes one 400 kW share: 3 x min(600, 400) = 1200 kW; the further loss of
      // block 2 leaves 3 x min(600, 400 / 2) = 600 kW.
      const m = ok({ design_it_load_kw: 1200, topology: 'block_redundant', path_ratings_kw: [600, 600, 600, 400], maintenance_mode: true }).result;
      expect([m.usable_kw, m.installed_usable_kw, m.worst_single_failure.remaining_kw]).toEqual([1200, 1600, 600]);
    });

    test('point 4: the report labels the shortfall for the evaluated state, not for every unit running', () => {
      const [label] = report.labels.normal_shortfall_kw;
      expect(label).not.toMatch(/every unit running/);
      expect(label).toMatch(/evaluated state/);
      const r = ok({ ...CASE, design_it_load_kw: 1500, maintenance_mode: true });
      expect(r.result.normal_shortfall_kw).toBeCloseTo(1500 - 1425, 9);
      expect(r.warnings.join(' ')).toMatch(/75\.0 kW not carried with every in-service unit running, module 1 out/);
    });

    test('point 5: an empty or blank derating name is refused', () => {
      const args = name => ({ design_it_load_kw: 450, topology: 'N', path_ratings_kw: [500], derating_factors: [{ name, factor: 0.8 }] });
      expect(run(args('')).content[0].text).toMatch(/derating_factors\.0\.name: must have at least 1 character/);
      expect(run(args('  ')).content[0].text).toMatch(/derating_factors: each name needs a visible character/);
      expect(run(args('a')).isError).toBe(false);
    });

    test('point 6: the references hold no failure-rate or outage-probability source; such an input is refused', () => {
      const r = ok(CASE);
      expect(r.method.references.join(' ')).not.toMatch(/Billinton|failure-rate|Forced-outage/i);
      expect(run({ ...CASE, forced_outage_rates: [0.01] }).content[0].text).toMatch(/unknown field "forced_outage_rates"/);
    });

    test('usable capacity and the normal shortfall agree for every topology: shortfall only above usable', () => {
      const cases = [
        ['N+1', [500, 300, 200]], ['2N', [900, 700]], ['block_redundant', [400, 800, 600]],
        ['block_redundant', [600, 600, 600, 400]], ['N', [500, 450]],
      ];
      let checked = 0;
      for (const [topology, ratings] of cases) {
        for (const maintenance_mode of [false, true]) {
          const base = ok({ design_it_load_kw: 100, topology, path_ratings_kw: ratings, maintenance_mode }).result;
          const at = load => ok({ design_it_load_kw: load, topology, path_ratings_kw: ratings, maintenance_mode }).result;
          if (base.usable_kw <= 0) continue;
          // Maintenance takes out the unit that is worst at the given load, so compare only the same evaluated state.
          const exact = at(base.usable_kw);
          if (exact.maintenance_unit !== base.maintenance_unit) continue;
          checked += 1;
          expect(exact.normal_shortfall_kw).toBeLessThanOrEqual(1e-9);
          // 2N: usable is the smaller path, which must carry the whole load alone, so above it a path loss goes short.
          const over = at(base.usable_kw * 1.01);
          expect(topology === '2N' ? over.worst_single_failure.shortfall_kw : over.normal_shortfall_kw).toBeGreaterThan(0);
        }
      }
      expect(checked).toBe(9);
    });

    // Accepted domain (the shared validator, mcp-server/validate.js, checks every input against the published schema):
    // design_it_load_kw a finite JSON number in (0, 1e7] kW; topology one of the six labels; path_ratings_kw 1 to 32
    // finite numbers in (0, 1e6] kW; derating_factors 0 to 8 objects of a non-blank name of 1 to 40 characters and a
    // finite factor in (0, 1]; maintenance_mode true or false. JSON has no NaN, complex, date or NumPy type: a client
    // that sends one sends null, a text, an object or a list, and each is refused. A NumPy integer arrives as a
    // plain JSON number and is valid where its value is.
    test.each([
      ['NaN load (sent as null by JSON)', { design_it_load_kw: NaN }, /design_it_load_kw: must not be null/],
      ['NaN rating (sent as null by JSON)', { path_ratings_kw: [500, NaN] }, /path_ratings_kw\.1: must not be null/],
      ['NaN factor (sent as null by JSON)', { derating_factors: [{ name: 'ambient', factor: NaN }] }, /factor: must not be null/],
      ['boolean load', { design_it_load_kw: true }, /design_it_load_kw: must be a number/],
      ['boolean rating', { path_ratings_kw: [false, 500] }, /path_ratings_kw\.0: must be a number/],
      ['boolean factor', { derating_factors: [{ name: 'ambient', factor: true }] }, /factor: must be a number/],
      ['boolean topology', { topology: true }, /topology: must be one of/],
      ['boolean name', { derating_factors: [{ name: true, factor: 0.9 }] }, /name: must be a string/],
      ['null load', { design_it_load_kw: null }, /design_it_load_kw: must not be null/],
      ['masked (null) rating', { path_ratings_kw: [500, null] }, /path_ratings_kw\.1: must not be null/],
      ['null derating list', { derating_factors: null }, /derating_factors: must not be null/],
      ['null maintenance flag', { maintenance_mode: null }, /maintenance_mode: must not be null/],
      ['number as maintenance flag', { maintenance_mode: 1 }, /maintenance_mode: must be boolean/],
      ['text as maintenance flag', { maintenance_mode: 'true' }, /maintenance_mode: must be a boolean/],
      ['numeric text load', { design_it_load_kw: '1350' }, /design_it_load_kw: must be a number/],
      ['malformed text rating', { path_ratings_kw: ['500 kW'] }, /path_ratings_kw\.0: must be a number/],
      ['date text load', { design_it_load_kw: '2026-12-26' }, /design_it_load_kw: must be a number/],
      ['duration text rating', { path_ratings_kw: ['P1D'] }, /path_ratings_kw\.0: must be a number/],
      ['complex as an object', { design_it_load_kw: { real: 1350, imag: 1 } }, /design_it_load_kw: must be a number/],
      ['complex as a pair', { path_ratings_kw: [[500, 0]] }, /path_ratings_kw\.0: must be a number/],
      ['a fully missing column', { path_ratings_kw: undefined }, /path_ratings_kw: field required/],
      ['an empty column', { path_ratings_kw: [] }, /path_ratings_kw: must have at least 1 items/],
      ['infinite rating (sent as null by JSON)', { path_ratings_kw: [Infinity] }, /path_ratings_kw\.0: must not be null/],
    ])('refuses %s', (_, change, message) => {
      const args = { ...CASE, ...change };
      for (const [k, v] of Object.entries(change)) if (v === undefined) delete args[k];
      const r = run(args);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(message);
    });

    test('in process, the shared validator refuses NaN and infinity for every numeric input', () => {
      const { validate } = require('../../mcp-server/validate');
      const bad = [
        [{ ...CASE, design_it_load_kw: NaN }, /design_it_load_kw: must be a finite number/],
        [{ ...CASE, path_ratings_kw: [500, NaN] }, /path_ratings_kw\.1: must be a finite number/],
        [{ ...CASE, path_ratings_kw: [-Infinity] }, /path_ratings_kw\.0: must be a finite number/],
        [{ ...CASE, derating_factors: [{ name: 'ambient', factor: NaN }] }, /factor: must be a finite number/],
        [{ ...CASE, derating_factors: [{ name: '', factor: 0.9 }] }, /name: must have at least 1 character/],
      ];
      for (const [args, message] of bad) expect(validate(tool.inputSchema, args)).toMatch(message);
      expect(validate(tool.inputSchema, CASE)).toBeNull();
    });

    test('a NumPy integer, serialised as a plain JSON number, is accepted at its value', () => {
      // json.dumps(int(np.int64(500))) is "500"; the tool sees the number 500.
      const r = ok({ ...CASE, path_ratings_kw: JSON.parse('[500, 500, 500, 500]'), design_it_load_kw: JSON.parse('1350') });
      expect(r.result.usable_kw).toBeCloseTo(1900, 9);
    });
  });
});
