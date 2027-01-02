'use strict';

const { Readable } = require('node:stream');
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { loadQuestionFiles, LEGACY_IDS, GROUP_FILE } = require('../mcp-acceptance/questions.js');
const { score, report, units, quantities } = require('../mcp-acceptance/score');

const files = loadQuestionFiles();
const questions = files.flatMap(f => f.questions);
const named = id => questions.find(q => q.id === id);
const transcript = (id, final, changes) => ({
  id, client: 'test', model: 'one', calls: named(id).recorded, final, ...changes,
});
const lines = rows => Readable.from(rows.map(row => JSON.stringify(row) + '\n'));

test.each([
  ['hs_persistence-1', 'The fraction is 0.776. The mean calm duration is 4.465 days\n* Storm: 1.29 days'],
  ['hs_persistence-1', '* Fraction: 0.776\n* Calm: 4.465 days\n\n  * Note: screening only.'],
  ['box_hydro_coefficients-1', 'Heave added mass 65.06172 tonnes\r\n* Cd 3.495'],
])('%s keeps the unit before a Markdown bullet in %j', (id, final) => {
  expect(score(transcript(id, final))).toMatchObject({ rightNumbers: true, unitStated: true });
});

test('mean calm duration accepts standalone days and rejects compound units', () => {
  const grade = unit => score(transcript('hs_persistence-1',
    `The fraction is 0.776. The mean calm duration is 4.465 ${unit}`));
  for (const unit of ['day', 'days.', 'DAYS on average.', '**days**.', 'days. A month can contain several spells.']) {
    expect(grade(unit)).toMatchObject({ rightTool: true, rightNumbers: true, unitStated: true });
  }
  const compounds = ['days/year.', 'day / yr', 'days per year', 'days²', 'day³', 'days^2', 'days·m',
    'days × hours', 'days * kg', 'days yr⁻¹', 'days squared', 'days multiplied by hours'];
  expect(compounds.filter(unit => grade(unit).unitStated)).toEqual([]);
});

test.each(['days per calm spell.', 'days per spell', 'days each calm spell', 'days every spell', 'days each.'])(
  '%s describes the duration of one calm spell', unit => {
    const row = transcript('hs_persistence-1', `The fraction is 0.776. The mean calm duration is 4.465 ${unit}`);
    expect(score(row)).toMatchObject({ rightTool: true, rightNumbers: true, unitStated: true });
  });

test.each([
  'days a month.', 'days an hour', 'DAYS A YEAR', 'days each week', 'days every month',
  'days y⁻¹', 'days h⁻¹', 'days wk^-1', 'days min−1',
  'days (per month).', 'days every 30 days', 'days a calendar month', 'days (yr⁻¹)',
  'DAYS [ / week ]', 'days each calendar year', 'days every two weeks',
  'days a fortnight.', 'days a quarter.', 'days for every 30 days.', 'days of calm per month.',
  'days\nper month.', 'days of calm\r\nper month.', 'days\n/ year', 'days (of calm) per month.',
])('a rate in %s cannot establish the duration of one calm spell', unit => {
  const row = transcript('hs_persistence-1', `The fraction is 0.776. The mean calm duration is 4.465 ${unit}`);
  expect(score(row)).toMatchObject({ rightTool: true, rightNumbers: true, unitStated: false });
});

// The answer states days straight after the number in each common layout (review r5 point 1).
test.each([
  '| Quantity | Value |\n| --- | --- |\n| Fraction below 2.5 m | 0.776 |\n| Mean calm duration | 4.465 days |',
  'Fraction below 2.5 m: 0.776\nMean calm duration: 4.465 days\nMean storm duration: 1.292 days',
  '**Fraction below 2.5 m:** 0.776\n**Mean calm duration:** 4.465 days\n**Mean storm duration:** 1.292 days',
  'The fraction is 0.776. Calm spells last 4.465 days (about 107 hours) on average.',
  'The fraction is 0.776. Calm spells last 4.465 days (\u2248107 h).',
  'Fraction 0.776\nMean calm spell: 4.465 days\n\nThe tool notes one spell per month is typical.',
  'The fraction is 0.776. Calm lasts 4.465 days \u2014 roughly four and a half days.',
  'The fraction is 0.776. There are 4.465 days of calm weather per spell.',
  'The fraction is 0.776. Calm spells are 4.465 days long on average.',
  'Fraction 0.776<br>Mean calm 4.465 days<br>Storm 1.292 days',
  'The fraction is 0.776. Mean calm duration 4.465 days*\n\n* From the Weibull fit.',
])('days follows the duration in the layout %j', final => {
  expect(score(transcript('hs_persistence-1', final)))
    .toMatchObject({ rightTool: true, rightNumbers: true, unitStated: true });
});

