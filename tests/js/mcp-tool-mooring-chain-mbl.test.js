/**
 * mooring_chain_mbl: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are rows of the worldenergydata curated table (IACS UR W22 Rev.6 Table 5), rounded there to whole kN,
 * and the hand evaluation of the class formula, not the tool.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const call = args => server().call('mooring_chain_mbl', args);
const result = args => call(args).structuredContent.result;

describe('mooring_chain_mbl', () => {
  const tool = toolNamed('mooring_chain_mbl');

  test('direct calls and MCP both refuse malformed fields by name', () => {
    for (const [field, valid] of Object.entries(tool.example)) {
      for (const value of [[valid], true, false, null, NaN, Infinity, new Date(120), 'P1D', '120 mm', { re: 120, im: 0 }]) {
        const args = { ...tool.example, [field]: value };
        expect(() => tool.compute(args)).toThrow(field);
        expect(call(args).content[0].text).toContain(`Input refused. ${field}`);
      }
    }
  });

  test('inherited object names are unknown grades', () => {
    for (const grade of ['constructor', '__proto__', 'toString']) {
      const reply = call({ ...tool.example, grade });
      expect(reply.content[0].text).toContain(`Input refused. grade "${grade}" is not covered`);
    }
  });

  test.each([
    // grade, link type, MBL row, proof row (120 mm rows of mooring_components.csv)
    ['R3', 'stud-link', 11047, 7331],
    ['R4', 'stud-link', 13573, 10700],
    ['R4', 'studless', 13573, 9511],
    ['R4S', 'stud-link', 15059, 11889],
  ])('120 mm %s %s gives the table row', (grade, link, mbl, proof) => {
    const r = result({ grade, diameter_mm: 120, link_type: link });
    expect(Math.abs(r.mbl_kn - mbl)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(r.proof_load_kn - proof)).toBeLessThanOrEqual(0.5);
  });

  test('120 mm R4 MBL by hand: 0.0274 x 120^2 x (44 - 0.08 x 120) = 13,572.864 kN', () => {
    const r = result({ grade: 'R4', diameter_mm: 120, link_type: 'studless' });
    expect(r.mbl_kn).toBeCloseTo(13572.864, 6);
    expect(r.mbl_formula).toBe('0.0274*d^2*(44-0.08*d)');
    expect(r.proof_formula).toBe('0.0192*d^2*(44-0.08*d)');
  });

  test.each([
    ['R6 grade', { grade: 'R6', diameter_mm: 120, link_type: 'studless' }, /R6 is not in the curated table/],
    ['unknown grade', { grade: 'Q3', diameter_mm: 120, link_type: 'studless' }, /grade "Q3" is not covered/],
    ['diameter below the table', { grade: 'R3', diameter_mm: 49, link_type: 'studless' }, /diameter_mm must be from 50 to 222/],
    ['diameter above the table', { grade: 'R3', diameter_mm: 223, link_type: 'studless' }, /diameter_mm must be from 50 to 222/],
    ['unknown link type', { grade: 'R3', diameter_mm: 120, link_type: 'open' }, /link_type "open" is not covered/],
    ['missing link type', { grade: 'R3', diameter_mm: 120 }, /link_type/],
  ])('refuses %s', (_, args, message) => {
    const r = call(args);
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(message);
  });
});
