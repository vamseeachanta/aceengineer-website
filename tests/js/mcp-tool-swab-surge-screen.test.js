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

// Laminar critical trip speed by hand: Re = 927.687 rho V D / (PV + 4.987527 YP D / V) = 2100, V in ft/s, D = Dh - Dod
// (927.687 = 119.826427 x 0.3048 x 0.0254 / 0.001; 4.987527 = 0.478802589 x 0.0254 / (8 x 0.3048) x 1000).
// Example: 38,962.84 V^2 - 63,000 V - 549,874.8 = 0, V = 4.651172 ft/s, V_e = 279.070 ft/min, Vp = 285.027 ft/min.
const V_CRIT_EXAMPLE = 279.0703184 / (0.45 + 25 / 47.25);
const reynolds = (rho, pv, yp, d, vE) => 927.6866142 * rho * (vE / 60) * d / (pv + 4.987527 * yp * d / (vE / 60));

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

  test('laminar limits below the critical speed just use the pore and fracture margins', () => {
    // A 0.5 ppg pore margin: (260 - 214.286) / 0.400635 = 114.105 ft/min, below the 285.027 ft/min critical speed.
    const swabTight = { ...BASE, pore_pressure_emw_ppg: 11.5 };
    const limits = call(swabTight).structuredContent.result;
    expect(limits.swab_limited_ft_min).toBeCloseTo(114.105, 3);
    const atSwab = call({ ...swabTight, trip_speed_ft_min: limits.swab_limited_ft_min }).structuredContent.result;
    expect(atSwab.swab_emw_ppg).toBeCloseTo(11.5, 10);
    // A 0.5 ppg fracture margin gives the same 114.105 ft/min running-in limit.
    const tight = { ...BASE, fracture_emw_ppg: 12.5 };
    const surgeLimit = call(tight).structuredContent.result.surge_limited_ft_min;
    const atSurge = call({ ...tight, trip_speed_ft_min: surgeLimit }).structuredContent.result;
    expect(atSurge.surge_emw_ppg).toBeCloseTo(12.5, 10);
    expect(limits.governing_ft_min).toBe(Math.min(limits.swab_limited_ft_min, limits.surge_limited_ft_min));
  });

  test('the report distinguishes a pressure limit below the critical speed from the ceiling', () => {
    const { answer } = require('../../scripts/mcp/report-answer');
    const inputs = { ...BASE, pore_pressure_emw_ppg: 11.5 };
    const { result } = call(inputs).structuredContent;
    expect(answer({ tool: 'swab_surge_screen', inputs, result }))
      .toContain('114.1 ft/min pulling out and 285 ft/min running in. Neither limit exceeds the laminar critical trip speed of 285 ft/min.');
  });

  test('the catalogue identifies the hand calculation behind the golden speed limits', () => {
    const { tools } = require('../../mcp-server/catalogue.json');
    const { comparator } = tools.find(t => t.name === 'swab_surge_screen').checked_against;
    expect(comparator).toMatch(/digitalmodel.*critical trip speed calculated by hand/);
  });

  test('each engine limit is preserved up to the critical speed, including uncapped parity cases', () => {
    const { cases } = require('../parity/mcp-parity/swab_surge_screen.json');
    for (const { arguments: inputs, expected } of cases) {
      const { result } = call(inputs).structuredContent;
      for (const field of ['swab_limited_ft_min', 'surge_limited_ft_min', 'governing_ft_min']) {
        expect(result[field]).toBeCloseTo(Math.min(expected[field], result.laminar_critical_trip_speed_ft_min), 8);
      }
    }
  });

  test('the example limits are capped at the laminar critical trip speed, with a warning per direction', () => {
    const { result, warnings } = call(BASE).structuredContent;
    expect(result.laminar_critical_trip_speed_ft_min).toBeCloseTo(V_CRIT_EXAMPLE, 5);
    expect(result.laminar_critical_trip_speed_ft_min).toBeCloseTo(285.027, 3);
    expect(reynolds(12, 30, 15, 3.5, result.laminar_critical_trip_speed_ft_min * (0.45 + 25 / 47.25))).toBeCloseTo(2100, 4);
    // Laminar algebra 763.075 (swab) and 1,412.046 (surge) both lie above 285.027.
    expect(result.swab_limited_ft_min).toBeCloseTo(285.027, 3);
    expect(result.surge_limited_ft_min).toBeCloseTo(285.027, 3);
    expect(result.governing_ft_min).toBeCloseTo(285.027, 3);
    expect(warnings).toContainEqual(expect.stringMatching(/laminar pulling-out \(swab\) limit 763\.1 ft\/min lies in turbulent flow.*capped.*285\.0 ft\/min/));
    expect(warnings).toContainEqual(expect.stringMatching(/laminar running-in \(surge\) limit 1412\.0 ft\/min lies in turbulent flow/));
    expect(warnings.join(' ')).not.toMatch(/At 90 ft\/min the annular Reynolds/);
  });

  test('600 ft/min: turbulent annular flow is warned, the laminar pressure is under-predicted', () => {
    const { result, warnings } = call({ ...BASE, trip_speed_ft_min: 600 }).structuredContent;
    // V_e = 587.460 ft/min = 9.791 ft/s; mu_a = 30 + 4.987527 x 15 x 3.5 / 9.791 = 56.74 cP; Re = 6,723.
    expect(reynolds(12, 30, 15, 3.5, result.effective_velocity_ft_min)).toBeCloseTo(6722.99, 1);
    expect(result.pressure_psi).toBeCloseTo(454.666, 3);
    expect(warnings).toContainEqual(expect.stringMatching(/At 600 ft\/min the annular Reynolds number is about 6723, above 2100.*under-predicted/));
  });

  test('a trip speed at the critical speed is not warned as turbulent; just above it is', () => {
    const at = call({ ...BASE, trip_speed_ft_min: 285.027 }).structuredContent.warnings.join(' ');
    expect(at).not.toMatch(/annular Reynolds number is about/);
    const above = call({ ...BASE, trip_speed_ft_min: 285.03 }).structuredContent.warnings.join(' ');
    expect(above).toMatch(/At 285\.03 ft\/min the annular Reynolds number is about 2100/);
  });

  test('mud weight below the pore pressure: underbalanced at rest, running-in limit capped', () => {
    const { result, warnings } = call({ ...BASE, mud_density_ppg: 10 }).structuredContent;
    expect(warnings.join(' ')).toMatch(/underbalanced at rest/);
    // rho 10: 32,469.03 V^2 - 63,000 V - 549,874.8 = 0, V = 5.198224 ft/s, V_e = 311.893 ft/min, Vp = 318.551 ft/min.
    expect(result.surge_limited_ft_min).toBe(result.laminar_critical_trip_speed_ft_min);
    expect(result.surge_limited_ft_min).toBeCloseTo(318.551, 3);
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
    // Laminar 520.603 ft/min lies above the YP-40 critical speed 428.731 ft/min, so the limit is capped there.
    expect(result.surge_limited_ft_min).toBeCloseTo(428.731, 3);
    expect(warnings).toContainEqual(expect.stringMatching(/laminar running-in \(surge\) limit 520\.6 ft\/min/));
    expect(result.surge_emw_ppg).toBeCloseTo(13.168242, 6);
    expect(warnings).toContainEqual(expect.stringMatching(/yield-point pressure.*swab margin.*pulling out/i));
    expect(warnings.join(' ')).not.toMatch(/running in|either direction|no moving speed/i);
  });

  test('yield pressure blocks running in but allows pulling out', () => {
    const { result, warnings } = call({ ...BASE, fracture_emw_ppg: 12.1 }).structuredContent;
    expect(result.surge_limited_ft_min).toBe(0);
    expect(result.swab_limited_ft_min).toBeCloseTo(285.027, 3);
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

  // digitalmodel c264f79061 (#9890, 2 Jan 2027) added SwabSurge.flow_regime and capped limits, so public text must not
  // say the engine lacks a flow-regime check (second reader, round 4).
  test('public text does not say the engine lacks a flow-regime check', () => {
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', '..');
    const files = ['docs/mcp/tools/swab_surge_screen.md', 'mcp-server/tools/swab-surge-screen.js',
      'scripts/mcp-parity/cases/swab_surge_screen.json', 'tests/parity/mcp-parity/swab_surge_screen.json',
      'tests/js/fixtures/mcp-golden/swab_surge_screen.json'];
    for (const file of files) {
      const text = fs.readFileSync(path.join(root, file), 'utf8');
      expect([file, text.match(/engine (does not have|has none|has no (flow-)?regime)|digitalmodel does not have/)])
        .toEqual([file, null]);
      expect([file, text.includes('c264f79061')]).toEqual([file, true]);
    }
  });
});
