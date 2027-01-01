/**
 * line_sizing: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are worked by hand from continuity, Darcy-Weisbach with Swamee-Jain (1976) and
 * the API RP 14E erosional velocity formula, with ASME B36.10M bores from digitalmodel.process_piping.line_sizing.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const IN = 0.0254;
const WATER = {
  phase: 'liquid', flow_m3_s: 0.01, density_kg_m3: 998, viscosity_pa_s: 1e-3, length_m: 100,
  roughness_m: 4.5e-5, velocity_limit_m_s: 3.048,
};
const GAS = {
  phase: 'gas', flow_m3_s: 0.5, density_kg_m3: 50, viscosity_pa_s: 1.2e-5, length_m: 1000,
  roughness_m: 4.5e-5, inlet_pressure_pa_abs: 5e6, velocity_limit_m_s: 20,
};
const TWO_PHASE = {
  phase: 'two_phase', flow_m3_s: 0.05, density_kg_m3: 200, length_m: 100, roughness_m: 4.5e-5,
  erosional_c_us: 100, erosional_c_basis: 'continuous service, C = 100 chosen by the user', velocity_limit_m_s: 20,
};
const call = args => server().call('line_sizing', args);
const result = args => call(args).structuredContent.result;
const area = d => Math.PI * d * d / 4;
const swameeJain = (re, rr) => 0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2;

describe('line_sizing', () => {
  test('water at 0.01 m3/s and 3.048 m/s: NPS 2-1/2 Sch 40 is too fast, NPS 3 Sch 40 is chosen', () => {
    const d25 = (2.875 - 2 * 0.203) * IN; // NPS 2-1/2 Sch 40 bore, 2.469 in
    expect(0.01 / area(d25)).toBeGreaterThan(3.048); // 3.2374 m/s, rejected
    const d = (3.5 - 2 * 0.216) * IN; // NPS 3 Sch 40 bore, 3.068 in = 0.0779272 m
    const v = 0.01 / area(d);
    const re = 998 * v * d / 1e-3;
    const f = swameeJain(re, 4.5e-5 / d);
    const r = result(WATER);
    expect(r.nps).toBe(3);
    expect(r.schedule).toBe('40');
    expect(r.inner_diameter_m).toBeCloseTo(d, 12);
    expect(r.wall_thickness_m).toBeCloseTo(0.216 * IN, 12);
    expect(r.velocity_m_s).toBeCloseTo(v, 9); // 2.0967 m/s
    expect(r.reynolds).toBeCloseTo(re, 3);
    expect(r.regime).toBe('turbulent');
    expect(r.friction_factor).toBeCloseTo(f, 12);
    expect(r.pressure_drop_pa).toBeCloseTo(f * 100 / d * 998 * v * v / 2, 6); // 55,407 Pa
    expect(r.flow_method).toBe('darcy_weisbach');
  });

  test('gas without a budget reports integrated outlet velocity and labels the pressure estimate', () => {
    const d = (8.625 - 2 * 0.322) * IN; // NPS 8 Sch 40 bore, 7.981 in
    const v1 = 0.5 / area(d);
    const re = 50 * v1 * d / 1.2e-5;
    const f = swameeJain(re, 4.5e-5 / d);
    const dp = f * 1000 / d * 50 * v1 * v1 / 2;
    expect(dp / 5e6).toBeLessThan(0.1);
    const { result: r, warnings } = call(GAS).structuredContent;
    expect(r.nps).toBe(8);
    expect(r.flow_method).toBe('inlet_density');
    expect(r.pressure_drop_pa).toBeCloseTo(dp, 6); // 418,294 Pa
    expect(r.outlet_pressure_pa_abs).toBeCloseTo(5e6 - dp, 6);
    // Newton iteration on (s - 1)/x - ln(s) + f L/D = 0, s = (p2/p1)², x = ρ V1²/p1.
    expect(r.velocity_m_s).toBeCloseTo(v1 * 5e6 / 4561364.468732867, 9);
    expect(warnings.join(' ')).toMatch(/integrated isothermal pressure drop is 438,?636 Pa/);
    const { answer } = require('../../scripts/mcp/report-tools/line_sizing.js');
    const line = answer(GAS, r, String);
    expect(line).toContain(`${r.velocity_m_s} m/s`);
    expect(line).toMatch(/inlet-density estimate/i);
  });

  // Independent upper-pressure roots from the same dimensionless Newton equation above.
  test.each([
    {
      args: { ...GAS, flow_m3_s: 0.4, density_kg_m3: 5, length_m: 4.5, inlet_pressure_pa_abs: 2e5,
        velocity_limit_m_s: 93, maximum_pressure_drop_pa: 25000, candidate_nps: [3, 3.5] },
      small: 3, tooFast: 95.0557431828, chosen: 3.5, speed: 65.8445455066, drop: '9,522',
    },
    {
      args: { ...GAS, length_m: 1040, velocity_limit_m_s: 17, maximum_pressure_drop_pa: 500000 },
      small: 8, tooFast: 17.0502879117, chosen: 10, speed: 10.1023108182, drop: '135,631',
    },
  ])('gas rejects NPS $small on integrated outlet speed even when its drop fits the budget',
    ({ args, small, tooFast, chosen, speed, drop }) => {
      const { result: r, warnings } = call(args).structuredContent;
      expect(r.nps).toBe(chosen);
      expect(r.velocity_m_s).toBeCloseTo(speed, 8);
      expect(warnings.join(' ')).toContain(`${drop} Pa`);

      const { maximum_pressure_drop_pa, ...noBudget } = args;
      const onlySmall = { ...noBudget, candidate_nps: [small] };
      expect(call(onlySmall).isError).toBe(true);
      const relaxed = result({ ...onlySmall, maximum_pressure_drop_pa, velocity_limit_m_s: 100 });
      expect(relaxed.velocity_m_s).toBeCloseTo(tooFast, 8);
      expect(result({ ...onlySmall, velocity_limit_m_s: relaxed.velocity_m_s }).nps).toBe(small);
      expect(call({ ...onlySmall, velocity_limit_m_s: relaxed.velocity_m_s - 1e-8 }).isError).toBe(true);
    });

  test('two-phase: the API RP 14E erosional velocity governs, NPS 3-1/2 Sch 40 is chosen', () => {
    const ve = 0.3048 * 100 / Math.sqrt(200 / 16.01846337396); // 8.626 m/s
    const d3 = (3.5 - 2 * 0.216) * IN;
    expect(0.05 / area(d3)).toBeGreaterThan(ve); // NPS 3 at 10.48 m/s, rejected
    const d = (4.0 - 2 * 0.226) * IN; // NPS 3-1/2 Sch 40 bore, 3.548 in
    const r = result(TWO_PHASE);
    expect(r.nps).toBe(3.5);
    expect(r.erosional_velocity_m_s).toBeCloseTo(ve, 12);
    expect(r.velocity_m_s).toBeCloseTo(0.05 / area(d), 9); // 7.839 m/s
    expect(r.pressure_drop_pa).toBeNull();
    expect(r.flow_method).toBe('homogeneous_velocity_only');
  });

  test('the reply and public page cite RP 14E without the unverified equation number', () => {
    const { method } = call(TWO_PHASE).structuredContent;
    const reference = method.references.find(text => text.includes('API RP 14E'));
    const citation = method.citations.find(c => c.code_id === 'api-rp-14e');
    const { basis } = TOOLS.find(t => t.name === 'line_sizing').catalog.page;
    expect(reference).toContain('2.5(a)');
    expect(citation.section).toContain('2.5(a)');
    expect(basis).toContain('API RP 14E');
    expect([reference, citation.section, basis].join('\n')).not.toContain('2.14');
  });

  test('the upper Reynolds bound is inclusive and the refusal identifies it as assumed', () => {
    const args = { ...WATER, candidate_nps: [3], velocity_limit_m_s: 100 };
    const d = 3.5 * IN - 2 * 0.216 * IN;
    const v = 4 * args.flow_m3_s / (Math.PI * d ** 2);
    const atLimit = args.density_kg_m3 * v * d / 3e8;
    expect(result({ ...args, viscosity_pa_s: atLimit }).reynolds).toBe(3e8);
    const out = call({ ...args, viscosity_pa_s: 5e-7 });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toContain('Re exceeds the assumed screening bound 3e8');
  });

  test('refuses a two-phase pressure-drop budget, gas elevation and no feasible size', () => {
    expect(call({ ...TWO_PHASE, maximum_pressure_drop_pa: 1e5 }).isError).toBe(true);
    expect(call({ ...GAS, elevation_change_m: 10 }).isError).toBe(true);
    const out = call({ ...WATER, candidate_nps: [2] });
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out.content)).toMatch(/no candidate meets/);
  });

  test('direct calls refuse invalid fields before numeric coercion or candidate selection', () => {
    const { compute, inputSchema } = TOOLS.find(t => t.name === 'line_sizing');
    for (const key of Object.keys(inputSchema.properties)) {
      for (const bad of [false, true, null, NaN, Infinity, new Date(0), { masked: true }, { re: 1, im: 2 }]) {
        expect(() => compute({ ...GAS, [key]: bad })).toThrow(key);
      }
    }
    for (const key of [...inputSchema.required, 'viscosity_pa_s', 'inlet_pressure_pa_abs']) {
      const args = { ...GAS };
      delete args[key];
      expect(() => compute(args)).toThrow(key);
    }
    for (const bad of [false, null, NaN, '8', 'PT8S', '2026-12-30', '1+2j']) {
      expect(() => compute({ ...GAS, candidate_nps: [bad, 8] })).toThrow('candidate_nps');
    }
  });

  test('a malformed schedule cannot hide beside a valid one and a timestamp cannot justify C', () => {
    for (const invalid of ['2026-12-30', '2026-12-30T00:00:00Z', '12:30', 'PT1S', '1+2j', 'NaN', ' ']) {
      expect(call({ ...GAS, schedules: [invalid, '40'] }).isError).toBe(true);
      expect(call({ ...TWO_PHASE, erosional_c_basis: invalid }).isError).toBe(true);
    }
  });

  test('gas below 10 % drop: a line with no subcritical isothermal solution is refused, not passed', () => {
    // Second reader, round 2, point 1. NPS 3 Sch 40: D = 0.0779272 m, V1 = 0.7 / (π D² / 4) = 146.7675 m/s,
    // x = ρ V1² / p1 = 0.538518, largest resistance with a subcritical root 1/x - 1 + ln x = 0.238014,
    // f L / D = 0.267820 > 0.238014, so the isothermal equation has no subcritical root although Δp / p1 = 0.0721.
    const d = (3.5 - 2 * 0.216) * IN;
    const v1 = 0.7 / area(d);
    const x = 5 * v1 * v1 / 2e5;
    const resistance = swameeJain(5 * v1 * d / 1.2e-5, 4.5e-5 / d) * 1.2 / d;
    expect(1 / x - 1 + Math.log(x)).toBeCloseTo(0.238014, 6);
    expect(resistance).toBeCloseTo(0.267820, 6);
    const out = call({
      phase: 'gas', flow_m3_s: 0.7, density_kg_m3: 5, viscosity_pa_s: 1.2e-5, length_m: 1.2, roughness_m: 4.5e-5,
      inlet_pressure_pa_abs: 2e5, velocity_limit_m_s: 170, candidate_nps: [3],
    });
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out.content)).toMatch(/no subcritical isothermal solution/);
  });

  test('gas below 10 % drop: the pressure budget is checked against the integrated isothermal drop', () => {
    // Second reader, round 2, point 1. NPS 8: inlet-density estimate 418,293.66 Pa, integrated drop 438,635.53 Pa
    // (independent root of p1² - p2² = G² (p1/ρ1)(f L/D + 2 ln(p1/p2))), above a 430,000 Pa budget. NPS 10: estimate
    // 128,517.75 Pa, integrated 130,344.29 Pa, within it.
    const r = result({ ...GAS, maximum_pressure_drop_pa: 430000 });
    expect(r.nps).toBe(10);
    expect(r.flow_method).toBe('inlet_density');
    expect(r.pressure_drop_pa).toBeCloseTo(128517.754, 2);
    const reply = call({ ...GAS, maximum_pressure_drop_pa: 430000 }).structuredContent;
    expect(reply.warnings.join(' ')).toMatch(/integrated isothermal pressure drop is 130,?344/);
  });

  test('the erosional constant is labelled in US customary units everywhere', () => {
    // Second reader, round 2, point 2: C = Ve sqrt(ρ) is ft/s times sqrt(lb/ft³), not dimensionless.
    const tool = TOOLS.find(t => t.name === 'line_sizing');
    expect(tool.inputSchema.properties.erosional_c_us.description).toMatch(/\[ft\/s \(lb\/ft3\)\^0\.5\]/);
    const { labels } = require('../../scripts/mcp/report-tools/line_sizing.js');
    expect(labels.erosional_c_us[2]).not.toBe('—');
  });

  test('Schedule 10 below NPS 14 is refused before selection: smaller Schedule 10 sizes are not held', () => {
    // Second reader, round 2, point 3: the table holds Schedule 10 only for NPS 14 to 36, so the water example
    // with schedules ["10"] would return NPS 14 where NPS 2-1/2 Sch 10 (bore 2.635 in, V = 2.842 m/s) meets 3.048 m/s.
    const out = call({ ...WATER, schedules: ['10'] });
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out.content)).toMatch(/Schedule 10 is held only for NPS 14 to 36/);
    expect(result({ ...WATER, schedules: ['SCH 10'], candidate_nps: [14, 16] }).nps).toBe(14);
  });

  test('NPS 3-1/2 XXS is flagged and a skipped smaller size is named', () => {
    const xxs = call({ ...WATER, schedules: ['XXS'] }).structuredContent;
    expect(xxs.result.nps).toBe(3.5);
    expect(xxs.warnings.join(' ')).toMatch(/NPS 3\.5 XXS/);
    // Sch 120 is held from NPS 4: NPS 3 is skipped, and the reply says so.
    const r = call({ ...WATER, schedules: ['120'], candidate_nps: [3, 4] }).structuredContent;
    expect(r.result.nps).toBe(4);
    expect(r.warnings.join(' ')).toMatch(/not held, so not tried: NPS 3 \(120\)/);
  });

  test('two-phase: the reply and report say the pressure drop was not calculated, not that there is none', () => {
    // Second reader, round 2, point 4.
    const reply = call(TWO_PHASE).structuredContent;
    const text = [reply.method, ...reply.validity_range, ...reply.warnings].join(' ');
    expect(text).not.toMatch(/no pressure drop/i);
    expect(text).toMatch(/Two-phase pressure drop is not calculated/);
    const { answer } = require('../../scripts/mcp/report-tools/line_sizing.js');
    const line = answer(TWO_PHASE, reply.result, String);
    expect(line).toMatch(/Two-phase pressure drop was not calculated\./);
    expect(line).not.toMatch(/no pressure drop/);
  });

  test('names its engine and states its limits', () => {
    const tool = TOOLS.find(t => t.name === 'line_sizing');
    expect(tool.portedFrom).toEqual(['digitalmodel.process_piping.line_sizing.size_line']);
    expect(tool.evidence.known_limits.length).toBeGreaterThan(0);
  });
  test('the Inputs page states what the endpoint does with text in numeric fields', () => {
    const fs = require('fs');
    const page = fs.readFileSync(require('path').join(__dirname, '..', '..', 'docs', 'mcp', 'tools', 'line_sizing.md'), 'utf8');
    expect(page).toContain('reads plain-number text such as "0.01" as that number');
    expect(page).not.toMatch(/refuses[^.]*numeric strings/);
    // Plain-number text is read as the number (coerce.js): same reply as the water example.
    const asNumber = result(WATER);
    expect(result({ ...WATER, flow_m3_s: '0.01' })).toEqual(asNumber); // NPS 3 Sch 40, 2.096679 m/s
    expect(result({ ...WATER, velocity_limit_m_s: ' 3.048 ' })).toEqual(asNumber);
    expect(result({ ...WATER, candidate_nps: ['3', '4'] }).nps).toBe(3);
    expect(result({ ...WATER, candidate_nps: '[3,4]' }).nps).toBe(3);
    // Nulls, booleans, objects and other text stay refused.
    for (const bad of [null, true, {}, '1 m', 'NaN', '1,000', '2026-12-31', '12:00', '']) {
      expect(call({ ...WATER, flow_m3_s: bad }).isError).toBe(true);
    }
  });
});
