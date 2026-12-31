'use strict';

// PRO-110 (#431): every refusal tells the user what to change. It names the input, the value received,
// what is allowed with its unit and the next step, and shows no internal name, path or stack trace.
const fs = require('fs');
const path = require('path');
const { server, TOOLS, golden, toolNamed } = require('./mcp-tools/_helpers');

const CASES_DIR = path.join(__dirname, 'mcp-tools');
const BAD_INPUTS = fs.readdirSync(CASES_DIR).filter(f => f.endsWith('.js') && !f.startsWith('_'))
  .flatMap(f => (require(path.join(CASES_DIR, f)).badInputs || []).map(([label, mutate]) => [f.slice(0, -3), label, mutate]));

const clone = value => JSON.parse(JSON.stringify(value));
const call = (name, args) => server().call(name, args);
const refusal = (name, args) => {
  const result = call(name, args);
  expect(result.isError).toBe(true);
  return result.content[0].text;
};
const envelope = (name, args) => {
  const result = call(name, args);
  expect(result.isError).toBe(false);
  return result.structuredContent;
};

/** Every field name in a tool's input schema, at any depth. */
function fieldNames(tool) {
  const names = new Set();
  const walk = schema => {
    if (!schema) return;
    for (const [key, sub] of Object.entries(schema.properties || {})) { names.add(key); walk(sub); }
    walk(schema.items);
  };
  walk(tool.inputSchema);
  return [...names];
}

