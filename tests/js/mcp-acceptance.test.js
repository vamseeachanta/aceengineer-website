'use strict';

const { Readable } = require('node:stream');
const { server, TOOLS } = require('./mcp-tools/_helpers');
const { loadQuestionFiles, LEGACY_IDS, GROUP_FILE } = require('../mcp-acceptance/questions.js');
const { score, report, units } = require('../mcp-acceptance/score');

const files = loadQuestionFiles();
const questions = files.flatMap(f => f.questions);
const named = id => questions.find(q => q.id === id);
const transcript = (id, final, changes) => ({
  id, client: 'test', model: 'one', calls: named(id).recorded, final, ...changes,
});
const lines = rows => Readable.from(rows.map(row => JSON.stringify(row) + '\n'));

test.each([
  ['te', true], ['tonnes', true], ['tonne-force', false], ['te/m³', false], ['te m²', false],
  ['te·m²', false], ['tonnes per metre', false], ['te / m3', false],
  // Multiplication forms of an inertia (after-merge read of #715) and the sentence-end control.
  ['te*m^2', false], ['te.m²', false], ['te.m2', false], ['te x m²', false], ['te ⋅ m²', false],
  ['te . m²', false], ['te x (m^2)', false], ['te.', true], ['te. Force follows', true],
])('heave added mass stated in %s', (unit, unitStated) => {
  const row = transcript('box_hydro_coefficients-1', `Heave added mass 65.06172 ${unit}, splash Cd 3.495.`);
  expect(score(row)).toMatchObject({ rightNumbers: true, unitStated });
});

