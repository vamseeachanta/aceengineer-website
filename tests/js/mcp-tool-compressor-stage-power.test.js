/**
 * compressor_stage_power: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the three golden cases of digitalmodel issue 7837: the legacy workbooks' own formulas evaluated with
 * synthetic inputs, as pinned in digitalmodel tests/production_engineering/test_gas_compressor.py (6 decimals). They are
 * independent of this tool. The reciprocating power of case 1 is also worked by hand in the PR.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

// q, T1, p1, sg, p2, k, E_o, Tb, pb
const args = ([q, t1, p1, sg, p2, k, eo, tb, pb]) => ({
  rate_mmscfd: q, suction_t_f: t1, suction_p_psia: p1, discharge_p_psia: p2, gas_sg: sg, k_ratio: k,
  reciprocating_efficiency: eo, base_t_f: tb, base_p_psia: pb,
});
const INPUTS = [
  [24, 80, 150, 0.66, 450, 1.28, 0.82, 60, 14.7],
  [50, 95, 400, 0.72, 1100, 1.27, 0.78, 60, 14.7],
  [10, 60, 80, 0.62, 300, 1.31, 0.84, 60, 14.73],
];
const GOLDEN = {
  cen_inlet_acfm: [1696.153846, 1361.929087, 1278.645833],
  cen_ep_first: [0.710113, 0.707159, 0.706309],
  cen_t2_first_f: [297.479122, 292.268454, 349.703964],
  z1: [0.973603, 0.924261, 0.985776],
  cen_z2: [0.979404, 0.943012, 0.991471],
  cen_inlet_corrected_acfm: [1656.231308, 1263.116578, 1263.770555],
  cen_ep: [0.709793, 0.706145, 0.706152],
  cen_exponent: [0.308189, 0.301069, 0.335114],
  cen_t2_f: [297.594945, 292.597065, 349.783965],
  cen_gas_hp: [2004.360225, 3732.319140, 1042.691529],
  cen_brake_hp: [2054.360225, 3782.319140, 1092.691529],
  cen_poly_head_ft_lbf_lbm: [55617.512169, 45311.534404, 73412.585396],
  rec_hp_per_mmscfd: [55.685779, 49.124871, 68.048333],
  rec_brake_hp: [1629.827664, 3149.030173, 810.099204],
  rec_t2_f: [222.352778, 217.049232, 247.800207],
  rec_t_avg_f: [151.176389, 156.024616, 153.900103],
  rec_cp_btu_lbmol_f: [9.751764, 10.640246, 9.219001],
};

describe('compressor_stage_power', () => {
  const { call } = server();
  const run = a => call('compressor_stage_power', a);
  const ok = a => {
    const reply = run(a);
    expect(reply.isError).toBeFalsy();
    return reply.structuredContent.result;
  };

  test.each([0, 1, 2])('digitalmodel #7837 golden case %i (centrifugal fields as revised by #8842)', i => {
    const r = ok(args(INPUTS[i]));
    for (const [field, values] of Object.entries(GOLDEN)) {
      // rel 1e-6, or half a unit of the 6th decimal the issue rounds to.
      const tol = Math.max(1e-6 * Math.abs(values[i]), 5e-7);
      expect([field, Math.abs(r[field] - values[i]) <= tol]).toEqual([field, true]);
    }
  });

  test('base conditions default to 60 degF and 14.7 psia', () => {
    const [q, t1, p1, sg, p2, k, eo] = INPUTS[0];
    const given = ok(args(INPUTS[0]));
    const a = args([q, t1, p1, sg, p2, k, eo]);
    delete a.base_t_f;
    delete a.base_p_psia;
    expect(ok(a)).toEqual(given);
  });

  test.each([
    ['base_t_f', 32],
    ['base_p_psia', 14.73],
    ['base_p_psia', 7.35],
  ])('heat is not reported at a base other than 14.7 psia and 60 degF (%s = %p)', (field, value) => {
    const reply = run({ ...args(INPUTS[0]), [field]: value });
    expect(reply.isError).toBeFalsy();
    const { result, warnings } = reply.structuredContent;
    expect(result.rec_heat_btu_d).toBeNull();
    expect(Number.isFinite(result.rec_brake_hp)).toBe(true);
    expect(warnings.join(' ')).toMatch(/rec_heat_btu_d is not reported.*14\.7 psia and 60 degF/);
  });

  test.each(require('../parity/mcp-parity/compressor_stage_power.json').cases)(
    'withholds the engine heat but keeps the mean specific heat for $label',
    ({ arguments: input }) => {
      const { result, method, warnings } = run(input).structuredContent;
      expect(result.rec_heat_btu_d).toBeNull();
      expect(warnings.join(' ')).toMatch(/rec_heat_btu_d.*half the temperature rise/);
      expect(method.description).not.toContain('heat = 2640');
      const meanF = (input.suction_t_f + result.rec_t2_f) / 2;
      expect(result.rec_cp_btu_lbmol_f).toBeCloseTo(14 * input.gas_sg + 0.01 * (meanF - 100), 10);
    },
  );

  test('the report identifies the withheld heat field', () => {
    const labels = require('../../scripts/mcp/report-labels');
    expect(labels.rec_heat_btu_d[0]).toMatch(/withheld/);
  });

  test('direct calls refuse invalid scalars by name before any arithmetic or defaults', () => {
    const { compute, inputSchema } = toolNamed('compressor_stage_power');
    const input = args(INPUTS[0]);
    for (const field of Object.keys(inputSchema.properties)) {
      for (const value of [true, false, null, undefined, NaN, Infinity, '24', 'bad', '2026-12-30', 'PT1H',
        new Date(0), { re: 1, im: 2 }, [null], new Int32Array([1])]) {
        expect(() => compute({ ...input, [field]: value })).toThrow(field);
      }
    }
    for (const field of inputSchema.required) {
      const missing = { ...input };
      delete missing[field];
      expect(() => compute(missing)).toThrow(field);
    }
    expect(() => compute({ ...input, discharge_p_psia: input.suction_p_psia })).toThrow('discharge_p_psia');
  });

  test('the method states that T_avg in the cp expression is in degF, not degR', () => {
    const method = run(args(INPUTS[0])).structuredContent.method.description;
    expect(method).toMatch(/cp = 14 sg \+ 0\.01 \(T_avg - 100\) Btu\/\(lbmol degF\) with T_avg in degF/);
    expect(method).toMatch(/except T_avg in the cp expression, which is in degF/);
    // cp of the example uses T_avg = 151.176389 degF: 14 x 0.66 + 0.01 x 51.176389 = 9.751764.
    expect(ok(args(INPUTS[0])).rec_cp_btu_lbmol_f).toBeCloseTo(9.751764, 6);
  });

  test('a ratio near one gives no gas power, only the 50 hp allowance', () => {
    const r = ok({ ...args(INPUTS[0]), discharge_p_psia: 150 * (1 + 1e-9) });
    expect(r.cen_gas_hp).toBeCloseTo(0, 4);
    expect(r.cen_brake_hp).toBeCloseTo(50, 4);
    expect(r.rec_brake_hp).toBeCloseTo(0, 4);
  });

  test('a discharge pressure at or below suction is refused by name', () => {
    const reply = run({ ...args(INPUTS[0]), discharge_p_psia: 150 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/discharge_p_psia: must exceed suction_p_psia/);
  });

  // The reviewer's states: Tpr = (T1 + 460)/(169 + 314 sg), Ppr = p/(708.75 - 57.5 sg).
  test.each([
    [2, -100, 500, 1500, '0.4517'], // 360/797
    [2, 100, 1000, 3000, '0.7026'], // 560/797
    [0.65, -100, 500, 1500, '0.9649'], // 360/373.1
  ])('a suction reduced temperature below 1 is refused by name (sg %p, %p degF)', (sg, t1, p1, p2, tpr) => {
    const reply = run({ ...args(INPUTS[0]), gas_sg: sg, suction_t_f: t1, suction_p_psia: p1, discharge_p_psia: p2 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(`suction_t_f: the suction reduced temperature is ${tpr}, below the assumed`);
    const { compute } = toolNamed('compressor_stage_power');
    expect(() => compute({ ...args(INPUTS[0]), gas_sg: sg, suction_t_f: t1 })).toThrow('suction_t_f');
  });

  test('a suction reduced temperature of exactly 1 is accepted (sg 1, 23 degF: 483/483)', () => {
    expect(Number.isFinite(ok({ ...args(INPUTS[0]), gas_sg: 1, suction_t_f: 23 }).cen_brake_hp)).toBe(true);
    expect(run({ ...args(INPUTS[0]), gas_sg: 1, suction_t_f: 22.99 }).isError).toBe(true);
  });

  const rangeWarning = a => run(a).structuredContent.warnings.filter(w => /assumed Hall-Yarborough range/.test(w));
  test('a state outside the assumed range adds a warning naming it', () => {
    // sg 0.6: Ppc = 674.25 psia, 20000/674.25 = 29.663 at discharge.
    expect(rangeWarning({ ...args(INPUTS[0]), gas_sg: 0.6, suction_p_psia: 10000, discharge_p_psia: 20000 }))
      .toEqual([expect.stringContaining('discharge (Tpr 1.905, Ppr 29.663)')]);
    // sg 2 at 400 degF suction (Tpr 860/797 = 1.079), base 520/797 = 0.652.
    expect(rangeWarning({ ...args(INPUTS[0]), gas_sg: 2, suction_t_f: 400, suction_p_psia: 1000, discharge_p_psia: 3000 }))
      .toEqual([expect.stringContaining('base (Tpr 0.652, Ppr 0.025)')]);
    for (const input of INPUTS) expect(rangeWarning(args(input))).toEqual([]);
  });

  test('the public tool table marks both method sources as unconfirmed', () => {
    const { basis } = toolNamed('compressor_stage_power').catalog.page;
    expect(basis).toMatch(/Guo, Lyons and Ghalambor.*GPSA polytropic relations.*not confirmed against either edition/);
  });

  test('the stated validity range is marked assumed', () => {
    const { validity_range: range } = toolNamed('compressor_stage_power').compute(args(INPUTS[0]));
    expect(range.join(' ')).toMatch(/assumed valid for reduced temperatures of 1 to 3 and reduced pressures up to 24 \(assumed/);
  });
});
