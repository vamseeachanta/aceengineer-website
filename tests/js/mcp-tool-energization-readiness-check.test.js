/**
 * energization_readiness_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the gates stated in the docstring of digitalmodel
 * power.datacenter.commissioning.energization_readiness_check and its tests (tests/power/datacenter/
 * test_commissioning_8066.py): the acceptance records each equipment type requires, the 5 ohm screening default
 * (assumed pending project confirmation) unless the caller gives a project limit, a reading equal to the limit within a relative
 * 1e-9 passing, and the safe-work gate (an assumed project rule informed by NFPA 70E) on electrical types only, default not confirmed. No expected value is
 * read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const SWITCHGEAR = ['visual_and_mechanical_inspection', 'insulation_resistance', 'contact_resistance', 'protective_device_test', 'ground_resistance'];
const CASE = {
  equipment_type: 'switchgear', records_present: SWITCHGEAR, ground_ohm: 2.4,
  protection_set: true, as_builts: true, safe_work_confirmed: true,
};

describe('energization_readiness_check', () => {
  const tool = TOOLS.find(t => t.name === 'energization_readiness_check');
  const { call } = server();
  const ok = args => call('energization_readiness_check', args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the complete switchgear', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(CASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.datacenter.commissioning.energization_readiness_check']);
  });

  test('the published prompts and the doc name every switchgear record the example sends', () => {
    // A prompt that leaves out a required record gives the opposite verdict to its own example.
    const fs = require('fs');
    const path = require('path');
    const root = path.join(__dirname, '..', '..');
    const doc = fs.readFileSync(path.join(root, 'docs/mcp/tools/energization_readiness_check.md'), 'utf8');
    const question = JSON.parse(fs.readFileSync(
      path.join(root, 'tests/mcp-acceptance/questions/energization_readiness_check.json'), 'utf8'))[0].question;
    const docPrompt = doc.split('\n').find(l => l.startsWith('> '));
    const named = { visual_and_mechanical_inspection: /visual and mechanical/, insulation_resistance: /insulation resistance/,
      contact_resistance: /contact resistance/, protective_device_test: /protective device/, ground_resistance: /ground resistance/ };
    expect(Object.keys(named)).toEqual(SWITCHGEAR);
    for (const text of [tool.catalog.page.example, docPrompt, question]) {
      for (const re of Object.values(named)) expect(text).toMatch(re);
    }
    expect(doc).toMatch(/All five switchgear records are present/);
    expect(doc).not.toMatch(/All four switchgear records/);
    expect(doc).not.toMatch(/switchgear, which now includes contact resistance, transformers/);
  });

  test('every record, 2.4 ohm, settings, as-builts and the safe work condition: ready, never a sign-off', () => {
    const r = ok(CASE).result;
    expect(r.ready).toBe(true);
    expect(r.readiness_gaps).toEqual([]);
    expect(r.sign_off).toBe(false);
    expect(r.required_records).toEqual(SWITCHGEAR);
    expect(r.ground_resistance_threshold_ohm).toBe(5);
    expect(r.ground_resistance_limit_basis).toBe('screening default: assumed pending project confirmation');
  });

  test('the NFPA 70E gate defaults to not confirmed for electrical equipment only', () => {
    const { safe_work_confirmed: _, ...unconfirmed } = CASE;
    const r = ok(unconfirmed).result;
    expect(r.ready).toBe(false);
    expect(r.readiness_gaps).toHaveLength(1);
    expect(r.readiness_gaps[0].gap).toMatch(/^safe_work_condition: not confirmed/);
    expect(r.readiness_gaps[0].source).toMatch(/NFPA 70E/);
    const chiller = ok({
      equipment_type: 'chiller', protection_set: true, as_builts: true,
      records_present: ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check', 'safety_interlock_test'],
    }).result;
    expect(chiller.safe_work_gate_applies).toBe(false);
    expect(chiller.ready).toBe(true);
  });

  test('ground resistance: 5 ohm default, the caller limit, equal passes, no value is not evaluated', () => {
    expect(ok({ ...CASE, ground_ohm: 7.5 }).result.readiness_gaps.map(g => g.gap))
      .toEqual(['measured ground resistance 7.5 ohm exceeds the screening limit of 5 ohm (screening default: assumed pending project confirmation)']);
    const project = ok({ ...CASE, ground_ohm: 7.5, ground_limit_ohm: 10 }).result;
    expect(project.ready).toBe(true);
    expect(project.ground_resistance_limit_basis).toBe('caller-supplied limit');
    expect(ok({ ...CASE, ground_ohm: 5 * (1 + 5e-10) }).result.ready).toBe(true);
    const { ground_ohm: __, ...unmeasured } = CASE;
    const r = ok(unmeasured).result;
    expect(r.ready).toBe(false);
    expect(r.readiness_gaps[0].gap).toMatch(/no measured ground resistance value given, so the 5 ohm screen cannot be evaluated/);
  });

  test.each(['ground_ohm', 'ground_limit_ohm'])('direct calls require a finite number for %s when supplied', field => {
    for (const value of [NaN, Infinity, -Infinity]) {
      const args = { ...CASE, ground_ohm: 7.5, [field]: value };
      expect(() => tool.compute(args)).toThrow(`${field}: must be a finite number`);
    }
    for (const value of [true, false, '2.4', '5 ohm', '1e', 'P1D', new Date(0), { masked: true }, { re: 1, im: 2 }, -1, 1000001]) {
      expect(() => tool.compute({ ...CASE, [field]: value })).toThrow(field);
    }
  });

  test('only direct calls treat null ground inputs as omitted', () => {
    const high = { ...CASE, ground_ohm: 7.5 };
    const defaulted = tool.compute({ ...high, ground_limit_ohm: null });
    expect(defaulted).toEqual(tool.compute(high));
    expect(defaulted.result.ready).toBe(false);
    expect(defaulted.result.readiness_gaps[0].gap).toContain('7.5 ohm exceeds the screening limit of 5 ohm');
    const { ground_ohm, ...unmeasured } = CASE;
    const missing = tool.compute({ ...CASE, ground_ohm: null });
    expect(missing).toEqual(tool.compute(unmeasured));
    expect(missing.result.ready).toBe(false);
    for (const field of ['ground_ohm', 'ground_limit_ohm']) {
      expect(call(tool.name, { ...CASE, [field]: null }).isError).toBe(true);
    }
  });

  test('direct calls validate equipment, records and gates before deciding readiness', () => {
    const { records_present, ...noRecords } = CASE;
    expect(() => tool.compute(noRecords)).toThrow('records_present: field required');
    expect(() => tool.compute({ ...CASE, records_present: [...SWITCHGEAR, null] })).toThrow('records_present');
    expect(() => tool.compute({ ...CASE, records_present: SWITCHGEAR.concat(Array(1)) })).toThrow('records_present');
    expect(() => tool.compute({ ...CASE, equipment_type: ['switchgear'] })).toThrow('equipment_type');
    for (const field of ['protection_set', 'as_builts', 'safe_work_confirmed']) {
      for (const value of [null, 'false', 1, NaN]) {
        expect(() => tool.compute({ ...CASE, [field]: value })).toThrow(field);
      }
    }
  });

  test('the gap and warning texts print each value as Python repr without a trailing .0 (digitalmodel _ohm_text)', () => {
    const gap = (v, limit = 13.81225) => ok({ ...CASE, ground_ohm: v, ground_limit_ohm: limit }).result.readiness_gaps[0].gap;
    expect(gap(649620.5)).toBe('measured ground resistance 649620.5 ohm exceeds the screening limit of 13.81225 ohm (caller-supplied limit)');
    expect(gap(123457.5)).toMatch(/resistance 123457\.5 ohm/);
    expect(gap(999999.5)).toMatch(/resistance 999999\.5 ohm/);
    expect(gap(1e6)).toMatch(/resistance 1000000 ohm/);
    // The two repro cases of the fourth review: each value differs from the limit it is printed against.
    expect(gap(1, 0.9999999)).toBe('measured ground resistance 1 ohm exceeds the screening limit of 0.9999999 ohm (caller-supplied limit)');
    expect(ok({ ...CASE, ground_ohm: 5.000000005 }).result.readiness_gaps[0].gap).toBe(
      'measured ground resistance 5.000000005 ohm exceeds the screening limit of 5 ohm (screening default: assumed pending project confirmation)');
    // Small limits: fixed form down to 1e-4, then the Python exponent form with two exponent digits.
    expect(gap(1, 0.0001)).toMatch(/limit of 0\.0001 ohm/);
    expect(gap(1, 1e-5)).toMatch(/limit of 1e-05 ohm/);
    expect(gap(1, 1.5e-7)).toMatch(/limit of 1\.5e-07 ohm/);
    expect(gap(1, 5e-324)).toMatch(/limit of 5e-324 ohm/);
    const pump = v => ok({ equipment_type: 'pump', records_present: [], protection_set: true, as_builts: true, ground_ohm: v })
      .result.screening_warnings[0];
    expect(pump(1.5e-5)).toBe('measured ground resistance 1.5e-05 ohm recorded but not screened: the pump record set has no ground_resistance record');
    expect(pump(0)).toMatch(/resistance 0 ohm recorded/);
  });

  test('each missing record is a named gap with its source; mechanical records cite ASHRAE Guideline 1.1', () => {
    const r = ok({ equipment_type: 'pump', records_present: [], protection_set: false, as_builts: false }).result;
    expect(r.missing_records).toEqual(['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check']);
    expect(r.readiness_gaps.map(g => g.gap)).toEqual([
      'visual_and_mechanical_inspection: acceptance record not present',
      'motor_insulation_resistance: acceptance record not present',
      'rotation_check: acceptance record not present',
      'safety and interlock set points not applied',
      'as-built drawings and the one-line diagram not issued for this scope',
    ]);
    expect(r.readiness_gaps[0].source).toMatch(/^ASHRAE Guideline 1\.1/);
    expect(ok({ ...CASE, records_present: [] }).result.readiness_gaps[0].source).toMatch(/^ANSI\/NETA ATS/);
  });
  test('a mechanical type records a measured ground value without screening it, as digitalmodel main does', () => {
    // A chiller has no ground_resistance record, so even a reading above the default only gives a warning.
    const records = ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check', 'safety_interlock_test'];
    const chiller = ok({ equipment_type: 'chiller', protection_set: true, as_builts: true, records_present: records, ground_ohm: 7.5 });
    const note = 'measured ground resistance 7.5 ohm recorded but not screened: the chiller record set has no ground_resistance record';
    expect(chiller.result.ready).toBe(true);
    expect(chiller.result.readiness_gaps).toEqual([]);
    expect(chiller.result.screening_warnings).toEqual([note]);
    expect(chiller.warnings).toContain(note);
    expect(ok(CASE).result.screening_warnings).toEqual([]);
    // Unusual readings keep the engine's _ohm_text: -0.0 prints as -0 in Python, the smallest subnormal as 5e-324.
    const unscreened = v => ok({ equipment_type: 'chiller', protection_set: true, as_builts: true, records_present: records, ground_ohm: v }).result;
    // JSON.stringify writes -0 as 0, so the raw request text carries -0.0 as a Python client writes it.
    const { ground_ohm: _g, ...rawArgs } = { equipment_type: 'chiller', protection_set: true, as_builts: true, records_present: records };
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'energization_readiness_check', arguments: rawArgs } })
      .replace('"as_builts":true', '"as_builts":true,"ground_ohm":-0.0');
    const raw = JSON.parse(server().handle({ method: 'POST', headers: { 'content-type': 'application/json' }, body }).body).result;
    expect(raw.structuredContent.result.screening_warnings[0]).toMatch(/^measured ground resistance -0 ohm recorded/);
    expect(unscreened(5e-324).screening_warnings[0]).toMatch(/^measured ground resistance 5e-324 ohm recorded/);
    expect(unscreened(1e6).ready).toBe(true);
    expect(ok({ ...CASE, ground_ohm: 7.5 }).result.screening_warnings).toEqual([]);
    const doc = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'docs/mcp/tools/energization_readiness_check.md'), 'utf8');
    for (const text of [chiller.method.description, doc.split('\n')[2], tool.catalog.page.summary]) {
      expect(text).not.toMatch(/for every equipment type/);
      expect(text).toMatch(/recorded but not screened|recorded and not screened/);
    }
  });

  test('standard contents are marked assumed wherever they are stated', () => {
    const mech = ok({ equipment_type: 'pump', records_present: [], protection_set: true, as_builts: true });
    const refs = [...ok(CASE).method.references, ...mech.method.references].filter(r => /NETA|ASHRAE/.test(r));
    expect(refs).toHaveLength(4);
    for (const ref of refs) expect(ref).toMatch(/assumed/);
    const doc = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'docs/mcp/tools/energization_readiness_check.md'), 'utf8');
    for (const text of [mech.method.description, doc.split('\n')[2], tool.catalog.page.basis]) {
      expect(text).toMatch(/NETA ATS[^;.]*assumed/);
      expect(text).toMatch(/Guideline 1\.1[^;.]*assumed/);
    }
  });

  test('the settings gate is credited to the record source, and Guideline 0 to as-builts only', () => {
    const electrical = ok({ ...CASE, protection_set: false, as_builts: false }).result.readiness_gaps;
    expect(electrical.map(g => g.source.split(',')[0])).toEqual(['ANSI/NETA ATS', 'ASHRAE Guideline 0']);
    const pump = ok({ equipment_type: 'pump', records_present: ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check'], protection_set: false, as_builts: true }).result;
    expect(pump.readiness_gaps[0].source).toMatch(/^ASHRAE Guideline 1\.1/);
    const doc = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'docs/mcp/tools/energization_readiness_check.md'), 'utf8');
    for (const text of [ok(CASE).method.description, doc.split('\n')[2]]) {
      expect(text).not.toMatch(/settings (must be )?applied and as-builts issued \(ASHRAE Guideline 0\)/);
      expect(text).toMatch(/as-builts (must be )?issued \(ASHRAE Guideline 0/);
      expect(text).toMatch(/settings[^;]*NETA ATS[^;]*Guideline 1\.1[^;]*assumed/);
    }
  });
});
