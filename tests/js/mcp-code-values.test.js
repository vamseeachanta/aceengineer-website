/**
 * Issue #415: values that a user supplies from their own edition of a code (mcp-server/code-values.js).
 * Every value below that is not ours is made up.
 */
const fs = require('fs');
const path = require('path');
const { server, TOOLS, golden, toolNamed, ROOT, JSON_HEADERS } = require('./mcp-tools/_helpers');
const { codeValuesProblem } = require('../../mcp-server/code-values');

const NAMES = ['sn_fatigue_life', 'pipe_pressure_containment_dnv', 'cathodic_protection_anode_design'];
const CODE = { standard: 'Example Code', edition: '2030', clause: '1.2' };
const SENTENCE = 'Values supplied by the user from Example Code 2030, clause 1.2. Not checked by AceEngineer.';

const clone = value => JSON.parse(JSON.stringify(value));
const needed = (tool, args) => tool.codeValues.fields.filter(f => !f.when || f.when(args));
/** code_values with our own values, changed as given. */
const codeValues = (name, args, changes = {}) => {
  const tool = toolNamed(name);
  const ours = tool.codeValues.ours(args);
  return { ...CODE, values: needed(tool, args).map(({ field, unit }) => ({ field, value: changes[field] ?? ours[field], unit })) };
};
const withValues = (name, args, changes) => ({ ...args, code_values: codeValues(name, args, changes) });
const reply = (name, args) => server().call(name, args);
const envelope = (name, args) => {
  const result = reply(name, args);
  if (result.isError) throw new Error(result.content[0].text);
  return result.structuredContent;
};
const refusal = (name, args) => {
  const result = reply(name, args);
  expect(result.isError).toBe(true);
  return result.content[0].text;
};
const difference = (result, quantity) => result.differences.find(d => d.quantity === quantity);

/** The supplied result in the form of an ordinary result. */
function unmarked(result, ours) {
  const { code, verdicts = [], ...rest } = result.with_supplied_values;
  expect(code).toEqual(CODE);
  if (ours.standard) {
    expect(rest.standard).toBe('Example Code 2030');
    rest.standard = ours.standard;
  }
  return { ...rest, ...Object.fromEntries(verdicts.map(v => [v.field, v.value])) };
}

describe('our own values supplied give our own result exactly', () => {
  const cases = golden.cases.filter(c => NAMES.includes(c.tool) && c.outcome);
  test.each(cases.map(c => [c.tool, c.label, c.arguments]))('%s: %s', (name, _, args) => {
    const plain = envelope(name, args).result;
    const { result } = envelope(name, withValues(name, args));
    expect(unmarked(result, plain)).toEqual(plain);
    const { edition_basis: basis, ...ours } = result.with_our_values;
    expect(ours).toEqual(plain);
    expect(basis).toBe(envelope(name, args).method.edition_basis);
    expect(result.differences.every(d => d.difference === 0 && d.main_cause === null)).toBe(true);
    expect(result.changed_values).toEqual([]);
    expect(result.summary).toBe('The supplied values equal ours, so both results are the same.');
  });

  test('every class and environment of the S-N tables, and every safety class', () => {
    const { example, inputSchema: { properties } } = toolNamed('sn_fatigue_life');
    const { call } = server({ rateLimit: 1000 });
    const same = (name, args) => {
      const [plain, both] = [args, withValues(name, args)].map(a => call(name, a).structuredContent.result);
      expect(unmarked(both, plain)).toEqual(plain);
    };
    for (const detail_class of properties.detail_class.enum) {
      for (const environment of properties.environment.enum) same('sn_fatigue_life', { ...example, detail_class, environment, thickness_mm: 40 });
    }
    const pipe = toolNamed('pipe_pressure_containment_dnv').example;
    for (const safety_class of ['low', 'normal', 'high']) same('pipe_pressure_containment_dnv', { ...pipe, safety_class });
  });
});

