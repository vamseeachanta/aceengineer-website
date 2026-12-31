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
    // A prompt that leaves out a required record gives the opposite verdict to its own example (review round 2, point 1).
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
    expect(project.ground_resistance_limit_basis).toBe('caller: project specification');
    expect(ok({ ...CASE, ground_ohm: 5 * (1 + 5e-10) }).result.ready).toBe(true);
    const { ground_ohm: __, ...unmeasured } = CASE;
    const r = ok(unmeasured).result;
    expect(r.ready).toBe(false);
    expect(r.readiness_gaps[0].gap).toMatch(/no measured ground resistance value given, so the 5 ohm screen cannot be evaluated/);
  });

  test('the gap text formats numbers as Python :g, rounding an exact tie half to even', () => {
    const gap = v => ok({ ...CASE, ground_ohm: v, ground_limit_ohm: 13.81225 }).result.readiness_gaps[0].gap;
    expect(gap(649620.5)).toBe('measured ground resistance 649620 ohm exceeds the screening limit of 13.8123 ohm (caller: project specification)');
    expect(gap(123457.5)).toMatch(/resistance 123458 ohm/);
    expect(gap(999999.5)).toMatch(/resistance 1e\+06 ohm/);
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
    expect(ok({ ...CASE, records_present: [] }).result.readiness_gaps[0].source).toMatch(/^NETA/);
  });
  test('a measured ground value is screened on every type, and the method and doc say so', () => {
    // A chiller requires no ground record, yet 7.5 ohm still fails the assumed 5 ohm screen, as in digitalmodel.
    // The published text once limited the screen to types requiring the record (review round 3, point 2).
    const chiller = ok({
      equipment_type: 'chiller', protection_set: true, as_builts: true,
      records_present: ['visual_and_mechanical_inspection', 'motor_insulation_resistance', 'rotation_check', 'safety_interlock_test'],
      ground_ohm: 7.5,
    });
    expect(chiller.result.ready).toBe(false);
    const gaps = chiller.result.readiness_gaps.map(g => g.gap);
    expect(gaps).toHaveLength(1);
    expect(gaps[0]).toMatch(/^measured ground resistance 7\.5 ohm exceeds the screening limit of 5 ohm /);
    const doc = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'docs/mcp/tools/energization_readiness_check.md'), 'utf8');
    for (const text of [chiller.method.description, doc.split('\n')[2]]) {
      expect(text).not.toMatch(/where a ground resistance record is required, the measured value/);
      expect(text).toMatch(/for every equipment type/);
    }
  });
});
