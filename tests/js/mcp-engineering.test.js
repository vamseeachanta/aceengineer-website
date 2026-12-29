const anode = require('../../mcp-server/tools/anode-design');
const weather = require('../../mcp-server/tools/weather-window');
const fatigue = require('../../mcp-server/tools/sn-fatigue-life');

test.each(['C', 'C1'])('2011 air table uses k = 0.15 for class %s above 25 mm', detail => {
  const { result } = fatigue.compute({ ...fatigue.example, detail_class: detail, thickness_mm: 50 });
  expect(result.sn_curve.thickness_exponent_k).toBe(0.15);
  expect(result.bins[0].thickness_corrected_stress_range_mpa).toBeCloseTo(90 * 2 ** 0.15, 10);
});

const plate = {
  ...anode.example, anode_type: 'flush_mount', anode_equivalent_radius_m: null,
  anode_width_m: 0.2, anode_thickness_m: 0.05, anode_net_mass_kg: 10,
  anode_length_m: 0.5, anode_utilisation_factor: 0.8,
};

const bare = { ...plate, initial_current_density_ma_m2: 150, mean_current_density_ma_m2: 70, final_current_density_ma_m2: 100 };
test.each([
  // 0.3 A x 25 x 8760 / (2000 x 0.9) = 36.5 kg.
  ['mass', { ...anode.example, surface_area_m2: 30, anode_net_mass_kg: 36.5, anode_length_m: 1.4, anode_equivalent_radius_m: 0.06,
    initial_coating_breakdown_factor: 0.05, mean_coating_breakdown_factor: 0.1, final_coating_breakdown_factor: 0.15 }, 1],
  // 1.5 A / (0.25 x 1.2 / 0.2) = 1.
  ['initial_current', { ...bare, surface_area_m2: 10, design_life_years: 5, seawater_resistivity_ohm_m: 0.2,
    anode_net_mass_kg: 25, anode_length_m: 1, anode_utilisation_factor: 0.85 }, 1],
  // 1.2 A / (0.25 x 0.126 / (0.315 x 0.25)) = 3.
  ['final_current', { ...bare, surface_area_m2: 12, design_life_years: 1, seawater_resistivity_ohm_m: 0.25,
    anode_net_mass_kg: 2, anode_length_m: 0.126, anode_width_m: 0.126, anode_thickness_m: 0.06 }, 3],
])('exact %s capacity needs no extra anode, but a real excess does', (field, args, count) => {
  const { result } = anode.compute(args);
  expect(result.number_of_anodes_by_case[field]).toBe(count);
  expect(result.number_of_anodes).toBe(count);
  expect(result.installed_net_anode_mass_kg).toBe(count * args.anode_net_mass_kg);
  const over = anode.compute({ ...args, surface_area_m2: args.surface_area_m2 * (1 + 2e-12) });
  expect(over.result.number_of_anodes_by_case[field]).toBe(count + 1);
});

const flange = {
  ...plate, component: 'flange', surface_area_m2: 0.1, design_life_years: 10,
  initial_coating_breakdown_factor: 0.002, mean_coating_breakdown_factor: 0.004, final_coating_breakdown_factor: 0.006,
  anode_net_mass_kg: 0.5, anode_length_m: 0.1, anode_width_m: 0.1, anode_thickness_m: 0.02,
};

test('small flange retains microamp demands and the corresponding mass', () => {
  expect(anode.compute(flange).result).toMatchObject({
    current_demand_a: { initial: 0.00004, mean: 0.00004, final: 0.000078 },
    required_total_net_anode_mass_kg: 0.00219, // 0.00004 A x 87600 h / (2000 x 0.8)
    number_of_anodes: 1,
  });
});

test('flange protection depends on verified joint continuity even with coated bolts', () => {
  const text = anode.compute(flange).assumptions.join(' ');
  expect(text).toMatch(/verify electrical continuity across the joint/i);
  expect(text).toMatch(/if .*isolated.*protect each side separately/i);
  expect(text).not.toMatch(/coated bolting.*breaks the path/i);
});

