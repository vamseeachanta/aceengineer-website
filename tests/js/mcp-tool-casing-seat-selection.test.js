/**
 * casing_seat_selection: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the bottom-up selection of digitalmodel well.drilling.casing_seats worked by hand, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');

const G = 0.052;
const WELL = {
  depths_ft: [0, 5000, 10000, 15000], pore_ppg: [8.6, 9, 12, 14], fracture_ppg: [10, 13, 15.5, 17],
  td_ft: 15000, trip_margin_ppg: 0.5, kick_margin_ppg: 0.5,
};
const call = args => server().call('casing_seat_selection', args);

describe('casing_seat_selection', () => {
  test('tool example by hand: seats at 9,000 ft and 4,000 ft, then the profile top', () => {
    const r = call(WELL).structuredContent.result;
    expect(r.section_count).toBe(3);
    expect(r.seat_depths_ft).toHaveLength(2);
    const [s1, s2, s3] = r.casing_sections;
    // From TD: MW 14 + 0.5, required 15.0; FG 13 -> 15.5 over 5,000-10,000 ft crosses 15 at 5000 + 2 x 5000 / 2.5.
    expect(s1.mud_weight_ppg).toBeCloseTo(14.5, 12);
    expect(s1.required_fracture_ppg).toBeCloseTo(15, 12);
    expect(s1.shoe_ft).toBeCloseTo(9000, 9);
    expect(s1.fracture_at_shoe_ppg).toBeCloseTo(15, 12);
    expect(s1.shoe_margin_psi).toBeCloseTo(G * 9000 * 0.5, 9); // 234 psi
    expect(s1.zero_volume_kick_intensity_ppg).toBeCloseTo(9000 * 0.5 / 15000, 12); // 0.3 ppg
    // From 9,000 ft: pore 9 + 0.8 x 3 = 11.4, MW 11.9, required 12.4; FG 10 -> 13 over 0-5,000 ft crosses at 2.4 x 5000 / 3.
    expect(s2.bottom_ft).toBeCloseTo(9000, 9);
    expect(s2.mud_weight_ppg).toBeCloseTo(11.9, 12);
    expect(s2.shoe_ft).toBeCloseTo(4000, 9);
    expect(s2.shoe_margin_psi).toBeCloseTo(G * 4000 * 0.5, 9); // 104 psi
    expect(s2.zero_volume_kick_intensity_ppg).toBeCloseTo(4000 * 0.5 / 9000, 12);
    // From 4,000 ft: pore 8.92, required 9.92 ppg; FG at the top is 10, so the profile top holds it.
    expect(s3.criterion).toBe('profile_top');
    expect(s3.shoe_ft).toBe(0);
    expect(s3.required_fracture_ppg).toBeCloseTo(9.92, 12);
    expect(s3.shoe_margin_psi).toBeNull();
    expect(r.seat_depths_ft[0]).toBe(s1.shoe_ft);
  });

  test('a fracture trough below a crossing sets the shoe below the trough', () => {
    // FG dips to 14.8 at 12,000 ft, under the 15 ppg requirement: the shoe is at the crossing below it,
    // 12000 + 0.2 x 1000 / 0.7 ft (14.8 -> 15.5 over 12,000-13,000 ft).
    const r = call({ ...WELL, depths_ft: [0, 5000, 10000, 12000, 13000, 15000], pore_ppg: [8.6, 9, 12, 12.5, 13, 14],
      fracture_ppg: [10, 13, 15.5, 14.8, 15.5, 17] }).structuredContent.result;
    expect(r.casing_sections[0].shoe_ft).toBeCloseTo(12000 + 0.2 * 1000 / 0.7, 9);
  });

  test('no seat when the whole profile holds the requirement, with a warning', () => {
    const out = call({ ...WELL, fracture_ppg: [16, 16, 16.5, 17] }).structuredContent;
    expect(out.result.seat_depths_ft).toEqual([]);
    expect(out.result.casing_sections).toHaveLength(1);
    expect(out.warnings.join(' ')).toMatch(/No seat is needed/);
  });

  test('refuses a bottom window that cannot hold the mud weight, a pore peak and bad knots, by name', () => {
    expect(call({ ...WELL, kick_margin_ppg: 3.5 }).content[0].text).toMatch(/no seat can hold this section/);
    // Pore peak of 15 ppg at 10,000 ft above a TD pore of 14 ppg: MW 14.5 loses the trip margin there.
    expect(call({ ...WELL, pore_ppg: [8.6, 9, 15, 14], fracture_ppg: [10, 13, 16, 17] }).content[0].text)
      .toMatch(/pore peak/);
    expect(call({ ...WELL, depths_ft: [0, 5000, 5000, 15000] }).content[0].text).toMatch(/strictly increasing/);
    expect(call({ ...WELL, pore_ppg: [8.6, 9, 12] }).content[0].text).toMatch(/same number of knots/);
    expect(call({ ...WELL, fracture_ppg: [10, 8, 15.5, 17] }).content[0].text).toMatch(/must not be below pore_ppg \(knot 2\)/);
    expect(call({ ...WELL, td_ft: 16000 }).isError).toBe(true);
  });
});