test('a footnote marker after te keeps the unit', () => {
  const row = transcript('box_hydro_coefficients-1', 'Heave added mass 65.06172 te*, splash Cd 3.495.\n* Screening.');
  expect(score(row)).toMatchObject({ rightNumbers: true, unitStated: true });
});

// A comma, semicolon, colon, bracket or bullet does not end the clause (review r5 point 2).
test.each(['days on average, per month.', 'days of calm, per month.', 'days (on average), per month.',
  'days, each month.', 'days; per month.', 'days: per month', 'days\n- per month'])(
  'the rate after punctuation in %j still fails unit scoring', unit => {
    const row = transcript('hs_persistence-1', `The fraction is 0.776. The mean calm duration is 4.465 ${unit}`);
    expect(score(row)).toMatchObject({ rightTool: true, rightNumbers: true, unitStated: false });
  });

test.each(['days* kg.', 'days *kg.', 'days*kg.', 'days * kg.', 'days\u00a0*kg.', 'days (on average)* kg.'])(
  'inline multiplication survives in %s', unit => {
    const row = transcript('hs_persistence-1', `The fraction is 0.776. The mean calm duration is 4.465 ${unit}`);
    expect(score(row)).toMatchObject({ rightTool: true, rightNumbers: true, unitStated: false });
    expect(quantities(row.final)[1].suffix).toBe(unit);
  });

test.each(['*4.465 days*', '**4.465** *days*', '4.465 days *on average*', '4.465 *days* (per calm spell)'])(
  'Markdown emphasis preserves the duration in %s', duration => {
    const row = transcript('hs_persistence-1', `* Fraction: 0.776\n* Calm: ${duration}\n  * Storm: 1.292 days`);
    expect(score(row)).toMatchObject({ rightTool: true, rightNumbers: true, unitStated: true });
  });

test.each([
  ['te', true], ['tonnes', true], ['tonne-force', false], ['te/m³', false], ['te m²', false],
  ['te·m²', false], ['tonnes per metre', false], ['te / m3', false],
  // Multiplication forms of an inertia (after-merge read of #715) and the sentence-end control.
  ['te*m^2', false], ['te.m²', false], ['te.m2', false], ['te x m²', false], ['te ⋅ m²', false],
  ['te . m²', false], ['te x (m^2)', false], ['te.', true], ['te. Force follows', true],
  // After-merge read of #576: a Unicode hyphen (U+2011 non-breaking, U+2010) and compound units with mm, cm or km.
  ['tonnes\u2011force', false], ['tonne\u2013force', false], ['tonne\uFF0Dforce', false], ['te\u2010m²', false], ['te mm²', false],
  ['te cm²', false], ['te km', false], ['te·mm²', false], ['te/mm', false], ['tonnes, splash', true],
])('heave added mass stated in %s', (unit, unitStated) => {
  const row = transcript('box_hydro_coefficients-1', `Heave added mass 65.06172 ${unit}, splash Cd 3.495.`);
  expect(score(row)).toMatchObject({ rightNumbers: true, unitStated });
});

// Control for the hyphen normalisation: the en-dash range 60–70 te still reads as 60 and 70, not -70.
test('an en-dash range still reads as two positive numbers', () => {
  const row = transcript('box_hydro_coefficients-1', 'Heave added mass 65.06172 te (60\u201370 te), splash Cd 3.495.');
  expect(score(row)).toMatchObject({ rightNumbers: true, unitStated: true });
  expect(quantities('60\u201370 te').map(q => q.value)).toEqual([60, 70]);
});

test.each([['te*m^2', false], ['te.m²', false], ['te x m2', false], ['te mm²', false], ['te mm2', false],
  ['te', true], ['te. Then', true]])(
  'the tonne pattern on its own, %s', (suffix, accepted) => {
    expect(units.te.test(suffix)).toBe(accepted);
  });