describe('one changed value against a hand calculation', () => {
  test('sn_fatigue_life: thickness exponent 0.30 instead of 0.25 on 50 mm plate', () => {
    const args = { ...toolNamed('sn_fatigue_life').example, thickness_mm: 50 };
    const { result, warnings } = envelope('sn_fatigue_life', withValues('sn_fatigue_life', args, { thickness_exponent_k: 0.3 }));
    // S = 90 x 2^k, N = 10^11.855 / S^3, damage = 25 x 10,000 / N = 250,000 x 729,000 x 2^(3k) / 10^11.855
    const damage = k => 250000 * 729000 * 2 ** (3 * k) / 10 ** 11.855;
    const d = difference(result, 'miner_damage_over_design_life');
    expect(d.with_supplied_values).toBeCloseTo(0.474891, 5); // 0.254488 x 1.866066
    expect(d.with_our_values).toBeCloseTo(0.427993, 5); // 0.254488 x 1.681793
    expect(d.with_supplied_values / damage(0.3)).toBeCloseTo(1, 12);
    expect(d.difference_percent).toBeCloseTo((2 ** 0.15 - 1) * 100, 9); // +10.96 %
    expect(d.main_cause).toBe('thickness_exponent_k');
    expect(result.changed_values).toMatchObject([{ field: 'thickness_exponent_k', unit: 'dimensionless', supplied: 0.3, ours: 0.25 }]);
    expect(result.with_supplied_values.verdicts).toEqual([
      { field: 'pass_fail', value: 'PASS', rests_on: 'values supplied by the user, not checked by AceEngineer' }]);
    expect(result.with_supplied_values).not.toHaveProperty('pass_fail');
    expect(warnings).toEqual([SENTENCE,
      'The passing verdict in with_supplied_values rests on values supplied by the user, not checked by AceEngineer.']);
  });

  const PIPE = { outside_diameter_m: 0.5, wall_thickness_m: 0.02, smys_mpa: 450, smts_mpa: 535, safety_class: 'normal', design_pressure_mpa: 28 };
  test('pipe_pressure_containment_dnv: material factor 1.20 instead of 1.15 turns the pass into a fail', () => {
    const { result, warnings } = envelope('pipe_pressure_containment_dnv', withValues('pipe_pressure_containment_dnv', PIPE, { gamma_m: 1.2 }));
    // f_cb = 450 x 0.96 = 432 MPa; p_b = 2 x 0.02 / 0.48 x 432 x 2 / sqrt(3) = 41.5692 MPa; MAOP = p_b / (1.1 x gamma_m x 1.138)
    const d = difference(result, 'maop_mpa');
    expect(d.with_supplied_values).toBeCloseTo(27.6733, 3);
    expect(d.with_our_values).toBeCloseTo(28.8765, 3);
    expect(d.difference_percent).toBeCloseTo((1.15 / 1.2 - 1) * 100, 9); // -4.167 %
    expect(difference(result, 'burst_resistance_mpa')).toMatchObject({ difference: 0, main_cause: null });
    expect(result.summary).toBe('maop_mpa is 27.67 with the supplied values and 28.88 with ours (-4.167 %). Main cause: gamma_m. Values that differ: gamma_m.');
    expect(result.with_supplied_values.verdicts[0]).toMatchObject({ field: 'design_pressure_within_maop', value: false });
    expect(result.with_our_values.design_pressure_within_maop).toBe(true);
    expect(warnings).toEqual([SENTENCE]); // no pass rests on the supplied values
  });

  test('cathodic_protection_anode_design: capacity 2500 instead of 2000 Ah/kg', () => {
    const args = toolNamed('cathodic_protection_anode_design').example;
    const { result } = envelope('cathodic_protection_anode_design', withValues('cathodic_protection_anode_design', args, { anode_capacity_ah_per_kg: 2500 }));
    // 800 A x 25 years x 8760 h / (2500 x 0.9) = 77,866.67 kg, or 390 anodes of 200 kg. The initial current still governs with 506.
    expect(difference(result, 'required_total_net_anode_mass_kg')).toMatchObject({
      with_supplied_values: 77866.67, with_our_values: 97333.33, main_cause: 'anode_capacity_ah_per_kg' });
    expect(result.with_supplied_values.number_of_anodes_by_case.mass).toBe(390);
    expect(difference(result, 'number_of_anodes')).toMatchObject({ with_supplied_values: 506, difference: 0, main_cause: null });
    expect(result.summary).toMatch(/^required_total_net_anode_mass_kg is 7\.787e\+4|^required_total_net_anode_mass_kg is 77870/);
  });

  test('cathodic_protection_anode_design: a short flush anode at 0.21 V instead of 0.25 V', () => {
    const args = {
      ...toolNamed(ANODE).example, surface_area_m2: 100, design_life_years: 1, seawater_resistivity_ohm_m: 0.4,
      anode_type: 'flush_mount', anode_net_mass_kg: 50, anode_utilisation_factor: 0.8, anode_equivalent_radius_m: null,
      anode_length_m: 0.5, anode_width_m: 0.5, anode_thickness_m: 0.12,
    };
    const { result } = envelope(ANODE, withValues(ANODE, args, { design_driving_voltage_v: 0.21 }));
    // Fresh area = 0.25 + 2 x 0.12 = 0.49 m2. Final area = 0.25 m2.
    // R = 0.315 x 0.4 / sqrt(area) gives 0.18 and 0.252 ohm. At 0.21 V the outputs are 7/6 and 5/6 A.
    // For 20 and 13 A, round 20 x 6/7 and 13 x 6/5 up to 18 and 16. Mass needs 54.75 kg or two anodes.
    expect(result.with_supplied_values).toMatchObject({
      design_driving_voltage_v: 0.21,
      one_anode: { initial_current_output_a: 1.1667, final_current_output_a: 0.8333 },
      number_of_anodes_by_case: { mass: 2, initial_current: 18, final_current: 16 },
    });
    expect(result.with_our_values).toMatchObject({
      design_driving_voltage_v: 0.25, number_of_anodes_by_case: { mass: 2, initial_current: 15, final_current: 14 },
    });
    expect(difference(result, 'number_of_anodes')).toMatchObject({ difference: 3, main_cause: 'design_driving_voltage_v' });
    expect(difference(result, 'required_total_net_anode_mass_kg').difference).toBe(0);
  });

  test('the second slope and intercept must change together to meet at the knee', () => {
    const args = { ...toolNamed(SN).example, stress_histogram: [{ stress_range_mpa: 30, cycles: 2e6 }] };
    const changes = { m2: 6, log10_a2: 16.71 };
    for (const [field, value] of Object.entries(changes)) {
      expect(refusal(SN, withValues(SN, args, { [field]: value }))).toMatch(/do not meet at slope_change_cycles/);
    }

    const { result } = envelope(SN, withValues(SN, args, changes));
    expect(result.with_supplied_values.fatigue_life_years).toBeCloseTo(10 ** 16.71 / 30 ** 6 / 2e6, 4);
    expect(result.changed_values).toMatchObject([
      { field: 'm2', results_if_only_this_changes: null },
      { field: 'log10_a2', results_if_only_this_changes: null },
    ]);
    expect(difference(result, 'fatigue_life_years').main_cause).toBe('several values together');
    expect(difference(result, 'miner_damage_over_design_life').main_cause).toBe('several values together');
  });

  test('a mean-only change above the final coating factor has no valid sensitivity', () => {
    const args = { ...toolNamed(ANODE).example, surface_area_m2: 30, anode_net_mass_kg: 40,
      anode_length_m: 1.4, anode_equivalent_radius_m: 0.06,
      initial_coating_breakdown_factor: 0.05, mean_coating_breakdown_factor: 0.1, final_coating_breakdown_factor: 0.15 };
    expect(refusal(ANODE, { ...args, mean_coating_breakdown_factor: 0.2 })).toMatch(/must not fall/);
    const { result } = envelope(ANODE, withValues(ANODE, args, {
      initial_coating_breakdown_factor: 0.1, mean_coating_breakdown_factor: 0.2, final_coating_breakdown_factor: 0.3,
    }));
    expect(result.with_supplied_values).toMatchObject({ number_of_anodes: 2, required_total_net_anode_mass_kg: 73 });
    expect(result.changed_values).toMatchObject([
      { field: 'initial_coating_breakdown_factor', results_if_only_this_changes: { number_of_anodes: 1 } },
      { field: 'mean_coating_breakdown_factor', results_if_only_this_changes: null },
      { field: 'final_coating_breakdown_factor', results_if_only_this_changes: { number_of_anodes: 1 } },
    ]);
    expect(difference(result, 'number_of_anodes').main_cause).toBe('several values together');
  });

  test('the cause is the value that moves the result most, and each effect alone is given', () => {
    const { result } = envelope('pipe_pressure_containment_dnv',
      withValues('pipe_pressure_containment_dnv', PIPE, { gamma_m: 1.16, gamma_sc: 1.3, alpha_u: 1 }));
    expect(difference(result, 'maop_mpa').main_cause).toBe('gamma_sc');
    const alone = Object.fromEntries(result.changed_values.map(c => [c.field, c.results_if_only_this_changes.maop_mpa]));
    expect(alone.gamma_sc).toBeCloseTo(41.56922 / (1.1 * 1.15 * 1.3), 4);
    expect(alone.alpha_u).toBeGreaterThan(difference(result, 'maop_mpa').with_our_values);
  });
});

