/**
 * swab_surge_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are worked by hand from the closed forms, not taken from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// 5-in pipe, 4.276-in ID, 8.5-in hole, 10,000 ft TVD, 12 ppg, PV 30 cP, YP 15 lbf/100 ft2; pore 11, fracture 13.5.
const BASE = {
  pipe_od_in: 5, pipe_id_in: 4.276, hole_diameter_in: 8.5, mud_density_ppg: 12, tvd_ft: 10000,
  plastic_viscosity_cp: 30, yield_point_lbf_100ft2: 15, trip_speed_ft_min: 90,
  pore_pressure_emw_ppg: 11, fracture_emw_ppg: 13.5,
};
const call = args => server().call('swab_surge_screen', args);

describe('swab_surge_screen', () => {
  const tool = () => TOOLS.find(t => t.name === 'swab_surge_screen');

  test('closed pipe at 90 ft/min: V_e, dp and EMW by hand', () => {
    const r = call(BASE).structuredContent.result;
    const factor = 0.45 + 25 / (72.25 - 25);
    const vE = 90 * factor;
    const dp = (30 * vE / (59850 * 3.5 ** 2) + 15 / (200 * 3.5)) * 10000;
    expect(r.effective_velocity_ft_min).toBeCloseTo(vE, 10);
    expect(r.pressure_psi).toBeCloseTo(dp, 9);
    expect(r.pressure_psi).toBeCloseTo(250.343, 3);
    expect(r.surge_emw_ppg).toBeCloseTo(12 + dp / 520, 12);
    expect(r.swab_emw_ppg).toBeCloseTo(12 - dp / 520, 12);
  });

  test('open pipe: the steel area shares the displacement with the bore', () => {
    const r = call({ ...BASE, pipe_end: 'open' }).structuredContent.result;
    const id2 = 4.276 ** 2;
    expect(r.effective_velocity_ft_min).toBeCloseTo(90 * (0.45 + (25 - id2) / (72.25 - 25 + id2)), 10);
  });

  test('pipe at rest: no swab or surge pressure', () => {
    const r = call({ ...BASE, trip_speed_ft_min: 0 }).structuredContent.result;
    expect(r.pressure_psi).toBe(0);
    expect(r.surge_emw_ppg).toBe(12);
    expect(r.swab_emw_ppg).toBe(12);
  });

  test('the swab-limited and surge-limited speeds just use the pore and fracture margins', () => {
    const limits = call(BASE).structuredContent.result;
    const atSwab = call({ ...BASE, trip_speed_ft_min: limits.swab_limited_ft_min }).structuredContent.result;
    expect(atSwab.swab_emw_ppg).toBeCloseTo(11, 10);
    // A 0.5 ppg fracture margin keeps the surge-limited speed inside the 1,000 ft/min schema limit.
    const tight = { ...BASE, fracture_emw_ppg: 12.5 };
    const surgeLimit = call(tight).structuredContent.result.surge_limited_ft_min;
    const atSurge = call({ ...tight, trip_speed_ft_min: surgeLimit }).structuredContent.result;
    expect(atSurge.surge_emw_ppg).toBeCloseTo(12.5, 10);
    expect(limits.governing_ft_min).toBe(Math.min(limits.swab_limited_ft_min, limits.surge_limited_ft_min));
  });

  test('no swab margin: the swab-limited speed is 0 and the tool says why', () => {
    const env = call({ ...BASE, pore_pressure_emw_ppg: 12 }).structuredContent;
    expect(env.result.swab_limited_ft_min).toBe(0);
    expect(env.result.governing_ft_min).toBe(0);
    expect(env.warnings.join(' ')).toMatch(/no swab margin/);
  });

  test('yield pressure blocks pulling out but allows running in', () => {
    const { result, warnings } = call({ ...BASE, yield_point_lbf_100ft2: 40, pore_pressure_emw_ppg: 11.9 }).structuredContent;
    // 40 x 10000 / (200 x 3.5) = 571.429 psi, between the 52 and 780 psi margins.
    expect(result.swab_limited_ft_min).toBe(0);
    expect(result.surge_limited_ft_min).toBeCloseTo(520.603, 3);
    expect(result.surge_emw_ppg).toBeCloseTo(13.168242, 6);
    expect(warnings).toContainEqual(expect.stringMatching(/yield-point pressure.*swab margin.*pulling out/i));
    expect(warnings.join(' ')).not.toMatch(/running in|either direction|no moving speed/i);
  });

  test('yield pressure blocks running in but allows pulling out', () => {
    const { result, warnings } = call({ ...BASE, fracture_emw_ppg: 12.1 }).structuredContent;
    expect(result.surge_limited_ft_min).toBe(0);
    expect(result.swab_limited_ft_min).toBeCloseTo(763.075, 3);
    expect(result.swab_emw_ppg).toBeCloseTo(11.518572, 6);
    expect(warnings).toContainEqual(expect.stringMatching(/yield-point pressure.*surge margin.*running in/i));
    expect(warnings.join(' ')).not.toMatch(/pulling out|either direction|no moving speed/i);
  });

  test('yield pressure at the larger margin blocks both directions, even when checking from rest', () => {
    // 54.6 x 10000 / (200 x 3.5) = 780 psi, exactly the fracture margin.
    const { result, warnings } = call({ ...BASE, yield_point_lbf_100ft2: 54.6, trip_speed_ft_min: 0 }).structuredContent;
    expect(result.swab_limited_ft_min).toBe(0);
    expect(result.surge_limited_ft_min).toBe(0);
    expect(warnings).toContainEqual(expect.stringMatching(/yield-point pressure.*both margins.*neither direction/i));
  });

  test('an absent swab margin does not hide a yield-limited surge warning', () => {
    const args = { ...BASE, pore_pressure_emw_ppg: 12, fracture_emw_ppg: 12.1, trip_speed_ft_min: 0 };
    const { warnings } = call(args).structuredContent;
    expect(warnings.join(' ')).toMatch(/no swab margin/);
    expect(warnings).toContainEqual(expect.stringMatching(/yield-point pressure.*surge margin.*running in/i));
  });

  test('a trip speed that swabs below the pore pressure is flagged', () => {
    const env = call({ ...BASE, trip_speed_ft_min: 900 }).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/below the pore pressure 11 ppg: influx/);
  });

  test.each([0, -0])('refuses plastic viscosity %p at the input boundary', plastic_viscosity_cp => {
    const env = call({ ...BASE, plastic_viscosity_cp });
    expect(env.isError).toBe(true);
    expect(env.content[0].text).toMatch(/plastic_viscosity_cp: must be greater than 0 cP/);
  });

  test('refuses an underflowed pressure slope instead of reporting two zero speed limits', () => {
    const reply = call({ ...BASE, plastic_viscosity_cp: 1e-320 });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/plastic_viscosity_cp.*numeric range/);
  });

  test('the catalogue and the calculation compare friction lengths with other assumptions fixed', () => {
    const { tools } = require('../../mcp-server/catalogue.json');
    const { known_limits } = tools.find(t => t.name === 'swab_surge_screen');
    const length = known_limits.find(line => line.includes('deviated well'));
    expect(length).toMatch(/TVD.*other model assumptions held constant.*lower.*measured depth/);
    expect(call(BASE).structuredContent.assumptions).toContain(length);
  });

  test('names its engine and states its limits', () => {
    expect(tool().portedFrom).toEqual([
      'digitalmodel.well.drilling.swab_surge.SwabSurge.evaluate',
      'digitalmodel.well.drilling.swab_surge.SwabSurge.max_safe_trip_speed',
    ]);
    const env = call(tool().example).structuredContent;
    expect(env.validity_range.join(' ')).toMatch(/no transient \(acoustic\) surge/);
    expect(env.method.references.join(' ')).toMatch(/SPE-1546-G/);
  });
});