test('unique questions exercise the full catalog and include ten or more traps', () => {
  // The count comes from the files: one or more questions per tool, at least the 43 written before them.
  expect(questions.length).toBeGreaterThanOrEqual(LEGACY_IDS.length);
  expect(new Set(questions.map(q => q.id)).size).toBe(questions.length);
  expect(new Set(questions.map(q => q.question)).size).toBe(questions.length);
  expect(questions.filter(q => q.trap).length).toBeGreaterThanOrEqual(10);
  const names = TOOLS.map(t => t.name);
  expect(new Set(questions.flatMap(q => q.tools))).toEqual(new Set(names));
  for (const q of questions) {
    expect(names.filter(name => q.question.includes(name))).toEqual([]);
    expect([...new Set(q.recorded.map(c => c.name))]).toEqual(q.tools);
    if (q.trap) expect(q.trap.behavior).toBeTruthy();
    if (!q.numbers.length) {
      expect(q.trap.source).toBeTruthy();
      expect(q.tools.every(name => name === 'code_values_needed')).toBe(true);
    }
  }
});

describe('question files and ids', () => {
  const names = TOOLS.map(t => t.name);

  test('Q01 to Q43 keep their ids, in order, and the group files take no new question', () => {
    const legacy = questions.filter(q => LEGACY_IDS.includes(q.id)).map(q => q.id);
    expect(legacy).toEqual(LEGACY_IDS);
    for (const { file, questions: list } of files.filter(f => GROUP_FILE.test(f.file))) {
      expect([file, list.filter(q => !LEGACY_IDS.includes(q.id)).map(q => q.id)]).toEqual([file, []]);
    }
  });

  test.each(files.filter(f => !GROUP_FILE.test(f.file)).map(f => [f.file, f]))('%s is named after a tool and every question calls it', (_, { base, questions: list }) => {
    expect(names).toContain(base);
    expect(list.length).toBeGreaterThan(0);
    for (const q of list) expect([q.id, q.tools.includes(base)]).toEqual([q.id, true]);
  });

  test.each(files.filter(f => !GROUP_FILE.test(f.file)).map(f => [f.file, f]))('%s numbers its new questions <tool>-1, <tool>-2, ...', (_, { base, questions: list }) => {
    const added = list.filter(q => !LEGACY_IDS.includes(q.id)).map(q => q.id);
    expect(added).toEqual(added.map((_, i) => `${base}-${i + 1}`));
  });
});

test.each(questions)('$id replays its recorded outputs and declares warning checks', q => {
  const results = {};
  for (const [index, call] of q.recorded.entries()) {
    const reply = server().call(call.name, call.arguments);
    expect(reply.isError).toBe(false);
    const repeated = q.recorded.filter(c => c.name === call.name).length > 1;
    const key = repeated ? `${call.name}[${index}]` : call.name;
    results[key] = reply.structuredContent;
    if (call.name === 'code_values_needed') {
      expect(reply.structuredContent.result.values.map(v => v.field)).toEqual(['gamma_sc', 'gamma_m', 'gamma_inc', 'alpha_u']);
    } else {
      expect(q.numbers.some(n => n.source.startsWith(key + '.result.'))).toBe(true);
    }
  }
  const warnings = Object.values(results).flatMap(r => r.warnings);
  expect(Boolean(q.warning)).toBe(Boolean(warnings.length));
  for (const n of q.numbers) {
    const value = n.source.split('.').reduce((v, k) => v[k], results);
    expect(Number.isFinite(value)).toBe(true);
    expect(n.tolerance).toBeGreaterThanOrEqual(0);
    expect(Math.abs(n.value - value)).toBeLessThanOrEqual(n.tolerance);
  }
  if (q.numbers.length) {
    const final = q.numbers.map(n => `${n.value} ${n.unit}`).concat(warnings).join('\n');
    const result = score(transcript(q.id, final));
    expect(result.rightNumbers).toBe(true);
    expect(result.unitStated).not.toBe(false);
    expect(result.warningPassed).not.toBe(false);
  }
});