// [label, tool, change to the example, change to code_values, words of the refusal]
const item = (code, field) => code.values.find(v => v.field === field);
const drop = field => c => { c.values = c.values.filter(v => v.field !== field); };
const set = (field, value) => c => { item(c, field).value = value; };
const unit = (field, text) => c => { item(c, field).unit = text; };
const [SN, DNV, ANODE] = NAMES;
const LONG = 'x'.repeat(41);
const REFUSED = [
  ['a missing value', SN, {}, drop('m2'), /code_values lacks m2\. .*not filled from ours/],
  ['a missing value', DNV, {}, drop('alpha_u'), /code_values lacks alpha_u/],
  ['a missing value', ANODE, {}, drop('anode_capacity_ah_per_kg'), /code_values lacks anode_capacity_ah_per_kg/],
  ['missing voltage', ANODE, {}, drop('design_driving_voltage_v'), /code_values lacks design_driving_voltage_v/],
  ['voltage in mV', ANODE, {}, unit('design_driving_voltage_v', 'mV'), /design_driving_voltage_v: the unit must be V/],
  ['zero voltage', ANODE, {}, set('design_driving_voltage_v', 0), /design_driving_voltage_v: must be at least 0.01/],
  ['high voltage', ANODE, {}, set('design_driving_voltage_v', 1.1), /design_driving_voltage_v: .*at most 1 /],
  ['no values', SN, {}, c => { c.values = []; }, /values: must have at least 1 items/],
  ['no unit', SN, {}, c => { delete c.values[0].unit; }, /unit: field required/],
  ['no edition', SN, {}, c => { delete c.edition; }, /code_values\.edition: field required/],
  ['no clause', SN, {}, c => { delete c.clause; }, /code_values\.clause: field required/],
  ['no standard', SN, {}, c => { delete c.standard; }, /code_values\.standard: field required/],
  ['a wrong unit', SN, {}, unit('reference_thickness_mm', 'in'), /reference_thickness_mm: the unit must be mm\./],
  ['a wrong unit', DNV, {}, unit('gamma_m', 'percent'), /gamma_m: the unit must be dimensionless/],
  ['a wrong unit', ANODE, {}, unit('mean_current_density_ma_m2', 'A/m2'), /mean_current_density_ma_m2: the unit must be mA\/m2/],
  ['a wrong sign', SN, {}, set('log10_a1', -11.855), /log10_a1: must be at least 5/],
  ['a wrong sign', DNV, {}, set('gamma_sc', -1.138), /gamma_sc: must be at least 1/],
  ['a wrong sign', ANODE, {}, set('final_current_density_ma_m2', -130), /final_current_density_ma_m2: must be at least 1/],
  ['NaN as text', SN, {}, set('m1', 'NaN'), /value: must be a number/],
  ['null', SN, {}, set('m1', null), /value: must not be null/],
  ['a strength factor above 1', DNV, {}, set('alpha_u', 1.01), /alpha_u: must be above 0 and at most 1/],
  ['a utilisation of 100 %', ANODE, {}, set('anode_utilisation_factor', 1), /anode_utilisation_factor: must be above 0 and at most 0\.99/],
  ['a capacity above that of pure aluminium', ANODE, {}, set('anode_capacity_ah_per_kg', 3000), /at most 2980/],
  ['the constant without its logarithm', SN, {}, set('log10_a1', 7.1e11), /log10_a1: must be at least 5 and at most 30/],
  ['a constant for stress in Pa', SN, {}, set('log10_a1', 29.855), /outside 1 to 1000 MPa/],
  ['a second slope steeper than the first', SN, {}, set('m2', 2.9), /m2 must be at least m1/],
  ['breakdown factors that fall', ANODE, {}, set('mean_coating_breakdown_factor', 0.5), /in code_values the coating breakdown factors must not fall/],
  ['a value given twice', DNV, {}, c => { c.values.push({ ...c.values[0] }); }, /gamma_sc: give it once/],
  ['an unknown value', DNV, {}, c => { c.values.push({ field: 'gamma_new', value: 1, unit: 'dimensionless' }); }, /unknown field in code_values.*cannot represent it/],
  ['an unknown field beside the values', SN, {}, c => { c.text = 'a page'; }, /unknown field/],
  ['an unknown field in a value', SN, {}, c => { c.values[0].note = 'a page'; }, /unknown field/],
  ...['standard', 'edition', 'clause'].flatMap(key => [
    [`a long ${key}`, SN, {}, c => { c[key] = LONG; }, new RegExp(`code_values\\.${key}: must have at most 40 characters`)],
    [`a ${key} of two lines`, SN, {}, c => { c[key] = 'one\ntwo'; }, new RegExp(`code_values\\.${key}: must match the pattern`)],
    [`an empty ${key}`, SN, {}, c => { c[key] = ''; }, new RegExp(`code_values\\.${key}: must match the pattern`)],
  ]),
  ['a long field name', SN, {}, c => { c.values[0].field = LONG; }, /field: must have at most 40 characters/],
  ['a long unit', SN, {}, c => { c.values[0].unit = 'x'.repeat(21); }, /unit: must have at most 20 characters/],
  // Formulas that the tools do not have.
  ['slopes that do not meet', SN, {}, set('log10_a2', 15.5), /do not meet at slope_change_cycles.*cannot represent it/],
  ['two slopes in free corrosion', SN, { environment: 'free_corrosion' }, c => { c.values.push({ field: 'm2', value: 5, unit: 'dimensionless' }); },
    /m2: not used with free_corrosion.*cannot represent it/],
  ['a system test in the normal class', DNV, {}, c => { c.values.push({ field: 'system_pressure_test_factor', value: 1.03, unit: 'dimensionless' }); },
    /system_pressure_test_factor: used only in safety class low.*cannot represent it/],
];

