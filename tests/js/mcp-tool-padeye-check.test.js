/**
 * padeye_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the hand check of aceengineer-website #837, not the tool.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');
const { calculate } = require('../../mcp-server/server');
const { renderReport } = require('../../scripts/mcp-report');

const PLATES = [
  { radius_mm: 180, thickness_mm: 40, count: 1 },
  { radius_mm: 150, thickness_mm: 20, count: 2 },
];
const BASE = { load_n: 500000, pin_mm: 90, hole_mm: 94, plates: PLATES };

describe('padeye_check', () => {
  const tool = toolNamed('padeye_check');

  test('returns the hand check of #837', () => {
    const r = server().call('padeye_check', BASE).structuredContent.result;
    // T = 40 + 2 x 20 = 80 mm; f_p = 500,000 / (90 x 80) = 69.444 MPa.
    expect(r.total_thickness_mm).toBeCloseTo(80, 9);
    expect(r.bearing_stress_mpa).toBeCloseTo(500000 / 7200, 9);
    // A_s = 2 x ((180 - 47) x 40 + 2 x (150 - 47) x 20) = 18,880 mm2; A_n = 266 x 40 + 2 x 206 x 20 = 18,880 mm2.
    expect(r.pullout_shear_area_mm2).toBeCloseTo(18880, 9);
    expect(r.net_tension_area_mm2).toBeCloseTo(18880, 9);
    // One cheek plate takes 500,000 x 20 / 80 = 125,000 N; the main plate 250,000 N.
    expect(r.plates.map(p => p.load_n)).toEqual([250000, 125000]);
  });

  test('names what it leaves out and gives no verdict', () => {
    const env = server().call('padeye_check', BASE).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/every allowable stress are not covered/);
    expect(tool.verdicts).toBeUndefined();
    expect(tool.portedFrom).toContain('digitalmodel.lifting_lug.padeye_checks.padeye_bearing_stress');
  });

  test('direct calls and the server reject nonnumeric values in every input', () => {
    // Call calculate before JSON serialization can turn NaN and Infinity into null.
    const invalid = [true, false, null, NaN, Infinity, -Infinity, '1e', 'about 90', 'P1D', new Date(0),
      '2026-12-30', { real: 1, imag: 2 }, { value: 1, mask: true }, [null]];
    for (const value of invalid) {
      for (const field of ['load_n', 'pin_mm', 'hole_mm', 'plates', 'radius_mm', 'thickness_mm', 'count']) {
        const args = field in BASE ? { ...BASE, [field]: value }
          : { ...BASE, plates: [PLATES[0], { ...PLATES[1], [field]: value }] };
        expect(calculate({ name: tool.name, arguments: args }, {}).state).toBe('invalid_input');
        expect(() => tool.compute(args)).toThrow(field);
      }
    }
  });

  test('plain number text: the server reads it as the number, a direct call refuses it', () => {
    // coerce.js (main #925) reads a text that is exactly a plain number as that number before validation.
    const asText = {
      ...BASE, load_n: '500000', pin_mm: '90', hole_mm: '94',
      plates: [{ radius_mm: '180', thickness_mm: '40' }, { radius_mm: '150', thickness_mm: '20', count: '2' }],
    };
    const { call } = server();
    const fromText = call(tool.name, asText).structuredContent.result;
    const fromNumbers = call(tool.name, BASE).structuredContent.result;
    expect(fromText).toEqual(fromNumbers);
    // T = 40 + 2 x 20 = 80 mm; f_p = 500,000 / (90 x 80) = 69.444 MPa.
    expect(fromText.bearing_stress_mpa).toBeCloseTo(500000 / 7200, 9);
    for (const field of ['load_n', 'pin_mm', 'hole_mm', 'radius_mm', 'thickness_mm', 'count']) {
      const args = field in BASE ? { ...BASE, [field]: String(BASE[field]) }
        : { ...BASE, plates: [PLATES[0], { ...PLATES[1], [field]: String(PLATES[1][field] ?? 1) }] };
      expect(calculate({ name: tool.name, arguments: args }, {}).state).toBe('ok');
      expect(() => tool.compute(args)).toThrow(field);
    }
    // Text read as a number still meets the schema: count '5' is above 4 and '1.5' is not whole.
    for (const count of ['5', '1.5']) {
      const args = { ...BASE, plates: [PLATES[0], { ...PLATES[1], count }] };
      expect(calculate({ name: tool.name, arguments: args }, {}).state).toBe('invalid_input');
    }
  });

  test.each([
    ['missing thicknesses', 'thickness_mm', { ...BASE, plates: PLATES.map(({ radius_mm }) => ({ radius_mm })) }],
    ['missing radii', 'radius_mm', { ...BASE, plates: PLATES.map(({ thickness_mm }) => ({ thickness_mm })) }],
    ['a tight hole', 'hole_mm', { ...BASE, hole_mm: BASE.pin_mm - 1 }],
    ['zero ligament', 'radius_mm', { ...BASE, plates: [PLATES[0], { ...PLATES[1], radius_mm: BASE.hole_mm / 2 }] }],
  ])('direct calls and the server reject %s and name %s', (_, field, args) => {
    const reply = server().call(tool.name, args);
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toContain(field);
    expect(() => tool.compute(args)).toThrow(field);
  });

  test('the reply and both reports distinguish geometric areas from the D3.2 width limits', () => {
    const { call } = server();
    const env = call('padeye_check', BASE).structuredContent;
    const note = env.validity_range.find(line => line.includes('AISC'));
    expect(note).toContain('AISC ASD (1989) D3.2');
    expect(note).toMatch(/is assumed to limit .*\(clause text not confirmed\)/);
    expect(note).toMatch(/transverse width/);
    expect(note).toMatch(/does not apply these limits or any allowable stress/);

    const { markdown } = call('write_report', { results: [env] }).structuredContent.result;
    expect(markdown).toContain(note);
    const html = renderReport(JSON.stringify(env));
    expect(html.split('E. Validity range')[1].split('F. Warnings')[0]).toContain(note);
  });

  test('warns that a loose pin raises the contact peak', () => {
    const env = server().call('padeye_check', { ...BASE, hole_mm: 110 }).structuredContent;
    // max(90 + 3, 1.05 x 90) = 94.5 mm; the example's 94 mm hole gives no such warning.
    expect(env.warnings.join(' ')).toMatch(/close-fit rule of thumb max\(D \+ 3 mm, 1\.05 D\) = 94\.5 mm/);
    expect(server().call('padeye_check', BASE).structuredContent.warnings).toHaveLength(1);
  });
});
