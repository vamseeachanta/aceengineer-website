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

test('empty bins cannot trigger the low-cycle screen, but one actual cycle can', () => {
  const withBin = cycles => fatigue.compute({ ...fatigue.example, stress_histogram: [
    ...fatigue.example.stress_histogram, { stress_range_mpa: 800, cycles },
  ] });
  expect(withBin(0).result).toEqual(fatigue.compute(fatigue.example).result);
  expect(() => withBin(1)).toThrow(/low-cycle/);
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