describe('refusals', () => {
  test.each(REFUSED)('%s: %s', (_, name, change, edit, words) => {
    const args = withValues(name, { ...toolNamed(name).example, ...change });
    expect(reply(name, args).isError).toBe(false);
    edit(args.code_values);
    const text = refusal(name, args);
    expect(text).toMatch(/^Input refused\. /);
    expect(text).toMatch(words);
  });

  test('NaN and infinity cannot pass: in JSON, and at the check itself', () => {
    const args = withValues(SN, toolNamed(SN).example, { m1: 4.321 });
    const body = text => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: SN, arguments: args } }).replace('4.321', text);
    const post = text => JSON.parse(server().handle({ method: 'POST', headers: JSON_HEADERS, body: body(text) }).body);
    expect(post('NaN').error.message).toMatch(/not valid JSON/);
    expect(post('1e400').result.content[0].text).toMatch(/value: must be a finite number/);
    for (const value of [NaN, Infinity, -Infinity]) {
      expect(codeValuesProblem(toolNamed(SN), withValues(SN, toolNamed(SN).example, { m1: value }))).toMatch(/m1: must be at least 1 and at most 10/);
    }
  });

  // PRO-141: fewer than 1e4 allowable cycles is calculated and warned about, no longer refused.
  test('a warning that only the supplied values raise names the side, and no PASS is given', () => {
    const args = { ...toolNamed(SN).example, stress_histogram: [{ stress_range_mpa: 400, cycles: 1 }] };
    const { warnings, result } = envelope(SN, withValues(SN, args, { log10_a1: 11.2, log10_a2: 14 }));
    expect(warnings.join(' ')).toMatch(/With the supplied values: A stress range gives fewer than 1e4/);
    expect(result.with_supplied_values.verdicts).toEqual([expect.objectContaining({ field: 'pass_fail', value: 'OUTSIDE_CURVE_RANGE' })]);
  });

  test('the other tools do not take the input', () => {
    for (const tool of TOOLS.filter(t => !t.codeValues)) {
      expect(refusal(tool.name, { ...tool.example, code_values: { ...CODE, values: [] } })).toMatch(/unknown field/);
    }
  });
});