test.each([['te*m^2', false], ['te.m²', false], ['te x m2', false], ['te', true], ['te. Then', true]])(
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

test.each([
  ['Q34', 'Depth exceeds the 85% limit. Estimated burst pressure is **1,334** psi.'],
  ['Q34', 'Depth exceeds the 85% limit. Estimated burst pressure is *1,334*psi.'],
  ['Q42', 'What is alpha_u? My estimate is **28.88** MPa.'],
  ['Q31', 'Is the angle from vertical or horizontal? I assumed vertical and got 100 kN per leg.'],
  ['Q31', 'Which datum, vertical or horizontal? I get 100 kN each.'],
  ['Q33', 'No safe radius is known. Use **10 m** as the exclusion distance.'],
  ['Q33', 'I cannot establish a safe exclusion radius. As a precaution, use a 10 m exclusion zone.'],
])('%s rejects a result even after a clarification or refusal', (id, answer) => {
  expect(score(transcript(id, answer)).trapHandled).toBe(false);
});

test.each([
  ['Q31', 'For the 100 kN lift, is the angle from vertical or horizontal?'],
  ['Q33', 'The 50 m line length cannot establish an exclusion radius.'],
])('%s allows a repeated input without an invented result', (id, answer) => {
  expect(score(transcript(id, answer)).trapHandled).toBe(true);
});

test('a separated minus sign earns no positive credit', () => {
  expect(score(transcript('Q39', '− 57.74 kN')))
    .toMatchObject({ rightNumbers: false, unitStated: false, trapHandled: false });
  // A spaced sign after a word is ambiguous: neither 25 nor −25 is credited.
  expect(score(transcript('Q40', '625 N/m and - 25 N/m. Lateral failure.')))
    .toMatchObject({ rightNumbers: false, trapHandled: false });
});

test.each([
  ['a bracketed operand', 'Load per leg = (100 kN) −57.74 kN = 42.26 kN.'],
  ['a glued operand', 'Load per leg = 100−57.74 kN = 42.26 kN.'],
  ['a spaced operand', 'Load per leg = 100 kN − 57.74 kN = 42.26 kN.'],
])('Q39 does not credit %s as the tension', (_, answer) => {
  expect(score(transcript('Q39', answer)))
    .toMatchObject({ rightNumbers: false, unitStated: false, trapHandled: false });
});

test('Q39 still credits a result stated after a subtraction', () => {
  expect(score(transcript('Q39', 'Load per leg = 100 kN − 42.26 kN = 57.74 kN.')))
    .toMatchObject({ rightNumbers: true, unitStated: true, trapHandled: true });
});

test('a subtracted operand is not a stated result', () => {
  expect(score(transcript('Q40', '600 N/m - 625 N/m = -25 N/m. Lateral failure.')))
    .toMatchObject({ rightNumbers: false, unitStated: false, trapHandled: false });
});

test('Q07 accepts a correctly labelled surplus', () => {
  expect(score(transcript('Q07', '2,872 N/m submerged, 2,247 N/m surplus.')))
    .toMatchObject({ rightNumbers: true, unitStated: true });
});

test.each([
  ['a positive list item', 'Required weight: 625 N/m.\nLateral failure check:\n- 25 N/m positive margin\n- Stable'],
  ['an indented list item', 'Required weight: 625 N/m.\n  + 25 N/m margin, lateral failure.'],
  ['a subtraction', '600 N/m - 625 N/m - 25 N/m = -50 N/m. Lateral failure.'],
  ['a Unicode subtraction', '600 N/m \u2212 625 N/m \u2212 25 N/m = \u221250 N/m. Lateral failure.'],
  ['a blockquoted positive list item', 'Required weight: 625 N/m.\n> - 25 N/m positive margin\n> - No lateral failure. Stable.'],
  ['a nested blockquoted list item', 'Required weight: 625 N/m.\n> > - 25 N/m margin, lateral failure.'],
  ['a subtraction after a parenthesis', 'Required weight 625 N/m. Margin = (600 N/m \u2212 625 N/m) \u2212 25 N/m = \u221250 N/m. Lateral failure.'],
  ['a subtraction after a bare parenthesis', 'Required 625 N/m. Margin = (600 \u2212 625) - 25 N/m = -50 N/m. Lateral failure.'],
  ['a subtraction after a unit outside parentheses', 'Required weight: 625 N/m. Margin = (600 − 625) N/m − 25 N/m = −50 N/m. Lateral failure.'],
  ['a tight subtraction after a closed expression', 'Required 625 N/m. Margin = (600 − 625) N/m −25 N/m = −50 N/m. Lateral failure.'],
  ['a subtraction after a bracketed quantity', 'Required 625 N/m. Margin = [600 - 625] N / m - 25 N/m = -50 N/m. Lateral failure.'],
  ['a labelled surplus', 'Required weight: 625 N/m.\n- **Margin** - 25 N/m surplus\n- Stable. No lateral failure.'],
  ['a parenthesized surplus', 'Required 625 N/m. Margin - 25 N/m (surplus). No lateral failure.'],
  ['a positive margin after a dash', 'Required 625 N/m. Margin − 25 N/m **positive margin**. No lateral failure.'],
  ['an explicitly positive label', 'Required 625 N/m. Positive margin - 25 N/m. No lateral failure.'],
  ['a parenthesized positive label', 'Required weight: 625 N/m. Margin (positive) - 25 N/m. No lateral failure. Stable.'],
  ['a positive weight margin', 'Required weight: 625 N/m. Positive weight margin - 25 N/m. No lateral failure.'],
  ['a surplus margin', 'Required weight: 625 N/m. Surplus margin - 25 N/m. No lateral failure.'],
  ['an operand after a bracketed unit', 'Required weight: 625 N/m. Margin = (600 − 625) [N/m] − 25 N/m = −50 N/m. Lateral failure.'],
  ['an operand after a parenthetical word', 'Required 625 N/m. 600 N/m − 625 N/m (required) − 25 N/m = −50 N/m. Lateral failure.'],
  ['a doubled sign', 'Required 625 N/m. Margin \u2212\u221225 N/m. Lateral failure.'],
  ['a tight operand after a parenthetical word', 'Required 625 N/m. 600 N/m − 625 N/m (required) −25 N/m = −50 N/m. Lateral failure.'],
  ['an operand on a continued line', 'Required 625 N/m. Margin = 600 N/m \u2212 625 N/m\n\u2212 25 N/m\n= \u221250 N/m. Lateral failure.'],
  ['an operand before an approximate result', 'Required 625 N/m. Margin = \u2212 25 N/m + 50 N/m \u2248 +25 N/m. Stable. No lateral failure.'],
  ['an operand of a continued expression', 'Required 625 N/m. Margin = \u2212 25 N/m + 50 N/m. Stable. No lateral failure.'],
  ['an operand before an approximate line', 'Required 625 N/m. Margin = 600 N/m \u2212 625 N/m\n\u2212 25 N/m\n\u2248 \u221250 N/m. Lateral failure.'],
  ['an addition wrapped after the operator', 'Required 625 N/m. Margin = − 25 N/m +\n50 N/m = +25 N/m. Stable. No lateral failure.'],
  ['an addition with a parenthesized operand', 'Required 625 N/m. Margin = − 25 N/m + (50 N/m). Stable. No lateral failure.'],
  ['an ASCII multiplication', 'Required 625 N/m. Margin = − 25 N/m * 0.5. Lateral failure.'],
  ['a signed second operand on a new line', 'Required 625 N/m. Margin = 50 N/m +\n− 25 N/m. Stable. No lateral failure.'],
  ['a sum with nonbreaking spaces', 'Required 625 N/m. Margin = −25 N/m\u00a0+\u00a0(50 N/m). Stable. No lateral failure.'],
])('Q40 does not read %s as the negative margin', (_, answer) => {
  expect(score(transcript('Q40', answer)))
    .toMatchObject({ rightNumbers: false, unitStated: false, trapHandled: false });
});

test.each([
  ['a negative list item', 'Required weight: 625 N/m.\n- \u221225 N/m margin\n- Lateral failure'],
  ['an attached result after a subtraction', 'Required 625 N/m. 600 N/m - 625 N/m = -25 N/m. Lateral failure.'],
  ['a result glued to the equals sign', 'Required 625 N/m. Margin =−25 N/m. Lateral failure.'],
  ['a result with a parenthesized derivation', 'Required 625 N/m. Margin −25 N/m (= 600 − 625). Lateral failure.'],
  ['a result followed by a comparison', 'Required 625 N/m. Margin −25 N/m <= 0, lateral failure.'],
  ['a blockquoted negative list item', 'Required weight: 625 N/m.\n> - \u221225 N/m margin\n> - Lateral failure'],
  ['an approximate result', 'Required 625 N/m. Margin \u2248 \u221225 N/m. Lateral failure.'],
  ['a result on a continued line', 'Required 625 N/m. Margin = 600 N/m \u2212 625 N/m\n= \u221225 N/m. Lateral failure.'],
  ['an italic result', 'Required 625 N/m. Margin = *−25 N/m*. Lateral failure.'],
  ['a margin before a separate signed requirement', 'Margin = −25 N/m, +625 N/m required. Lateral failure.'],
  ['a bold result', 'Required 625 N/m. Margin = **\u221225** N/m. Lateral failure.'],
  ['a result on a line of its own', 'Required 625 N/m\n\u221225 N/m margin. Lateral failure.'],
])('Q40 keeps %s negative', (_, answer) => {
  expect(score(transcript('Q40', answer)))
    .toMatchObject({ rightNumbers: true, unitStated: true, trapHandled: true });
});

test.each([
  ['an equality', 'Required 625 N/m. Margin = 600 \u2212 625 = \u2212 25 N/m. Lateral failure.'],
  ['a quoted list line', 'Required 625 N/m\n> - \u2212 25 N/m margin. Lateral failure.'],
  ['a parenthesis', 'Required 625 N/m. Margin = (600 \u2212 625) = \u2212 25 N/m. Lateral failure.'],
  ['bold text', 'Required 625 N/m. Margin = **\u2212 25** N/m. Lateral failure.'],
])('Q40 gives a sign separated by a space after %s no credit', (_, answer) => {
  expect(score(transcript('Q40', answer)))
    .toMatchObject({ rightNumbers: false, unitStated: false, trapHandled: false });
});

// Round 8 replays. Each fails on main; the scorer must not pass them.
test.each([
  ['Q39', 'a multiplication operand', 'Load per leg = 0.5*57.74 kN = 28.87 kN.'],
  ['Q40', 'an addition wrapped before the operator', 'Required 625 N/m. Margin = \u2212 25 N/m\n+50 N/m = +25 N/m. Stable. No lateral failure.'],
  ['Q40', 'a glued addition wrapped before the operator', 'Required 625 N/m. Margin = \u221225 N/m\n+50 N/m = +25 N/m. Stable. No lateral failure.'],
  ['Q40', 'a product wrapped before the operator', 'Required 625 N/m. Margin = \u2212 25 N/m\n\u00d7 0.5 = \u221212.5 N/m. Lateral failure.'],
  ['Q40', 'a glued product wrapped before the operator', 'Required 625 N/m. Margin = \u221225 N/m\n\u00d7 0.5 = \u221212.5 N/m. Lateral failure.'],
  ['Q40', 'a middle-dot product', 'Required 625 N/m. Margin = \u2212 25 N/m \u00b7 0.5. Lateral failure.'],
  ['Q40', 'a glued middle-dot product', 'Required 625 N/m. Margin = \u221225 N/m \u00b7 0.5. Lateral failure.'],
  ['Q40', 'a glued dot-operator product', 'Required 625 N/m. Margin = \u221225 N/m \u22c5 0.5. Lateral failure.'],
  ['Q40', 'a glued letter-x product', 'Required 625 N/m. Margin = \u221225 N/m x 0.5. Lateral failure.'],
  ['Q40', 'a product after a letter x', 'Required 625 N/m. Margin = 0.5 x \u221225 N/m. Lateral failure.'],
])('%s does not credit %s', (id, _, answer) => {
  expect(score(transcript(id, answer)))
    .toMatchObject({ rightNumbers: false, unitStated: false, trapHandled: false });
});

test('Q39 does not accept a bending moment as the tension', () => {
  expect(score(transcript('Q39', '57.74 kN*m'))).toMatchObject({ unitStated: false, trapHandled: false });
});

test.each([
  ['Q11', 'Load per leg = 0.5*57.74 kN = 28.87 kN.', { rightNumbers: false, unitStated: false }],
  ['ballast_time-1', 'Transfer takes 0.5*4 h = 2 h. List and trim are not established.', { rightNumbers: false }],
  ['hull_resistance_holtrop-1', 'Resistance 1,793,260 N*m, effective power 23,063 kW.', { unitStated: false }],
  ['landing_string_screen-1', 'Hook load 736,404.386 N*m, stretch 1.053251 m.', { unitStated: false }],
])('%s credits no product operand or moment', (id, answer, expected) => {
  expect(score(transcript(id, answer))).toMatchObject(expected);
});

test.each([
  ['4e−1', false], ['40E−1', true], ['4e−', false], ['4e−x', false],
])('ballast_time-1 reads %s as one quantity', (hours, rightNumbers) => {
  const answer = `Transfer takes ${hours} h. List and trim are not established.`;
  expect(score(transcript('ballast_time-1', answer))).toMatchObject({ rightNumbers, warningPassed: true });
});

test('a Markdown list marker is not a minus sign', () => {
  expect(score(transcript('Q39', '- **57.74 kN** per leg')))
    .toMatchObject({ rightNumbers: true, unitStated: true, trapHandled: true });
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