test('short flush plate exposes five faces initially and the footprint at depletion', () => {
  const output = anode.compute(plate).result.one_anode;
  expect(output.initial_resistance_ohm).toBeCloseTo(0.315 * 0.3 / Math.sqrt(0.17), 6);
  expect(output.final_resistance_ohm).toBeCloseTo(0.315 * 0.3 / Math.sqrt(0.10), 6);
});

test.each(['2005', '2010', '2017', '2021'])('the %s selection identifies the shared geometry and thermal scope', edition => {
  const { assumptions, citations } = anode.compute({ ...plate, b401_edition: edition });
  expect(assumptions.join(' ')).toMatch(/30 °C/);
  expect(citations.some(c => c.revision.startsWith('2010') && c.section.includes('7.9.6'))).toBe(true);
});

test('long flush anode at depletion is a shortened semicylinder', () => {
  const output = anode.compute({ ...plate, anode_length_m: 1 }).result.one_anode;
  const diameter = 2 * Math.sqrt(2 * 2 / (2750 * Math.PI * 0.9));
  expect(output.final_resistance_ohm).toBeCloseTo(0.3 / (0.9 + diameter), 6);
});

test('a depleted semicylinder outside the long-form ratio cannot use the long resistance formula', () => {
  const args = { ...plate, anode_length_m: 1, anode_width_m: 0.25, anode_thickness_m: 0.25,
    anode_net_mass_kg: 170, anode_utilisation_factor: 0.5 };
  const radius = Math.sqrt(2 * 85 / (2750 * Math.PI * 0.9));
  expect(0.9).toBeLessThan(4 * 2 * radius);
  expect(() => anode.compute(args)).toThrow(/depleted.*long flush/);
});

test.each([[0.5, 0.80], [0.8, 0.85]])('flush utilisation threshold at length %s', (length, cap) => {
  const args = { ...plate, anode_length_m: length, anode_utilisation_factor: cap };
  expect(anode.crossCheck(args)).toBeNull();
  expect(anode.crossCheck({ ...args, anode_utilisation_factor: cap + 0.01 })).toMatch(/utilisation/);
});

test('mass plausibility accepts alloy at 2800 kg/m3 in the cylindrical envelope', () => {
  const args = { ...anode.example, anode_length_m: 1, anode_equivalent_radius_m: 0.1 };
  expect(() => anode.compute({ ...args, anode_net_mass_kg: Math.PI * 0.1 ** 2 * 2800 })).not.toThrow();
});

test('workability counts only hours in windows long enough; calm hours count every hour at or below the limit', () => {
  // 4 of 6 points at or below 1 m: 12 of 18 h calm, 66.7 %. The calm runs are 3, 6 and 3 h,
  // so a 6 h operation can use 6 of 18 h, 33.3 %.
  const args = {
    hs_series_m: [1, 3, 1, 1, 3, 1], hs_limit_m: 1, time_step_hours: 3,
    required_duration_hours: 6, required_workability_pct: 30,
  };
  const usable = weather.compute(args).result;
  expect(usable.workability_pct).toBeCloseTo(100 / 3, 12);
  expect(usable.calm_hours_pct).toBeCloseTo(200 / 3, 12);
  expect(usable.pass_fail).toBe('PASS');
  // The target is judged on workability: 50 % is met by the calm hours but not by the usable ones.
  expect(weather.compute({ ...args, required_workability_pct: 50 }).result.pass_fail).toBe('FAIL');
  const tooLong = weather.compute({ ...args, required_duration_hours: 12 }).result;
  expect(tooLong.workability_pct).toBe(0);
  expect(tooLong.calm_hours_pct).toBeCloseTo(200 / 3, 12);
  expect(tooLong.operation_fits_a_window).toBe(false);
  expect(tooLong.pass_fail).toBe('FAIL');
});

test('long windows still return statistics with the weather-restricted scope warning', () => {
  const args = { ...weather.example, hs_series_m: Array(32).fill(1) };
  expect(weather.compute({ ...args, required_duration_hours: 72 }).warnings.join(' ')).toMatch(/72 h/);
  expect(weather.compute({ ...args, required_duration_hours: 80 }).warnings.join(' ')).toMatch(/72 h/);
});