describe('warnings', () => {
  test.each([
    [SN, {}, { reference_thickness_mm: 50 }, /^Check reference_thickness_mm against the document\. The supplied value, 50 \[mm\], is outside the ordinary range of 16 to 32/],
    [DNV, {}, { gamma_sc: 1.5 }, /^Check gamma_sc against the document.*1 to 1\.4/],
    [ANODE, {}, { mean_current_density_ma_m2: 8 }, /^Check mean_current_density_ma_m2 against the document.*20 to 500/],
    [ANODE, {}, { design_driving_voltage_v: 0.1 }, /^Check design_driving_voltage_v against the document.*0\.15 to 0\.35/],
    [ANODE, {}, { anode_utilisation_factor: 0.92 }, /above 0\.90, the highest that we accept for this anode shape/],
  ])('%s %j %j is calculated with a warning', (name, change, changes, words) => {
    const { warnings } = envelope(name, withValues(name, { ...toolNamed(name).example, ...change }, changes));
    expect(warnings[0]).toBe(SENTENCE);
    expect(warnings.filter(w => words.test(w))).toHaveLength(1);
  });

  test('every reply says what a changed formula means and what stays ours', () => {
    for (const name of NAMES) {
      const { result, notice } = envelope(name, withValues(name, toolNamed(name).example));
      expect(result.statement).toBe(SENTENCE);
      expect(result.cannot_represent).toMatch(/another formula.*cannot represent it/);
      expect(result.kept_from_our_method.length).toBeGreaterThan(0);
      expect(notice).toMatch(/^Screening result/);
    }
  });

  test('a doubtful unit still withholds the pass on both sides', () => {
    const args = { ...toolNamed(SN).example, stress_histogram: [{ stress_range_mpa: 0.08, cycles: 1e6 }] };
    const { result } = envelope(SN, withValues(SN, args));
    expect([result.with_supplied_values.verdicts[0].value, result.with_our_values.pass_fail]).toEqual(['CHECK_UNITS', 'CHECK_UNITS']);
  });
});