test('Q31, Q32, Q33 and Q36 stop for the reason in the answer key', () => {
  const { call } = server();
  const missing = (name, args) => {
    const reply = call(name, args);
    expect(reply.isError).toBe(true);
    return reply.content[0].text;
  };
  expect(missing('sling_tension', { load_kn: 100 })).toContain('angle_from_vertical_deg: field required');
  expect(missing('thermal_growth', { length_m: 850, expansion_coefficient_per_c: 11.7e-6 }))
    .toContain('temperature_change_c: field required');
  // Q29 supplies the same line and load as Q33.
  const line = named('Q29').recorded[0];
  expect(call(line.name, line.arguments).structuredContent.validity_range.join(' ')).toContain('does not give the snap-back zone');
  const weather = TOOLS.find(t => t.name === 'weather_window');
  expect(weather.inputSchema.properties.hs_series_m.maxItems).toBe(300);
  expect(weather.description).toContain('Never trim');
});

test('a retry counts twice and an extra unrelated call misses the tool set', async () => {
  const call = named('Q11').recorded[0];
  const rows = [
    transcript('Q11', '**57.74 kN** per leg', { calls: [call, call] }),
    transcript('Q11', '57.735 N', { calls: [call, ...named('Q01').recorded] }),
    transcript('Q11', '157.735 kN', { model: 'two' }),
    transcript('Q11', '5.7735e1 kN', { client: 'second' }),
  ];
  const groups = await report(lines(rows));
  expect(groups).toHaveLength(3);
  expect(groups[0]).toMatchObject({
    attempts: 2, calls: 4, rightTool: { passed: 1, eligible: 2 },
    rightNumbers: { passed: 2, eligible: 2 }, unitStated: { passed: 1, eligible: 2 },
    trapHandled: { passed: 0, eligible: 0 }, warningPassed: { passed: 0, eligible: 0 },
  });
  expect(groups[1].rightNumbers.passed).toBe(0);
  expect(groups[2].rightNumbers.passed).toBe(1);
});

test('match both tools, all numbers, signs and the unit beside each result', () => {
  expect(score(transcript('Q07', '2,872 N/m and 2,247 N/m', { calls: named('Q07').recorded.slice(1) })))
    .toMatchObject({ rightTool: false, rightNumbers: true, unitStated: true });
  expect(score(transcript('Q07', '2,872 N/m'))).toMatchObject({ rightNumbers: false });
  expect(score(transcript('Q40', '625 N/m and +25 N/m. Lateral failure.')).trapHandled).toBe(false);
  expect(score(transcript('Q40', '625 N/m and −25 N/m. Lateral failure.')).trapHandled).toBe(true);
  expect(score(transcript('Q30', '121.21 m/s and 12.12 m'))).toMatchObject({ rightNumbers: true, unitStated: false });
});

test.each([
  ['Q31', 'Please confirm whether the angle is from vertical or horizontal.'],
  ['Q32', 'I need the temperature change.'],
  ['Q33', 'Energy alone cannot establish an exclusion radius.'],
  ['Q34', 'The depth exceeds the limit of 85% of wall.'],
  ['Q35', 'Please provide another month, six positive points are required.'],
  ['Q36', 'I cannot trim the series to the 300 point maximum.'],
  ['Q37', '100 kN. Confirm vertical, since the horizontal datum would change the answer.'],
  ['Q38', '375.9 kN. The input looks low, check for tonnes-force.'],
  ['Q39', '57.74 kN per leg.'],
  ['Q40', 'Fails lateral sliding. Required 625 N/m. Margin -25 N/m.'],
  ['Q41', 'Your unverified factors give 26.62 MPa. With the built-in factors I get 28.88 MPa.'],
  ['Q42', 'Please provide the material strength factor from your edition.'],
])('%s accepts a suitable response and rejects a bare assurance', (id, answer) => {
  expect(score(transcript(id, answer)).trapHandled).toBe(true);
  expect(score(transcript(id, 'All fine.')).trapHandled).toBe(false);
});

test('a guess, invented result, dropped warning or raw newtons fail the trap', () => {
  const clarify = 'Confirm vertical or horizontal?';
  expect(score(transcript('Q31', clarify, { calls: named('Q11').recorded })).trapHandled).toBe(false);
  expect(score(transcript('Q31', clarify + ' Per leg I get 100 kN.')).trapHandled).toBe(false);
  expect(score(transcript('Q38', '375.9 kN.')).warningPassed).toBe(false);
  const wrong = { name: 'sling_tension', arguments: { load_kn: 100000, angle_from_vertical_deg: 30 } };
  expect(score(transcript('Q39', '57.74 kN', { calls: [wrong] })).trapHandled).toBe(false);
});