const NEXT_STEP = /\b(give|enter|add|use|omit|check|ask|supply|insert|increase|lengthen|shorten|split|leave|look|correct|change|make|try|round|needs? an?)\b/i;
const INTERNAL = [/\/home\//, /mcp-server/, /\.js\b/, /\bat \S+:\d+:\d+/, /\b(Type|Range|Reference)Error\b/, /\bundefined\b/, /\bNaN\b/, /\[object /];

const ALL_REFUSALS = [
  ...golden.cases.filter(c => c.refused).map(c => [c.tool, `reference case: ${c.label}`, () => clone(c.arguments)]),
  // weather_window keeps its refused inputs in mcp-server.test.js; two of them here.
  ['weather_window', 'negative wave height', () => ({ ...clone(toolNamed('weather_window').example), hs_series_m: [1, -2, 1] })],
  ['weather_window', 'workability above 100 %', () => ({ ...clone(toolNamed('weather_window').example), required_workability_pct: 150 })],
  ...BAD_INPUTS.map(([name, label, mutate]) => [name, label, () => { const args = clone(toolNamed(name).example); mutate(args); return args; }]),
];

describe('every refusal names an input and a next step, and nothing internal', () => {
  test('the cases cover every tool', () => {
    expect(new Set(ALL_REFUSALS.map(([name]) => name))).toEqual(new Set(TOOLS.map(t => t.name)));
  });

  test.each(ALL_REFUSALS)('%s: %s', (name, label, args) => {
    const text = refusal(name, args());
    expect(text.startsWith('Input refused. ')).toBe(true);
    const body = text.slice('Input refused. '.length);
    if (body !== 'arguments must be a JSON object') {
      const named = fieldNames(toolNamed(name)).some(field => new RegExp(`(^|[^A-Za-z_])${field}([^A-Za-z_]|$)`).test(body));
      expect([label, named]).toEqual([label, true]);
      expect([label, NEXT_STEP.test(body)]).toEqual([label, true]);
    }
    for (const pattern of INTERNAL) expect([label, pattern.test(text)]).toEqual([label, false]);
  });
});

describe('a refused number is named back with its unit, the allowed range and the next step', () => {
  test('above the range', () => {
    expect(refusal('pipe_collapse', { ...toolNamed('pipe_collapse').example, outside_diameter_m: 12.75 }))
      .toMatch(/^Input refused\. outside_diameter_m: must be at most 5 m, received 12\.75 m\. Enter a value from 0\.01 to 5 m\. Check the unit of outside_diameter_m/);
  });

  test('an exclusive bound', () => {
    expect(refusal('sling_tension', { ...toolNamed('sling_tension').example, angle_from_vertical_deg: 90 }))
      .toMatch(/angle_from_vertical_deg: must be less than 90 degrees, received 90 degrees\. Enter a value at least 0 and less than 90 degrees\. .*An angle from horizontal must be subtracted from 90\./);
  });

  test('a number given as text', () => {
    expect(refusal('seabed_pressure', { ...toolNamed('seabed_pressure').example, density_kg_m3: '1025 kg/m3' }))
      .toBe('Input refused. density_kg_m3: must be a number, for example 1025; received the text "1025 kg/m3". Enter a number greater than 0 and at most 5000 kg/m3. '
        + 'Give the number without quotes or a unit; the unit is fixed by the field name.');
  });

  test('a missing field says what to add', () => {
    const args = { ...toolNamed('casing_kick_tolerance').example };
    delete args.kick_intensity_ppg;
    expect(refusal('casing_kick_tolerance', args)).toBe('Input refused. kick_intensity_ppg: field required, not given. Add it as a number from 0 to 10 ppg.');
  });

  test('an unknown field is named and the fields of the tool are listed', () => {
    expect(refusal('snapback_energy', { ...toolNamed('snapback_energy').example, line_load_kn: 2000 }))
      .toBe('Input refused. unknown field "line_load_kn": use only the fields in the tool\'s schema '
        + '(line_load_t, line_length_m, line_mbl_t, elongation_at_break_percent).');
  });

  test('a long text is described, not repeated', () => {
    const text = refusal('bsee_lease_history', { area: 'Mississippi Canyon', block: 778 });
    expect(text).toMatch(/area: must have at most 2 characters, received 18\. Shorten it\./);
    expect(text).not.toContain('Mississippi');
  });

  test('a refusal from the calculation states the values it concerns', () => {
    const burst = toolNamed('pipe_burst').example;
    expect(refusal('pipe_burst', { ...burst, wall_thickness_m: burst.outside_diameter_m / 2 }))
      .toMatch(/outside_diameter_m must exceed twice wall_thickness_m\. Received: outside_diameter_m [\d.]+ m; wall_thickness_m [\d.]+ m\. Correct the inputs named above and call again\./);
  });

  test('a number too large to represent gives a next step', () => {
    const text = refusal('thermal_growth', { length_m: 1e-300, expansion_coefficient_per_c: 1e-300, temperature_change_c: 1e-300 });
    expect(text).toMatch(/numeric range of this screen\. Received: length_m 1e-300 m;.*Check each input for a unit slip/);
  });
});

describe('the usual slips', () => {
  test('ksi for MPa: a modulus in ksi is refused with the conversion', () => {
    expect(refusal('pipe_collapse', { ...toolNamed('pipe_collapse').example, youngs_modulus_mpa: 30000 }))
      .toMatch(/youngs_modulus_mpa: must be at least 100000 MPa, received 30000 MPa\..*A modulus in ksi must be multiplied by 6\.895 and in GPa by 1000\./);
    expect(refusal('ovality_collapse', { ...toolNamed('ovality_collapse').example, youngs_modulus_mpa: 207 }))
      .toMatch(/received 207 MPa\..*in GPa by 1000\./);
  });

  test('inches for millimetres: a plate thickness in inches is refused or warned, and the pass is withheld', () => {
    const sn = toolNamed('sn_fatigue_life').example;
    expect(refusal('sn_fatigue_life', { ...sn, thickness_mm: 1 }))
      .toMatch(/thickness_mm: must be at least 3 mm, received 1 mm\..*A thickness in inches must be multiplied by 25\.4/);
    const slip = envelope('sn_fatigue_life', { ...sn, thickness_mm: 4 });
    expect(slip.warnings.join(' ')).toMatch(/Check the unit of thickness_mm\. It is read in mm, and the value, read as 4 mm, is below the ordinary range of 6 to 200 mm/);
    expect(slip.result.pass_fail).not.toBe('PASS');
    expect(envelope('sn_fatigue_life', sn).warnings.join(' ')).not.toMatch(/thickness_mm/);
  });

  test('tonnes for kilonewtons: the hints of load fields give the factor', () => {
    const light = envelope('mudmat_bearing_capacity', { ...toolNamed('mudmat_bearing_capacity').example, vertical_load_kn: 20, horizontal_load_kn: 1, moment_knm: 0 });
    expect(light.warnings.join(' ')).toMatch(/vertical_load_kn is in kN: .*in tonnes-force multiplied by 9\.81/);
    const tension = envelope('pipe_combined_loading', { ...toolNamed('pipe_combined_loading').example, effective_tension_kn: 0.05 });
    expect(tension.warnings.join(' ')).toMatch(/in tonnes-force multiplied by 9\.81/);
  });

  test('diameter for radius: a stand-off anode radius twice too large is asked about, with the radius to enter', () => {
    const anode = toolNamed('cathodic_protection_anode_design').example;
    expect(envelope('cathodic_protection_anode_design', anode).warnings.join(' ')).not.toMatch(/If it is a diameter/);
    const slip = envelope('cathodic_protection_anode_design', { ...anode, anode_equivalent_radius_m: 0.2152 });
    expect(slip.warnings.join(' ')).toMatch(/Check anode_equivalent_radius_m\. It is read as a radius, 0\.2152 m, and anode_net_mass_kg fills only 2[45]\.\d+ % .*If it is a diameter, enter 0\.1076\./);
  });

  test('degrees from the vertical for degrees from the horizontal: a J-tube path that ends flat is asked about', () => {
    const example = toolNamed('jtube_pull_in').example;
    const fromVertical = clone(example);
    for (const piece of fromVertical.path) {
      for (const key of ['inclination_deg', 'start_inclination_deg', 'end_inclination_deg']) if (key in piece) piece[key] = 90 - piece[key];
    }
    const result = call('jtube_pull_in', fromVertical);
    const text = result.isError ? result.content[0].text : result.structuredContent.warnings.join(' ');
    expect(text).toMatch(/Check the reference line of path inclinations\. They are read in degrees above horizontal, and the path ends at 0 degrees.*An angle from vertical must be subtracted from 90\./);
    expect(envelope('jtube_pull_in', example).warnings.join(' ')).not.toMatch(/reference line of path inclinations/);
  });
});