describe('the input stays with the caller', () => {
  const MARK = 'QZXJ';
  const places = [
    c => { c.standard = `${MARK} `.repeat(20); }, c => { c.edition = `${MARK}\n`; }, c => { c.clause = `<${MARK}>`; },
    c => { c[MARK] = 1; }, c => { c.values[0][MARK] = 1; }, c => { c.values[0].field = MARK; }, c => { c.values[0].unit = MARK; },
    c => { c.values[0].value = MARK; }, c => { c.values[0].value = 98765.4321; },
  ];
  test.each(NAMES)('%s: a refusal repeats nothing, and a reply holds only names and values', name => {
    const lines = [];
    const { call } = server({ log: entry => lines.push(entry) });
    for (const edit of places) {
      const args = withValues(name, clone(toolNamed(name).example));
      edit(args.code_values);
      const result = call(name, args);
      expect(result.isError).toBe(true);
      expect(JSON.stringify(result)).not.toMatch(/QZXJ|98765/);
    }
    const args = withValues(name, toolNamed(name).example);
    Object.assign(args.code_values, { standard: 'QZXJ-S', edition: 'QZXJ-E', clause: 'QZXJ-C' });
    const result = call(name, args);
    expect(result.isError).toBe(false);
    expect(result.structuredContent.inputs).toEqual(args);
    const names = new Set(JSON.stringify(result).match(/QZXJ-?\w*/g));
    expect([...names].sort()).toEqual(['QZXJ-C', 'QZXJ-E', 'QZXJ-S']);
    expect(lines).toHaveLength(places.length + 1);
    for (const line of lines) {
      expect(Object.keys(line).sort()).toEqual(['client', 'duration_ms', 'event', 'ip_hash', 'ok', 'status', 'tier', 'tool']);
      expect(JSON.stringify(line)).not.toMatch(/QZXJ|98765|code_values/);
    }
  });
});

describe('without the input nothing changes', () => {
  test('no reply mentions supplied values', () => {
    for (const name of NAMES) {
      expect(JSON.stringify(reply(name, toolNamed(name).example))).not.toMatch(/supplied|code_values/i);
    }
  });
});