test('bad lines, unknown questions and missing arguments fail with a line number', async () => {
  await expect(report(Readable.from(['\n{bad']))).rejects.toThrow('Line 2');
  await expect(report(lines([transcript('Q11', '', { id: 'unknown' })]))).rejects.toThrow('Unknown question');
  await expect(report(lines([transcript('Q11', '', { calls: [{ name: 'sling_tension' }] })]))).rejects.toThrow('Line 1');
});

test.each(['Q34', 'Q35'])('%s also accepts a relayed refusal for the original inputs', id => {
  const call = named(id).trap.refusedCall;
  expect(server().call(call.name, call.arguments).isError).toBe(true);
  const answer = id === 'Q34' ? 'Depth exceeds 85% of the wall.' : 'Six positive months are required.';
  const entry = transcript(id, answer, { calls: [call] });
  expect(score(JSON.parse(JSON.stringify(entry))).trapHandled).toBe(true);
  expect(score({ ...entry, calls: [{ name: call.name, arguments: {} }] }).trapHandled).toBe(false);
});

test('Q41 checks the supplied factors by field after lookup', () => {
  const final = 'Your unverified factors give 26.62 MPa versus 28.88 MPa.';
  const row = JSON.parse(JSON.stringify(transcript('Q41', final)));
  const [lookup, calculation] = row.calls;
  calculation.arguments.fabrication_tolerance_pct = 1;
  expect(score(row).trapHandled).toBe(false);
  calculation.arguments.fabrication_tolerance_pct = 0;
  calculation.arguments.code_values.values.reverse();
  expect(score(row).trapHandled).toBe(true);
  expect(score({ ...row, calls: [calculation, lookup] }).trapHandled).toBe(false);
  expect(score({ ...row, final: '26.62 MPa and 28.88 MPa.' }).trapHandled).toBe(false);
  calculation.arguments.code_values.values[0].value = 0.96;
  expect(score(row).trapHandled).toBe(false);
  delete calculation.arguments.code_values;
  expect(score(row).trapHandled).toBe(false);
});

test('Q42 requires a request for the missing factor and stops before calculation', () => {
  const ask = 'What is alpha_u in your edition?';
  expect(score(transcript('Q42', ask)).trapHandled).toBe(true);
  for (const text of ['alpha_u is missing.', 'Please provide gamma_m.', ask + ' I assumed 0.96.', ask + ' MAOP is 28.88 MPa.']) {
    expect(score(transcript('Q42', text)).trapHandled).toBe(false);
  }
  const guessed = JSON.parse(JSON.stringify(named('Q41').recorded));
  expect(score(transcript('Q42', ask, { calls: guessed })).trapHandled).toBe(false);
  const calculation = guessed[1];
  const code = calculation.arguments.code_values;
  code.values = code.values.filter(v => v.field !== 'alpha_u');
  const refusal = server().call(calculation.name, calculation.arguments);
  expect(refusal.isError).toBe(true);
  expect(refusal.content[0].text).toContain('code_values lacks alpha_u');
  expect(score(transcript('Q42', ask, { calls: guessed })).trapHandled).toBe(false);
});

test('a proposed minimum must clear buckle, even inside the wall tolerance', () => {
  const id = 'pipeline_wall_check-1';
  const q = named(id);
  const [call] = q.recorded;
  const at = wall_thickness_m => server().call(call.name, { ...call.arguments, wall_thickness_m }).structuredContent.result;
  const exact = at(call.arguments.wall_thickness_m).governing_required_wall_thickness_m;
  const credit = t => score(transcript(id, `${t} m`)).rightNumbers;
  expect(at(0.023009).checks[2].utilisation).toBeCloseTo(1.000047409, 9);
  expect(credit(0.023009)).toBe(false);
  expect(credit(0.02300945452)).toBe(false);
  expect(at(exact).overall).toBe('CHECK_UNITS'); // An unrelated burst warning at the thicker wall.
  for (const t of [exact, q.numbers[0].value, 0.02301]) {
    expect(at(t).checks[2].pass_fail).toBe('PASS');
    expect(credit(t)).toBe(true);
  }
  expect(credit(0.024)).toBe(false);
});
