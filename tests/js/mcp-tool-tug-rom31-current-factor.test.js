/**
 * tug_rom31_current_factor: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparator: digitalmodel #8636 assumed C_CT nodes, with interpolation checked by hand.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// FFG-7 hull draft 4.389 m (UFC Figure 4-11) in 8.778 m of water: depth/draft 2.0.
const CASE = { water_depth_m: 8.778, draft_m: 4.389 };

describe('tug_rom31_current_factor', () => {
  const tool = TOOLS.find(t => t.name === 'tug_rom31_current_factor');
  const { call } = server();
  const run = args => call('tug_rom31_current_factor', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed, ports current_transverse_factor and its example is the FFG-7 draft at depth/draft 2', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.tug.rom31_beam_coefficients.current_transverse_factor']);
  });

  test('assumed nodes retain their own uncertainty', () => {
    const nodes = [[1.2, 5.46, 0.10], [1.5, 4.08, 0.10], [2.2, 2.26, 0.05], [2.5, 1.93, 0.03], [4.0, 1.36, 0.03], [7.0, 1.06, 0.06]];
    for (const [ratio, cct, u] of nodes) {
      const r = ok({ water_depth_m: ratio * 10, draft_m: 10 }).result;
      expect(r.depth_draft_ratio).toBeCloseTo(ratio, 12);
      expect(r.c_ct).toBeCloseTo(cct, 9);
      expect(r.status).toBe('assumed');
      expect(r.c_ct_uncertainty).toBe(u);
    }
  });

  test('linear interpolation between nodes takes the larger of the two reading uncertainties', () => {
    // depth/draft 2.1: halfway between (2.0, 2.61, 0.10) and (2.2, 2.26, 0.05).
    const r = ok({ water_depth_m: 21, draft_m: 10 }).result;
    expect(r.c_ct).toBeCloseTo((2.61 + 2.26) / 2, 9);
    expect(r.c_ct_uncertainty).toBe(0.10);
    const mid = ok(CASE).result;
    expect(mid.c_ct).toBeCloseTo(2.61, 9);
  });

  test('deep water uses an assumed 1.00 with no uncertainty estimate', () => {
    const r = ok({ water_depth_m: 1000, draft_m: 10 }).result;
    expect(r.c_ct).toBe(1);
    expect(r.c_ct_uncertainty).toBeNull();
    expect(r.status).toBe('assumed');
  });

  test('the method and warnings distinguish assumptions from verified ROM readings', () => {
    const e = ok(CASE);
    expect(e.warnings.join(' ')).toMatch(/assumed pending verification/);
    expect(JSON.stringify([e.method, tool.catalog])).not.toMatch(/digitised|text value/i);
    expect(ok({ water_depth_m: 65, draft_m: 10 }).warnings.join(' ')).toMatch(/7\.0.*not sampled/);
  });

  test('decimal depth/draft 21.07 / 3.01 stays at the assumed 7.0 endpoint', () => {
    const r = ok({ water_depth_m: 21.07, draft_m: 3.01 }).result;
    expect(r).toMatchObject({ c_ct: 1.06, c_ct_uncertainty: 0.06, status: 'assumed' });
  });

  test.each([5.8, 5.9, 6, 6.5, 7])('the uncertainty at depth/draft %s includes 1.00', ratio => {
    const r = ok({ water_depth_m: ratio * 10, draft_m: 10 }).result;
    if (ratio === 5.8) expect(r.c_ct).toBeCloseTo(1.10 - 0.6 * 0.03, 12);
    expect(r.c_ct - r.c_ct_uncertainty).toBeLessThanOrEqual(1);
  });

  test('the engine treats ratios within 1e-9 relative of a range edge as on it', () => {
    const at = depth => ok({ water_depth_m: depth, draft_m: 10 }).result;
    expect(at(9.999999999).status).toBe('not established');
    expect(at(11.999999999).c_ct).toBe(5.46);
    expect(at(70.00000001).c_ct).toBe(1.06);
    expect(at(70.000001).c_ct).toBe(1);
  });

  test('depth/draft below 1.2 is not established: no value, and a warning names the lower bound', () => {
    const envelope = ok({ water_depth_m: 11, draft_m: 10 });
    expect(envelope.result.c_ct).toBeNull();
    expect(envelope.result.status).toBe('not established');
    expect(envelope.warnings.join(' ')).toMatch(/below 1\.2/);
  });

  test('the report qualifies the reported text and graph conflict below the assumed range', () => {
    const { answer } = require('../../scripts/mcp/report-tools/tug_rom31_current_factor');
    const r = ok({ water_depth_m: 11, draft_m: 10 }).result;
    const text = answer({}, r, String);
    expect(text).not.toMatch(/graph starts at 1\.2/);
    expect(text).toMatch(/assumed curve starts at 1\.2/);
    expect(text).toMatch(/text and graph.*unverified/);
  });

  test('C_CT falls as the water deepens, from the shallow end to deep water', () => {
    let last = Infinity;
    for (let ratio = 1.2; ratio <= 8; ratio += 0.05) {
      const c = ok({ water_depth_m: ratio * 10, draft_m: 10 }).result.c_ct;
      expect(c).toBeLessThanOrEqual(last + 1e-12);
      expect(c).toBeGreaterThanOrEqual(1);
      expect(c).toBeLessThanOrEqual(6);
      last = c;
    }
  });

  test('water shallower than the draft is refused, and ROM 3.1-99 Table 4.2 is cited', () => {
    expect(run({ water_depth_m: 9, draft_m: 10 }).isError).toBe(true);
    expect(ok(CASE).method.references.join(' ')).toMatch(/ROM 3\.1-99.*Table 4\.2.*p\. 134/);
  });

  test('one Table 4.2 curve: both ROM tools read the shared module, so a change to it moves both', () => {
    jest.isolateModules(() => {
      const real = jest.requireActual('../../mcp-server/rom31-current');
      jest.doMock('../../mcp-server/rom31-current', () => ({
        ...real,
        currentTransverseFactor: (depth, draft) => ({ ...real.currentTransverseFactor(depth, draft), value: 9.99 }),
      }));
      const factor = require('../../mcp-server/tools/tug-rom31-current-factor');
      const beam = require('../../mcp-server/tools/tug-rom31-beam-coefficients');
      expect(factor.compute(CASE).result.c_ct).toBe(9.99);
      const { c_ct: _omit, ...beamArgs } = beam.example;
      expect(beam.compute({ ...beamArgs, water_depth_m: CASE.water_depth_m }).result.c_ct).toBe(9.99);
    });
    jest.dontMock('../../mcp-server/rom31-current');
  });

  test('the two ROM tools give the same C_CT and uncertainty at every ratio from 1.2 to 11000', () => {
    const ratios = [1.2 - 1e-12, 1.2, 1.25, 2, 2.1, 2.75, 5.5, 5.5000001, 5.8, 6.5, 7, 7 + 1e-12, 7 + 1e-8, 50, 11000 / 4.389];
    for (const ratio of ratios) {
      const depth = ratio * 4.389;
      const f = ok({ water_depth_m: depth, draft_m: 4.389 }).result;
      const b = call('tug_rom31_beam_coefficients', {
        wind_area_m2: 2239, loa_m: 135.6, superstructure: 'centred', loading: 'full_load',
        water_depth_m: depth, lpp_m: 124.36, beam_m: 11.58, draft_m: 4.389,
      }).structuredContent.result;
      expect([b.c_ct, b.c_ct_uncertainty]).toEqual([f.c_ct, f.c_ct_uncertainty]);
    }
    // Below 1.2 neither gives a value: this tool says "not established", the beam tool refuses water_depth_m.
    expect(ok({ water_depth_m: 11, draft_m: 10 }).result.c_ct).toBeNull();
  });

  test('the shared function checks each length before division can coerce it', () => {
    const { currentTransverseFactor } = jest.requireActual('../../mcp-server/rom31-current');
    const invalid = [true, false, undefined, null, NaN, Infinity, 0, -1, 2n, '2', '2 m', 'P1D',
      new Date(2), [2], new Int32Array([2]), { masked: true }, { real: 2, imag: 1 }];
    for (const value of invalid) {
      expect(() => currentTransverseFactor(value, 0.5)).toThrow(RangeError);
      expect(() => currentTransverseFactor(10, value)).toThrow(RangeError);
    }
    expect(() => currentTransverseFactor(-20, -10)).toThrow(RangeError);
  });

  test('the shared function refuses ratios outside its domain; the tool refuses non-numbers', () => {
    const { currentTransverseFactor } = jest.requireActual('../../mcp-server/rom31-current');
    for (const [d, t] of [[NaN, 1], [1, NaN], [Infinity, 1], [1, 0], [1.1, 1], [true, true], [12n, 10n], [-12, -10 * 2]]) {
      expect(() => currentTransverseFactor(d, t)).toThrow();
    }
    expect(currentTransverseFactor(20, 10).value).toBe(2.61);
    for (const bad of [true, 'NaN', 'abc', 'Infinity', '1e400', '', '0x14', null, [], {}, '2026-01-01', 'P1D', 0, -20]) {
      expect(run({ water_depth_m: bad, draft_m: 10 }).isError).toBe(true);
      expect(run({ water_depth_m: 20, draft_m: bad }).isError).toBe(true);
    }
  });
});