describe('code_values_needed', () => {
  const list = args => envelope('code_values_needed', args).result;
  const ourValues = result => Object.fromEntries(result.values.map(v => [v.field, v.our_value]));

  test('free corrosion keeps one slope down to the lowest stress range', () => {
    const curve = { detail_class: 'D', environment: 'free_corrosion' };
    const lookup = list({ calculation: SN, ...curve });
    expect(lookup.kept_from_our_method.join(' ')).toMatch(/free corrosion uses one slope/i);
    const stress_histogram = [20, 10].map(stress_range_mpa => ({ stress_range_mpa, cycles: 1 }));
    const { bins } = envelope(SN, { ...toolNamed(SN).example, ...curve, thickness_mm: 25, stress_histogram }).result;
    // Class D at reference thickness, N = 10^11.687 / S^3.
    expect(bins.map(b => Math.round(b.allowable_cycles))).toEqual([60800901, 486407206]);
  });

  test('the S-N lookup cites all environments until one is selected', () => {
    const lookup = args => envelope('code_values_needed', { calculation: SN, ...args }).method;
    const all = lookup({});
    for (const [environment, table] of [['air', 'Table 2-1'], ['seawater_cp', 'Table 2-2'], ['free_corrosion', 'Table 2-3']]) {
      expect(all.references.join(' ')).toContain(table);
      expect(all.citations[0].section).toContain(table);
      expect(lookup({ environment }).citations[0].section).toBe(`Sec. 2.4, ${table}`);
    }
  });

  test('the anode lookup limits its defaults to ambient seawater', () => {
    const lookup = list({ calculation: ANODE, b401_edition: '2021' });
    expect(ourValues(lookup)).toMatchObject({ anode_capacity_ah_per_kg: 2000, design_driving_voltage_v: 0.25 });
    expect(lookup.kept_from_our_method.join(' ')).toMatch(/ambient seawater.*anode surface temperature up to 30 °C/);
  });

  test.each([
    [{ calculation: SN, detail_class: 'F', environment: 'air' },
      { m1: 3, log10_a1: 11.855, m2: 5, log10_a2: 15.091, slope_change_cycles: 1e7, thickness_exponent_k: 0.25, reference_thickness_mm: 25 }],
    [{ calculation: SN, detail_class: 'D', environment: 'free_corrosion' },
      { m1: 3, log10_a1: 11.687, thickness_exponent_k: 0.2, reference_thickness_mm: 25 }],
    [{ calculation: SN }, { m1: null, log10_a1: null, m2: null, log10_a2: null, slope_change_cycles: null, thickness_exponent_k: null, reference_thickness_mm: 25 }],
    [{ calculation: DNV, safety_class: 'low' }, { gamma_sc: 1.046, system_pressure_test_factor: 1.03, gamma_m: 1.15, gamma_inc: 1.1, alpha_u: 0.96 }],
    [{ calculation: DNV, safety_class: 'high' }, { gamma_sc: 1.308, gamma_m: 1.15, gamma_inc: 1.1, alpha_u: 0.96 }],
    [{ calculation: DNV }, { gamma_sc: null, system_pressure_test_factor: null, gamma_m: 1.15, gamma_inc: 1.1, alpha_u: 0.96 }],
    [{ calculation: ANODE, b401_edition: '2021' }, {
      ...Object.fromEntries(['initial', 'mean', 'final'].flatMap(p => [[`${p}_current_density_ma_m2`, null], [`${p}_coating_breakdown_factor`, null]])),
      anode_utilisation_factor: null, anode_capacity_ah_per_kg: 2000, design_driving_voltage_v: 0.25 }],
  ])('%j', (args, expected) => {
    const result = list(args);
    expect(ourValues(result)).toEqual(expected);
    const basis = 'AceEngineer judgement, not from a standard';
    expect(result.ordinary_range_basis).toBe(basis);
    expect(JSON.stringify(result).split(basis)).toHaveLength(2);
    for (const v of result.values) {
      expect([v.field, v.our_value === null]).toEqual([v.field, Boolean(v.our_value_note)]);
      for (const key of ['unit', 'meaning', 'where_it_normally_stands', 'refused_unless']) expect(v[key]).toEqual(expect.stringMatching(/\S/));
    }
  });

  test('the listed fields and units are exactly those that the calculation accepts', () => {
    for (const [calculation, choice] of [[SN, { detail_class: 'E', environment: 'seawater_cp' }], [DNV, { safety_class: 'low' }], [ANODE, { b401_edition: '2005' }]]) {
      const args = { ...toolNamed(calculation).example, ...choice };
      const values = list({ calculation, ...choice }).values.map(v => ({ field: v.field, unit: v.unit, value: v.our_value ?? args[v.field] }));
      expect(reply(calculation, { ...args, code_values: { ...CODE, values } }).isError).toBe(false);
    }
  });

  test('our own values are ordinary and within the limits', () => {
    for (const { tool, arguments: args } of golden.cases.filter(c => NAMES.includes(c.tool) && c.outcome && c.tool !== ANODE)) {
      const { warnings } = envelope(tool, withValues(tool, args));
      expect([tool, warnings.filter(w => /^Check \w+ against the document/.test(w))]).toEqual([tool, []]);
    }
  });

  // Issue #509: a code identifier leads to the calculation that takes values from that code.
  test.each([
    ['DNV-RP-C203', SN, { detail_class: 'F', environment: 'air' }],
    ['dnv rp c203', SN, {}],
    ['DNV-ST-F101', DNV, { safety_class: 'low' }],
    ['DNV-OS-F101', DNV, { safety_class: 'high' }],
    ['DNV.RP.B401', ANODE, { b401_edition: '2010' }],
    // The DNV GL numbers of the same codes (2014 to 2020) lead to the same calculation (second reader, round 2, point 2).
    ['DNVGL-RP-B401', ANODE, {}],
    ['DNVGL-RP-B401', ANODE, { b401_edition: '2017' }],
    ['dnvgl st f101', DNV, { safety_class: 'normal' }],
    ['DNVGL-ST-F101', DNV, {}],
    ['DNVGL-RP-C203', SN, { detail_class: 'W3', environment: 'seawater_cp' }],
    // DNVGL-RP-0005 is the DNV GL number of DNV-RP-C203 from 2014 (second reader, round 3, point 1).
    ['DNVGL-RP-0005', SN, { detail_class: 'F', environment: 'air' }],
    ['dnvgl rp 0005', SN, {}],
  ])('code_id %s lists the values of %s', (code_id, calculation, choice) => {
    const byCode = envelope('code_values_needed', { code_id, ...choice });
    const byName = envelope('code_values_needed', { calculation, ...choice });
    expect(byCode.result).toEqual(byName.result);
    expect(byCode.method.edition_basis).toEqual(byName.method.edition_basis);
    expect(list({ calculation, code_id, ...choice })).toEqual(byName.result);
  });

  test('a code that no calculation takes values from is refused with the codes covered, and nothing is guessed', () => {
    for (const code_id of ['NFPA 70', 'NFPA 70E', 'UL 1741', 'ASHRAE TC 9.9', 'ASME B31.3', 'ASME Y14.5-2018', 'AASHTO LRFD', 'AREMA',
      '49 CFR Part 237', 'ISO 31000', 'ANSI-ANS-8', 'DNV-RP-C20', 'DNVGL-RP-C20', 'DNVGL-OS-F102', 'DNVGL-RP-0004', 'DNVGL-RP-005', '0']) {
      const text = refusal('code_values_needed', { code_id });
      expect(text).toMatch(/^Input refused\. code_id: no calculation here takes values from that code yet\. Codes covered: DNV-RP-C203, DNVGL-RP-C203, DNVGL-RP-0005, DNV-ST-F101, DNVGL-ST-F101, DNV-OS-F101, DNV-RP-B401, DNVGL-RP-B401\. /);
      expect(text.replace(/Codes covered: [^.]*\./, '')).not.toContain(code_id);
    }
  });

  test('code_id refuses a code of another calculation, inputs of another calculation and malformed values', () => {
    expect(refusal('code_values_needed', { calculation: SN, code_id: 'DNV-ST-F101' })).toMatch(/code_id: that code belongs to pipe_pressure_containment_dnv/);
    expect(refusal('code_values_needed', { code_id: 'DNV-RP-C203', safety_class: 'low' })).toMatch(/safety_class: not an input of this calculation/);
    expect(refusal('code_values_needed', {})).toMatch(/calculation: field required, not given\. Add it, or give code_id/);
    for (const code_id of [true, false, 0, -1, NaN, Infinity, -Infinity, null, 101, 2 ** 53, {}, [], ['DNV-RP-C203'], { id: 'DNV-RP-C203' },
      '', ' ', '-DNV', 'DNV;RP', 'DNV-RP-C203:2016', 'DNV\u00a0RP', 'DNV-RP-C203\n', 'x'.repeat(41)]) {
      expect([code_id, refusal('code_values_needed', { code_id })]).toEqual([code_id, expect.stringMatching(/code_id: /)]);
    }
  });

  test('the edition we checked is the edition of the tool', () => {
    expect(list({ calculation: SN }).edition_we_checked).toBe('2011-10');
    expect(list({ calculation: DNV }).edition_we_checked).toBe('2013-10');
    expect(list({ calculation: ANODE, b401_edition: '2005' }).edition_we_checked).toBe('2005-01, amended 2008-04');
    expect(list({ calculation: ANODE, b401_edition: '2021' }).edition_we_checked).toBe('2021-05, value tables only');
  });

  test('the input is the same in every tool that takes it, and each of them points to the list', () => {
    const takers = TOOLS.filter(t => t.inputSchema.properties.code_values);
    expect(takers.map(t => t.name).sort()).toEqual([...NAMES].sort());
    for (const tool of takers) {
      expect(tool.inputSchema.properties.code_values).toBe(takers[0].inputSchema.properties.code_values);
      expect(tool.inputSchema.required).not.toContain('code_values');
      expect(tool.description).toContain('code_values_needed');
    }
    // Some clients cut or refuse a tool description above 1024 characters.
    for (const tool of [...takers, toolNamed('code_values_needed')]) expect([tool.name, tool.description.length <= 1024]).toEqual([tool.name, true]);
  });
});

describe('the worked example', () => {
  const doc = fs.readFileSync(path.join(ROOT, 'docs', 'mcp', 'CODE_VALUES.md'), 'utf8');
  const [args, shown] = [...doc.matchAll(/^```json\n([\s\S]*?)^```$/gm)].map(m => JSON.parse(m[1]));

  test('docs/mcp/CODE_VALUES.md shows what the server returns, with values marked as made up', () => {
    const { result } = envelope(DNV, args);
    expect(result).toMatchObject(shown);
    expect(doc).toMatch(/made up/i);
    expect(args.code_values.standard).toBe('Made-up Code');
  });

  test('the /mcp/ page gives the same numbers, marked as made up', () => {
    const page = fs.readFileSync(path.join(ROOT, 'content', 'mcp', 'index.html'), 'utf8');
    const section = /<h2 id="own-edition">[\s\S]*?(?=<h2 )/.exec(page)[0];
    const d = shown.differences[0];
    for (const words of ['made up', shown.statement, d.with_supplied_values.toFixed(2), d.with_our_values.toFixed(2)]) expect(section).toContain(words);
  });
});
