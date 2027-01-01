/**
 * fire_water_demand: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand arithmetic or the separate line_pressure_drop tool, not this tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const G = 9.80665;
const BASIS = { standard: 'user basis', edition: 'project', clause: 'rate table' };
const ZONES = [
  { name: 'process deck', area_m2: 400, application_rate_lpm_m2: 10 },
  { name: 'wellhead', area_m2: 150, application_rate_lpm_m2: 20 },
];
const PIPE = { inner_diameter_m: 0.3, roughness_m: 4.5e-5, density_kg_m3: 1025, kinematic_viscosity_m2_s: 1.19e-6 };
const RING = { ...PIPE, path_a_length_m: 120, path_b_length_m: 360, elevation_change_m: 15 };

describe('fire_water_demand', () => {
  const tool = () => TOOLS.find(t => t.name === 'fire_water_demand');

  test('adds area times rate over the zones and the hydrant flow', () => {
    const r = server().call('fire_water_demand', {
      deluge_zones: ZONES, rate_basis: BASIS, hydrant_count: 2, hydrant_flow_m3_h: 60, hydrant_basis: BASIS,
    }).structuredContent.result;
    // 400 x 10 + 150 x 20 = 7,000 L/min = 420 m3/h; 2 hydrants x 60 m3/h = 120 m3/h.
    expect(r.zones.map(z => z.flow_m3_h)).toEqual([240, 180]);
    expect(r.deluge_flow_m3_h).toBeCloseTo(420, 12);
    expect(r.hydrant_flow_m3_h).toBe(120);
    expect(r.demand_m3_h).toBeCloseTo(540, 12);
    expect(r.ring_main.status).toBe('not established');
    expect(r.pump_head_m).toBeNull();
  });

  test('splits the ring main for equal head loss and sets the pump discharge pressure', () => {
    const { call } = server();
    const r = call('fire_water_demand', {
      deluge_zones: ZONES, rate_basis: BASIS, ring_main: RING, remote_pressure_required_kpa: 700,
    }).structuredContent.result;
    const ring = r.ring_main;
    expect(ring.path_a_flow_m3_h + ring.path_b_flow_m3_h).toBeCloseTo(420, 9);
    expect(ring.path_a_flow_m3_h).toBeGreaterThan(ring.path_b_flow_m3_h); // the shorter path carries more
    const line = (q, length) => call('line_pressure_drop', { flow_m3_h: q, length_m: length, ...PIPE })
      .structuredContent.result.head_loss_m;
    const ha = line(ring.path_a_flow_m3_h, 120);
    expect(line(ring.path_b_flow_m3_h, 360) / ha).toBeCloseTo(1, 8);
    expect(ring.head_loss_m / ha).toBeCloseTo(1, 8);
    // p = p_remote + rho g (h + dz).
    const p = 700 + 1025 * G * (ha + 15) / 1000;
    expect(r.pump_discharge_pressure_kpa / p).toBeCloseTo(1, 8);
    expect(r.pump_head_m / (p * 1000 / (1025 * G))).toBeCloseTo(1, 8);
  });

  test('equal paths carry half the demand each', () => {
    const r = server().call('fire_water_demand', {
      deluge_zones: ZONES, rate_basis: BASIS, ring_main: { ...RING, path_b_length_m: 120 },
    }).structuredContent.result;
    expect(r.ring_main.path_a_flow_m3_h).toBeCloseTo(210, 6);
  });

  test('a laminar ring with no fittings splits in the inverse ratio of the path lengths', () => {
    // Laminar h = 32 nu L V / (g D^2) is linear in L Q, so Q_a / Q_b = L_b / L_a = 3: 0.6 m3/h gives 0.45 and 0.15.
    const r = server().call('fire_water_demand', {
      deluge_zones: [{ area_m2: 1, application_rate_lpm_m2: 10 }], rate_basis: BASIS,
      ring_main: { ...RING, inner_diameter_m: 0.05, kinematic_viscosity_m2_s: 0.001 },
    }).structuredContent.result;
    expect(r.ring_main.path_a_flow_m3_h).toBeCloseTo(0.45, 9);
    expect(r.ring_main.path_b_flow_m3_h).toBeCloseTo(0.15, 9);
  });

  test('warns when a balanced ring path is in transitional flow (digitalmodel #9386)', () => {
    // 10 m2 at 8.5 L/min/m2 = 85 L/min = 5.1 m3/h, split equally over two 120 m paths of 0.3 m bore.
    // Each path: v = 2.55 / 3600 / (pi 0.3^2 / 4) = 0.010021 m/s, Re = v D / nu = 3006 at nu = 1e-6 m2/s.
    const v = 2.55 / 3600 / (Math.PI * 0.3 ** 2 / 4);
    expect(v * 0.3 / 1e-6).toBeGreaterThanOrEqual(2300);
    expect(v * 0.3 / 1e-6).toBeLessThan(4000);
    const out = server().call('fire_water_demand', {
      deluge_zones: [{ name: 'z', area_m2: 10, application_rate_lpm_m2: 8.5 }], rate_basis: BASIS,
      ring_main: { ...RING, kinematic_viscosity_m2_s: 1e-6, path_b_length_m: 120 },
      remote_pressure_required_kpa: 700,
    }).structuredContent;
    expect(out.result.ring_main.path_a_flow_m3_h).toBeCloseTo(2.55, 9);
    expect(out.warnings.filter(w => w.includes('transitional'))).toEqual([
      'path a: transitional flow, turbulent correlation used',
      'path b: transitional flow, turbulent correlation used',
    ]);
  });

  test('gives no transitional warning when both ring paths are turbulent', () => {
    const out = server().call('fire_water_demand', {
      deluge_zones: [{ name: 'z', area_m2: 400, application_rate_lpm_m2: 10 }], rate_basis: BASIS, ring_main: RING,
    }).structuredContent;
    expect(out.warnings.some(w => w.includes('transitional'))).toBe(false);
  });

  test('refuses rates or hydrant flows without a cited basis', () => {
    const { call } = server();
    expect(call('fire_water_demand', { deluge_zones: ZONES, rate_basis: { ...BASIS, clause: ' ' } }).isError).toBe(true);
    const noBasis = call('fire_water_demand', {
      deluge_zones: ZONES, rate_basis: BASIS, hydrant_count: 1, hydrant_flow_m3_h: 60,
    });
    expect(noBasis.isError).toBe(true);
    expect(JSON.stringify(noBasis)).toMatch(/hydrant_basis/);
    const noFlow = call('fire_water_demand', {
      deluge_zones: ZONES, rate_basis: BASIS, hydrant_count: 2, hydrant_basis: BASIS,
    });
    expect(noFlow.isError).toBe(true);
  });

  test('names its engine', () => {
    expect(tool().portedFrom).toEqual(['digitalmodel.process_piping.floater_screen.fire_water_demand']);
  });
});

describe('fire_water_demand ring main with segments (ring_main_network, digitalmodel #7720)', () => {
  // A 4-node ring of 100 m segments; node 0 is the supply. Hand values use the separate line_pressure_drop tool.
  const SEG = n => Array.from({ length: n }, () => ({ length_m: 100 }));
  const run = (ring, extra = {}) => server().call('fire_water_demand', {
    deluge_zones: ZONES, rate_basis: BASIS, ring_main: { ...PIPE, ...ring }, ...extra,
  });
  const line = (q, length) => server().call('line_pressure_drop', { flow_m3_h: q, length_m: length, ...PIPE })
    .structuredContent.result.head_loss_m;

  test('a symmetric ring with one offtake opposite the supply splits it equally', () => {
    const r = run({ segments: SEG(4), offtakes_m3_h: { 2: 420 } }).structuredContent.result.ring_main;
    expect(r.status).toBe('computed');
    expect(r.total_offtake_m3_h).toBeCloseTo(420, 12);
    expect(r.segments.map(s => s.flow_m3_h / 210)).toEqual([1, 1, -1, -1].map(x => expect.closeTo(x, 8)));
    expect(r.governing_node).toBe(2);
    // Two 100 m segments at 210 m3/h each way.
    expect(r.head_loss_m / (2 * line(210, 100))).toBeCloseTo(1, 8);
    expect(r.nodes[2].head_below_supply_m / r.head_loss_m).toBeCloseTo(1, 12);
  });

  test('a laminar ring splits an offtake in the inverse ratio of the two path lengths', () => {
    // Laminar h is linear in L Q, so the 100 m path to node 1 carries Q x 300 / 400 of 0.6 m3/h = 0.45 m3/h.
    const r = server().call('fire_water_demand', {
      deluge_zones: [{ area_m2: 1, application_rate_lpm_m2: 10 }], rate_basis: BASIS,
      ring_main: {
        ...PIPE, inner_diameter_m: 0.05, kinematic_viscosity_m2_s: 0.001,
        segments: [{ length_m: 100 }, { length_m: 100 }, { length_m: 200 }], offtakes_m3_h: { 1: 0.6 },
      },
    }).structuredContent.result.ring_main;
    expect(r.segments[0].flow_m3_h).toBeCloseTo(0.45, 9);
    expect(r.segments[2].flow_m3_h).toBeCloseTo(-0.15, 9);
    expect(r.segments[0].regime).toBe('laminar');
  });

  test('a closed sectioning valve feeds two branches from the supply; the pump head follows the governing node', () => {
    const out = run({
      segments: [{ length_m: 100 }, { length_m: 100, closed: true }, { length_m: 100 }, { length_m: 100 }],
      offtakes_m3_h: { 1: 210, 3: 210 }, node_elevations_m: { 3: 15 },
    }, { remote_pressure_required_kpa: 700 }).structuredContent.result;
    const r = out.ring_main;
    expect(r.segments.map(s => s.flow_m3_h)).toEqual([210, 0, 0, -210]);
    expect(r.segments[1].status).toBe('closed');
    expect(r.segments[1].velocity_check).toEqual({ status: 'not established', gap: 'no flow' });
    const h = line(210, 100);
    expect(r.nodes[1].head_below_supply_m / h).toBeCloseTo(1, 12);
    expect(r.nodes[3].head_below_supply_m).toBeCloseTo(h + 15, 9);
    expect(r.governing_node).toBe(3);
    expect(r.head_loss_m / h).toBeCloseTo(1, 12);
    expect(r.elevation_change_m).toBe(15);
    expect(out.pump_discharge_pressure_kpa / (700 + 1025 * G * (h + 15) / 1000)).toBeCloseTo(1, 12);
  });

  test('checks each segment against its velocity bound and warns on an exceedance', () => {
    const out = run({
      segments: [{ length_m: 100, velocity_limit_m_s: 0.5 }, { length_m: 100 }, { length_m: 100 }, { length_m: 100 }],
      offtakes_m3_h: { 2: 420 },
    }).structuredContent;
    const v = 210 / 3600 / (Math.PI * 0.3 ** 2 / 4);
    expect(out.result.ring_main.segments[0].velocity_check).toMatchObject({ status: 'exceeds', limit_m_s: 0.5 });
    expect(out.result.ring_main.segments[0].velocity_check.utilisation).toBeCloseTo(v / 0.5, 6);
    expect(out.warnings).toContain('segment 0: velocity exceeds the selected upper bound');
  });

  test('refuses offtakes that do not total the demand, an offtake at the supply and an isolated offtake', () => {
    expect(JSON.stringify(run({ segments: SEG(4), offtakes_m3_h: { 2: 400 } }))).toMatch(/must agree/);
    expect(JSON.stringify(run({ segments: SEG(4), offtakes_m3_h: { 0: 420 } }))).toMatch(/supply node 0/);
    const cut = run({
      segments: [{ length_m: 100 }, { length_m: 100, closed: true }, { length_m: 100, closed: true }, { length_m: 100 }],
      offtakes_m3_h: { 2: 420 },
    });
    expect(cut.isError).toBe(true);
    expect(JSON.stringify(cut)).toMatch(/isolated/);
  });

  test('refuses a ring main that mixes segments with the two path lengths, or has neither', () => {
    const mixed = run({ segments: SEG(4), offtakes_m3_h: { 2: 420 }, path_a_length_m: 120, path_b_length_m: 360 });
    expect(mixed.isError).toBe(true);
    expect(JSON.stringify(mixed)).toMatch(/either segments/);
    expect(run({}).isError).toBe(true);
  });
});

describe('fire_water_demand pump-redundancy check (screen_pump_redundancy, digitalmodel #7720)', () => {
  const CURVE = { standard: 'vendor pump curve', edition: 'rev A', clause: 'test record' };
  const CRITERIA = { required_independent_systems: 2, capacity_fraction: 1, standard: 'project basis', edition: 'rev 1', clause: 'fire pumps' };
  const pump = (name, flow, head, power, driver) => ({
    name, flow_m3_h: flow, head_m: head, common_mode: { power, driver }, basis: CURVE,
  });
  const run = extra => server().call('fire_water_demand', {
    deluge_zones: ZONES, rate_basis: BASIS, ring_main: RING, remote_pressure_required_kpa: 700, ...extra,
  });

  test('two independent full-capacity systems meet a requirement of two', () => {
    const r = run({
      pump_systems: [pump('P1', 450, 120, 'gen 1', 'diesel A'), pump('P2', 450, 120, 'gen 2', 'diesel B')],
      redundancy: CRITERIA,
    }).structuredContent.result;
    const check = r.pump_redundancy;
    // f x Q = 1 x 420 m3/h; the head each system must reach is the pump head of the ring main.
    expect(check.required_flow_m3_h).toBeCloseTo(420, 9);
    expect(check.required_head_m).toBe(r.pump_head_m);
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
    const check = run({ pump_systems: pumps, redundancy: CRITERIA }).structuredContent.result.pump_redundancy;
    expect(check).toMatchObject({
      independent_set: ['P1'], meets_requirement: false, shortfall: 1,
      common_mode_pairs: [['P1', 'P2', ['fire_area']]],
    });
  });

  test('default case folding keeps dotless i distinct from I', () => {
    const check = run({
      pump_systems: [pump('P1', 450, 120, 'I', 'd1'), pump('P2', 450, 120, 'ı', 'd2')],
      redundancy: CRITERIA,
    }).structuredContent.result.pump_redundancy;
    expect(check.independent_set).toEqual(['P1', 'P2']);
  });

  test('a category named __proto__ counts like any other shared source', () => {
    const pumps = [pump('P1', 450, 120, 'g1', 'd1'), pump('P2', 450, 120, 'g2', 'd2')];
    for (const p of pumps) p.common_mode = { ['__proto__']: 'same bus' };
    const check = run({ pump_systems: pumps, redundancy: CRITERIA }).structuredContent.result.pump_redundancy;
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
    const reply = run({ pump_systems: pumps, redundancy: CRITERIA });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain('pump_systems.0.common_mode');
    expect(reply.content[0].text).toContain(reason);
  });

  test('direct computation validates pump and criteria values before comparing capacities', () => {
    const tool = TOOLS.find(t => t.name === 'fire_water_demand');
    const p = pump('P1', 450, 120, 'g1', 'd1');
    const { flow_m3_h, ...noFlow } = p;
    const missing = [noFlow, { ...noFlow, name: 'P2' }];
    expect(() => tool.compute({ ...tool.example, pump_systems: missing, redundancy: CRITERIA }))
      .toThrow(/pump_systems\.0\.flow_m3_h: field required.*pump_systems\.1\.flow_m3_h: field required/);
    for (const value of [true, false, NaN, Infinity, null, undefined, '120 m', '2026-12-31', 'PT1H', { re: 1, im: 2 }]) {
      for (const field of ['flow_m3_h', 'head_m']) {
        const args = { ...tool.example, pump_systems: [{ ...p, [field]: value }], redundancy: CRITERIA };
        expect(() => tool.compute(args)).toThrow(field);
      }
      for (const field of ['required_independent_systems', 'capacity_fraction']) {
        const args = { ...tool.example, pump_systems: [p], redundancy: { ...CRITERIA, [field]: value } };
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
      redundancy: CRITERIA,
    }).structuredContent.result.pump_redundancy;
    expect(check.independent_set).toEqual(['P2', 'P3']);
    expect(check.common_mode_pairs).toEqual([['P1', 'P2', ['power']], ['P1', 'P3', ['driver']]]);
    expect(check.meets_requirement).toBe(true);
  });

  test('a system short of flow or head is not counted, and the shortfall is reported', () => {
    // 0.5 x 420 = 210 m3/h each; P2 gives 200 m3/h, P3 reaches 80 m, below the 85.0 m pump head.
    const check = run({
      pump_systems: [pump('P1', 210, 120, 'g1', 'd1'), pump('P2', 200, 120, 'g2', 'd2'), pump('P3', 300, 80, 'g3', 'd3')],
      redundancy: { ...CRITERIA, required_independent_systems: 3, capacity_fraction: 0.5 },
    }).structuredContent.result.pump_redundancy;
    expect(check.required_flow_m3_h).toBeCloseTo(210, 9);
    expect(check.independent_set).toEqual(['P1']);
    expect(check.meets_requirement).toBe(false);
    expect(check.shortfall).toBe(2);
  });

  test('refuses a pump check without the pump head, criteria or systems, or with mixed categories', () => {
    const p = [pump('P1', 450, 120, 'g1', 'd1')];
    const err = args => server().call('fire_water_demand', { deluge_zones: ZONES, rate_basis: BASIS, ...args });
    expect(JSON.stringify(err({ ring_main: RING, pump_systems: p, redundancy: CRITERIA })))
      .toMatch(/needs ring_main and remote_pressure_required_kpa/);
    expect(JSON.stringify(run({ pump_systems: p }))).toMatch(/redundancy must be given/);
    expect(JSON.stringify(run({ redundancy: CRITERIA }))).toMatch(/at least one pump system/);
    const odd = { ...pump('P2', 450, 120, 'g2', 'd2'), common_mode: { power: 'g2' } };
    expect(JSON.stringify(run({ pump_systems: [...p, odd], redundancy: CRITERIA }))).toMatch(/common-mode categories/);
    expect(JSON.stringify(run({ pump_systems: [...p, ...p], redundancy: CRITERIA }))).toMatch(/names must be unique/);
  });
});
