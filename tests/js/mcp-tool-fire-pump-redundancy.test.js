const { server, toolNamed } = require('./mcp-tools/_helpers');

describe('fire_pump_redundancy (screen_pump_redundancy, digitalmodel #7720)', () => {
  const CURVE = { standard: 'vendor pump curve', edition: 'rev A', clause: 'test record' };
  const CRITERIA = {
    required_independent_systems: 2, capacity_fraction: 1,
    redundancy_basis: { standard: 'project basis', edition: 'rev 1', clause: 'fire pumps' },
  };
  const pump = (name, flow, head, power, driver) => ({
    name, flow_m3_h: flow, head_m: head, common_mode: { power, driver }, basis: CURVE,
  });
  const tool = toolNamed('fire_pump_redundancy');
  const demand = toolNamed('fire_water_demand');
  const { demand_m3_h, pump_discharge_pressure_kpa, pump_head_m } =
    server().call(demand.name, demand.example).structuredContent.result;
  const duty = { demand_m3_h, pump_discharge_pressure_kpa, density_kg_m3: demand.example.ring_main.density_kg_m3 };
  const run = extra => server().call('fire_pump_redundancy', { ...duty, ...CRITERIA, ...extra });

  test('two independent full-capacity systems meet a requirement of two', () => {
    const r = run({
      pump_systems: [pump('P1', 450, 120, 'gen 1', 'diesel A'), pump('P2', 450, 120, 'gen 2', 'diesel B')],
    }).structuredContent.result;
    const check = r.pump_redundancy;
    // f x Q = 1 x 420 m3/h; the head each system must reach is the pump head of the ring main.
    expect(check.required_flow_m3_h).toBeCloseTo(420, 9);
    expect(check.required_head_m).toBe(pump_head_m);
    expect(check.independent_set).toEqual(['P1', 'P2']);
    expect(check.meets_requirement).toBe(true);
    expect(check.shortfall).toBe(0);
    expect(check.common_mode_pairs).toEqual([]);
  });

  test.each([
    ['Außenbereich 1', 'AUẞENBEREICH 1'],
    ['ΑΣ', 'Ασ'], // Folding is independent of word position, unlike lowercasing a final sigma.
    ['Straẞe\u00851', 'STRASSE1'],
  ])('a shared fire area %s / %s leaves just one independent pump', (first, second) => {
    const pumps = [pump('P1', 450, 120, 'gen 1', 'diesel A'), pump('P2', 450, 120, 'gen 2', 'diesel B')];
    pumps[0].common_mode.fire_area = first;
    pumps[1].common_mode.fire_area = second;
    const check = run({ pump_systems: pumps }).structuredContent.result.pump_redundancy;
    expect(check).toMatchObject({
      independent_set: ['P1'], meets_requirement: false, shortfall: 1,
      common_mode_pairs: [['P1', 'P2', ['fire_area']]],
    });
  });

  test('default case folding keeps dotless i distinct from I', () => {
    const check = run({
      pump_systems: [pump('P1', 450, 120, 'I', 'd1'), pump('P2', 450, 120, 'ı', 'd2')],
    }).structuredContent.result.pump_redundancy;
    expect(check.independent_set).toEqual(['P1', 'P2']);
  });

  test('a category named __proto__ counts like any other shared source', () => {
    const pumps = [pump('P1', 450, 120, 'g1', 'd1'), pump('P2', 450, 120, 'g2', 'd2')];
    for (const p of pumps) p.common_mode = { ['__proto__']: 'same bus' };
    const check = run({ pump_systems: pumps }).structuredContent.result.pump_redundancy;
    expect(check.common_mode_pairs).toEqual([['P1', 'P2', ['__proto__']]]);
    expect(check.meets_requirement).toBe(false);
  });

  test.each([
    [{}, 'at least 1'],
    [Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i, 'shared'])), 'at most 10'],
    [{ power: 'x'.repeat(101) }, 'at most 100'],
    [{ power: '' }, 'at least 1'],
    [{ power: true }, 'string'],
    [{ power: null }, 'must be a string'],
    [{ power: '\ud800' }, 'Unicode'],
    [{ '\udfff': 'bus A' }, 'Unicode'],
  ])('refuses invalid common_mode %j before calculation', (modes, reason) => {
    const pumps = [pump('P1', 450, 120, 'g1', 'd1'), pump('P2', 450, 120, 'g2', 'd2')];
    for (const p of pumps) p.common_mode = modes;
    const reply = run({ pump_systems: pumps });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain('pump_systems.0.common_mode');
    expect(reply.content[0].text).toContain(reason);
  });

  test('direct computation validates pump and criteria values before comparing capacities', () => {
    const p = pump('P1', 450, 120, 'g1', 'd1');
    const { flow_m3_h, ...noFlow } = p;
    const missing = [noFlow, { ...noFlow, name: 'P2' }];
    expect(() => tool.compute({ ...tool.example, pump_systems: missing }))
      .toThrow(/pump_systems\.0\.flow_m3_h: field required.*pump_systems\.1\.flow_m3_h: field required/);
    for (const value of [true, false, NaN, Infinity, null, undefined, '120 m', '2026-12-31', 'PT1H', { re: 1, im: 2 }]) {
      for (const field of ['flow_m3_h', 'head_m']) {
        const args = { ...tool.example, pump_systems: [{ ...p, [field]: value }] };
        expect(() => tool.compute(args)).toThrow(field);
      }
      for (const field of ['required_independent_systems', 'capacity_fraction']) {
        const args = { ...tool.example, pump_systems: [p], [field]: value };
        expect(() => tool.compute(args)).toThrow(field);
      }
    }
  });

  test('a shared source, matched with case and spacing ignored, is listed and not counted twice', () => {
    const check = run({
      pump_systems: [
        pump('P1', 450, 120, 'Main Bus', 'diesel A'), pump('P2', 450, 120, 'main  bus', 'diesel B'),
        pump('P3', 450, 120, 'emergency', 'diesel A'),
      ],
    }).structuredContent.result.pump_redundancy;
    expect(check.independent_set).toEqual(['P2', 'P3']);
    expect(check.common_mode_pairs).toEqual([['P1', 'P2', ['power']], ['P1', 'P3', ['driver']]]);
    expect(check.meets_requirement).toBe(true);
  });

  test('a system short of flow or head is not counted, and the shortfall is reported', () => {
    // 0.5 x 420 = 210 m3/h each; P2 gives 200 m3/h, P3 reaches 80 m, below the 85.0 m pump head.
    const check = run({
      pump_systems: [pump('P1', 210, 120, 'g1', 'd1'), pump('P2', 200, 120, 'g2', 'd2'), pump('P3', 300, 80, 'g3', 'd3')],
      required_independent_systems: 3, capacity_fraction: 0.5,
    }).structuredContent.result.pump_redundancy;
    expect(check.required_flow_m3_h).toBeCloseTo(210, 9);
    expect(check.independent_set).toEqual(['P1']);
    expect(check.meets_requirement).toBe(false);
    expect(check.shortfall).toBe(2);
  });

  test.each([
    [2, 'Meets minimum', 'The requirement is met.'],
    [3, 'Below minimum', 'The requirement is unmet.'],
  ])('the printable report uses the saved decision for %i required systems', (count, status, sentence) => {
    const { renderReport } = require('../../scripts/mcp-report');
    const reply = run({ pump_systems: tool.example.pump_systems, required_independent_systems: count });
    const html = renderReport(JSON.stringify(reply.structuredContent));
    expect(html).toContain(`</svg>${status}</p>`);
    expect(html.match(/<span class="lead">(.+?)<\/span>/)[1]).toContain(sentence);
  });

  test('refuses missing duty, criteria or systems, mixed categories and duplicate names', () => {
    const p = [pump('P1', 450, 120, 'g1', 'd1')];
    for (const field of [...Object.keys(duty), ...Object.keys(CRITERIA), 'pump_systems']) {
      const args = { ...duty, ...CRITERIA, pump_systems: p };
      delete args[field];
      expect(server().call(tool.name, args).content[0].text).toContain(field + ': field required');
    }
    const odd = { ...pump('P2', 450, 120, 'g2', 'd2'), common_mode: { power: 'g2' } };
    expect(run({ pump_systems: [...p, odd] }).content[0].text).toMatch(/common-mode categories/);
    expect(run({ pump_systems: [...p, ...p] }).content[0].text).toMatch(/names must be unique/);
  });

  test('uses discharge pressure and the specified ring density, including at the head limit', () => {
    const check = pressure => run({
      pump_discharge_pressure_kpa: pressure, density_kg_m3: 1000, required_independent_systems: 1,
      pump_systems: [pump('P1', 420, 100, 'g1', 'd1')],
    }).structuredContent.result.pump_redundancy;
    // 1,000 kg/m³ × 9.80665 m/s² × 100 m = 980.665 kPa.
    expect(check(980.665).required_head_m).toBeCloseTo(100, 10);
    expect(check(980.665 * (1 + 5e-10)).meets_requirement).toBe(true);
    expect(check(980.665 * (1 + 2e-9))).toMatchObject({ independent_set: [], meets_requirement: false, shortfall: 1 });
  });
});