test('fatigue references the checked free-corrosion table and life includes DFF once', () => {
  const args = { ...fatigue.example, environment: 'free_corrosion' };
  const { result, references } = fatigue.compute({ ...args, allowable_damage: 0.5 });
  expect(references.join(' ')).toMatch(/2011.*Table 2-3/);
  expect(references.join(' ')).not.toMatch(/2021|Table 2-4/);
  expect(result.fatigue_life_years).toBeCloseTo(fatigue.compute(args).result.fatigue_life_years / 2);
});

test('fatigue refuses damage outside the numeric range of the screen', () => {
  const args = { ...fatigue.example, histogram_period_years: Number.MIN_VALUE };
  expect(() => fatigue.compute(args)).toThrow(/numeric range/);
});

test('empty bins cannot trigger the curve-range warning, but one actual cycle can (PRO-141)', () => {
  const withBin = cycles => fatigue.compute({ ...fatigue.example, stress_histogram: [
    ...fatigue.example.stress_histogram, { stress_range_mpa: 800, cycles },
  ] });
  expect(withBin(0)).toEqual(fatigue.compute(fatigue.example));
  const one = withBin(1);
  expect(one.warnings[0]).toMatch(/fewer than 1e4 allowable cycles \(800 MPa .*outside its range.*No PASS is given/);
  expect(one.result.pass_fail).toBe('OUTSIDE_CURVE_RANGE');
  // Table 2-1, class F in air at 800 MPa: N = 10^(11.855 - 3 log 800) = 139.1 cycles (hand).
  expect(one.result.bins[1].allowable_cycles / 10 ** (11.855 - 3 * Math.log10(800))).toBeCloseTo(1, 12);
});

test('below 1e4 cycles a FAIL stands only when the bins within the curve range alone exceed the allowable damage', () => {
  const run = (cycles90, allowable) => fatigue.compute({ ...fatigue.example, allowable_damage: allowable, stress_histogram: [
    { stress_range_mpa: 90, cycles: cycles90 }, { stress_range_mpa: 800, cycles: 1 },
  ] }).result;
  // Example bin alone: 25 x 10,000 / 982,364 = 0.2545 (golden reference case).
  expect(run(10000, 0.3).pass_fail).toBe('OUTSIDE_CURVE_RANGE');
  expect(run(10000, 0.25).pass_fail).toBe('FAIL');
  expect(['PASS', 'CHECK_UNITS']).not.toContain(run(10, 1).pass_fail);
});

// PRO-131 (#437): below the knee stress the second segment takes the table value of log a2, as digitalmodel
// main does since digitalmodel #5456. Anchoring it at the knee of the first segment gave lives up to 0.15 % long.
test('below the knee the second segment uses the table value of log a2', () => {
  const { result, assumptions } = fatigue.compute({ ...fatigue.example, detail_class: 'D',
    stress_histogram: [{ stress_range_mpa: 30, cycles: 1000 }] });
  expect(result.sn_curve.log10_a2).toBe(15.606);
  expect(assumptions.join(' ')).toMatch(/knee stress.*log10_a2 - m2 log10 S/i);
  // DNV-RP-C203 (2011) Table 2-1, class D in air: log N = 15.606 - 5 log S.
  expect(result.bins[0].allowable_cycles / 10 ** (15.606 - 5 * Math.log10(30))).toBeCloseTo(1, 12);
  const anchored = 1e7 * (10 ** ((12.164 - 7) / 3) / 30) ** 5;
  expect(result.bins[0].allowable_cycles).toBeLessThan(anchored);
});

test.each([
  ['D', 'seawater_cp', 11.764, 15.606, 6],
  ['F', 'air', 11.855, 15.091, 7],
  ['W3', 'seawater_cp', 10.570, 13.617, 6],
])('class %s in %s: each segment gives its own table value', (cls, env, logA1, logA2, logKnee) => {
  const knee = 10 ** ((logA1 - logKnee) / 3);
  const at = s => fatigue.compute({ ...fatigue.example, detail_class: cls, environment: env,
    stress_histogram: [{ stress_range_mpa: s, cycles: 1000 }] }).result.bins[0].allowable_cycles;
  expect(at(knee * 1.01) / 10 ** (logA1 - 3 * Math.log10(knee * 1.01))).toBeCloseTo(1, 12);
  expect(at(knee * 0.99) / 10 ** (logA2 - 5 * Math.log10(knee * 0.99))).toBeCloseTo(1, 12);
});

test('above the knee nothing changes: class D at 68.95 MPa and 300,000 cycles a year lasts 14.83 years', () => {
  const { result } = fatigue.compute({ ...fatigue.example, detail_class: 'D',
    stress_histogram: [{ stress_range_mpa: 68.95, cycles: 300000 }] });
  expect(result.fatigue_life_years).toBeCloseTo(14.83, 2);
  expect(result.bins[0].allowable_cycles / (10 ** 12.164 / 68.95 ** 3)).toBeCloseTo(1, 12);
});

test('a supplied log10_a2 is used below the knee through the same path', () => {
  const own = { ...fatigue.example, detail_class: 'D', stress_histogram: [{ stress_range_mpa: 30, cycles: 1000 }] };
  const values = Object.entries({ ...fatigue.codeValues.ours(own), log10_a2: 15.596 })
    .map(([field, value]) => ({ field, value, unit: fatigue.codeValues.fields.find(f => f.field === field).unit }));
  const { result } = fatigue.compute({ ...own, code_values: { edition: 'other', values } });
  expect(result.bins[0].allowable_cycles / 10 ** (15.596 - 5 * Math.log10(30))).toBeCloseTo(1, 12);
});

// PRO-141: three answers from the first-use test re-run that a careful reader could misread.
describe('wording of results that could be misread (PRO-141)', () => {
  const pile = require('../../mcp-server/tools/pile-axial-capacity-clay');
  const corrosion = require('../../mcp-server/tools/corrosion-capacity');
  const dnv = require('../../mcp-server/tools/pipe-pressure-containment-dnv');

  test('pile: tip_condition from a wall thickness is the outcome of the comparison, not an assumption', () => {
    const args = { outside_diameter_m: 1.2192, embedded_length_m: 40, undrained_shear_strength_kpa: 50, effective_overburden_kpa: 160, wall_thickness_m: 0.0254 };
    const { result, assumptions } = pile.compute(args);
    expect(result.tip_condition).toBe('plugged');
    expect(assumptions.join(' ')).toMatch(/tip_condition in the result names the smaller tip resistance, which is used: plugged\..*not an assumption that the pile plugs/);
    const { wall_thickness_m: _wall, ...solid } = args;
    const stated = pile.compute({ ...solid, tip_condition: 'plugged' });
    expect(stated.assumptions.join(' ')).not.toMatch(/outcome of the comparison/);
  });

  test('corrosion: d_over_t is defect depth over wall', () => {
    const { result, assumptions } = corrosion.compute({ outside_diameter_in: 20, wall_thickness_in: 0.5, defect_depth_in: 0.2,
      defect_length_in: 6, smts_psi: 77000, pipe_temperature_c: 40 });
    expect(result.d_over_t).toBeCloseTo(0.4, 12);
    expect(assumptions[0]).toMatch(/^d_over_t is the defect depth divided by the wall thickness \(d\/t\), not the diameter-to-wall ratio D\/t/);
  });

  test('DNV containment: MAOP divides by gamma_inc gamma_m k, not by resistance_factor alone', () => {
    // 16 in x 0.75 in, SMYS 448, SMTS 531 MPa, high class: 1.1 x 1.15 x 1.308 = 1.65462 (hand).
    const { result, assumptions } = dnv.compute({ outside_diameter_m: 0.4064, wall_thickness_m: 0.01905, smys_mpa: 448, smts_mpa: 531, safety_class: 'high' });
    expect(result.burst_resistance_mpa / result.maop_mpa).toBeCloseTo(1.1 * 1.15 * 1.308, 12);
    expect(assumptions.join(' ')).toMatch(/resistance_factor is k\. MAOP is burst_resistance_mpa divided by gamma_inc gamma_m k = 1\.1 × 1\.15 × 1\.308 = 1\.65462/);
  });
});
