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
    expect(s1.shoe_tvd_ft).toBeCloseTo(9000, 9);
    expect(s1.fracture_at_shoe_ppg).toBeCloseTo(15, 12);
    expect(s1.shoe_margin_psi).toBeCloseTo(G * 9000 * 0.5, 9); // 234 psi
    expect(s1.zero_volume_kick_intensity_ppg).toBeCloseTo(9000 * 0.5 / 15000, 12); // 0.3 ppg
    // From 9,000 ft: pore 9 + 0.8 x 3 = 11.4, MW 11.9, required 12.4; FG 10 -> 13 over 0-5,000 ft crosses at 2.4 x 5000 / 3.
    expect(s2.bottom_ft).toBeCloseTo(9000, 9);
    expect(s2.mud_weight_ppg).toBeCloseTo(11.9, 12);
    expect(s2.shoe_tvd_ft).toBeCloseTo(4000, 9);
    expect(s2.shoe_margin_psi).toBeCloseTo(G * 4000 * 0.5, 9); // 104 psi
    expect(s2.zero_volume_kick_intensity_ppg).toBeCloseTo(4000 * 0.5 / 9000, 12);
    // From 4,000 ft: pore 8.92, required 9.92 ppg; FG at the top is 10, so the profile top holds it.
    expect(s3.criterion).toBe('profile_top');
    expect(s3.shoe_tvd_ft).toBe(0);
    expect(s3.required_fracture_ppg).toBeCloseTo(9.92, 12);
    expect(s3.shoe_margin_psi).toBeNull();
    expect(r.seat_depths_ft[0]).toBe(s1.shoe_tvd_ft);
  });

  test('a fracture trough below a crossing sets the shoe below the trough', () => {
    // FG dips to 14.8 at 12,000 ft, under the 15 ppg requirement: the shoe is at the crossing below it,
    // 12000 + 0.2 x 1000 / 0.7 ft (14.8 -> 15.5 over 12,000-13,000 ft).
    const r = call({ ...WELL, depths_ft: [0, 5000, 10000, 12000, 13000, 15000], pore_ppg: [8.6, 9, 12, 12.5, 13, 14],
      fracture_ppg: [10, 13, 15.5, 14.8, 15.5, 17] }).structuredContent.result;
    expect(r.casing_sections[0].shoe_tvd_ft).toBeCloseTo(12000 + 0.2 * 1000 / 0.7, 9);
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

  // FG exactly equal to MW + kick margin holds it. In floats 9.3 + 0.5 + 0.3 gives 10.100000000000001, one ulp above
  // an input FG of 10.1; the review's cases A, B and C, worked with exact fractions.
  const EQUAL = { trip_margin_ppg: 0.5, kick_margin_ppg: 0.3 };

  test('FG equal to the requirement on a plateau sets no seat (case A)', () => {
    // TD 10,000 ft: MW 9.8, required 10.1; FG 10.1 at 5,000 and 8,000 ft holds it, and 12 at the top.
    const r = call({ ...EQUAL, depths_ft: [0, 5000, 8000, 10000], pore_ppg: [8.6, 8.8, 9, 9.3],
      fracture_ppg: [12, 10.1, 10.1, 12], td_ft: 10000 }).structuredContent.result;
    expect(r.seat_depths_ft).toEqual([]);
    expect(r.casing_sections).toHaveLength(1);
    expect(r.casing_sections[0].criterion).toBe('profile_top');
  });

  test('FG equal to the requirement at TD is accepted (case B): seats 8,500 and 1,333.33 ft', () => {
    // TD 15,000 ft: MW 11.8 + 0.5 = 12.3, required 12.6 = FG at TD. FG 11.9 -> 12.9 over 5,000-10,000 ft crosses 12.6
    // at 5000 + 0.7 x 5000 / 1 = 8,500 ft. From 8,500 ft: pore 9.6 + 0.7 x 1.2 = 10.44, MW 10.94, required 11.24;
    // FG 11 -> 11.9 over 0-5,000 ft crosses at 0.24 x 5000 / 0.9 = 1,333.33 ft. From there pore 8.6 + 1333.33 / 5000
    // = 8.8667, required 9.6667, below the top FG of 11.
    const r = call({ ...EQUAL, depths_ft: [0, 5000, 10000, 15000], pore_ppg: [8.6, 9.6, 10.8, 11.8],
      fracture_ppg: [11, 11.9, 12.9, 12.6], td_ft: 15000 }).structuredContent.result;
    expect(r.section_count).toBe(3);
    expect(r.seat_depths_ft[0]).toBeCloseTo(8500, 9);
    expect(r.seat_depths_ft[1]).toBeCloseTo(4000 / 3, 9);
    expect(r.casing_sections[0].shoe_margin_psi).toBeCloseTo(G * 8500 * 0.3, 9); // 132.6 psi
    expect(r.casing_sections[1].shoe_margin_psi).toBeCloseTo(G * 4000 / 3 * 0.3, 9); // 20.8 psi
  });

  test('FG equal to the requirement at the profile top sets no seat (case C)', () => {
    // TD 10,000 ft: MW 9.8, required 10.1 = FG at the top.
    const r = call({ ...EQUAL, depths_ft: [0, 10000], pore_ppg: [8.6, 9.3], fracture_ppg: [10.1, 15], td_ft: 10000 })
      .structuredContent.result;
    expect(r.seat_depths_ft).toEqual([]);
    expect(r.casing_sections).toHaveLength(1);
    expect(r.casing_sections[0].shoe_tvd_ft).toBe(0);
  });

  test('zero kick margin gives a shoe margin of exactly 0, never a rounding below it', () => {
    // MW 10.4 + 0.3 = 10.7 at TD = FG at 5,000 ft, which holds it; FG 9.5 at the top is below, so the crossing is
    // 1.2 x 5000 / 1.2 = 5,000 ft with D_shoe (FG - MW) = 0. From 5,000 ft MW 9.4 is under the top FG of 9.5.
    const r = call({ trip_margin_ppg: 0.3, kick_margin_ppg: 0, depths_ft: [0, 5000, 10000], pore_ppg: [8.6, 9.1, 10.4],
      fracture_ppg: [9.5, 10.7, 11.2], td_ft: 10000 }).structuredContent.result;
    expect(r.section_count).toBe(2);
    expect(r.seat_depths_ft).toEqual([5000]);
    expect(r.casing_sections[0].shoe_margin_psi).toBe(0);
    expect(r.casing_sections[0].zero_volume_kick_intensity_ppg).toBe(0);
  });

  test('reports distinguish casing TVD from cement measured depth', () => {
    const labels = require('../../scripts/mcp/report-labels');
    expect(labels.shoe_tvd_ft).toEqual(['Shoe or upper boundary, TVD', 'D_shoe', 'ft']);
    expect(labels.shoe_ft).toEqual(['Shoe depth', 'MD_shoe', 'ft']);
  });

  test('identifies the limiting knot before seats converge on it', () => {
    // At 5,000 ft pore 9.3 + 0.3 + 0.5 = 10.1 = FG. The offsets 5000 x (15/29)^n stay positive.
    const out = call({ depths_ft: [0, 5000, 10000], pore_ppg: [8.6, 9.3, 10.8], fracture_ppg: [11, 10.1, 13],
      td_ft: 10000, trip_margin_ppg: 0.3, kick_margin_ppg: 0.5 });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/at 5000 ft.*pore EMW rises/);
  });

  test('refuses a pinch even when rounding would skip it before a short section', () => {
    // FG rises 5 ppg in 50 ft. From TD the excess is 0.2 ppg, so the first offset is 2 ft.
    // Each later offset scales by 0.0005 / 5 = 0.0001, never reaching zero.
    const out = call({ depths_ft: [0, 20000, 20050, 40000], pore_ppg: [9.2, 9.3, 9.3005, 9.5],
      fracture_ppg: [11, 10.1, 15.1, 16], td_ft: 40000, trip_margin_ppg: 0.3, kick_margin_ppg: 0.5 });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/at 20000 ft.*pore EMW rises/);
  });

  test('checks the profile top even for a pore rise smaller than the FG tolerance', () => {
    const out = call({ ...EQUAL, depths_ft: [0, 10000], pore_ppg: [9.3, 9.300000001],
      fracture_ppg: [10.1, 12], td_ft: 10000 });
    expect(out.isError).toBe(true);
    expect(out.content[0].text).toMatch(/at 0 ft.*pore EMW rises/);
  });

  test('allows flat pore at equality and ignores a rise starting at or beyond TD', () => {
    const profile = { ...EQUAL, depths_ft: [0, 5000, 10000], pore_ppg: [9.3, 9.3, 10],
      fracture_ppg: [10.1, 10.1, 12] };
    for (const td_ft of [4000, 5000]) {
      expect(call({ ...profile, td_ft }).structuredContent.result.seat_depths_ft).toEqual([]);
    }
  });

  test('a sharp pore step with a wide window is refused by the 1 ft limit without claiming the window closes', () => {
    // FG - pore >= 2 ppg everywhere against 1.0 ppg of margins. From TD pore 12, required 13: FG 11 -> 14 over
    // 10000-10001 ft gives 10000 + 2/3 ft. There pore 9 + 3 x 2/3 = 11, required 12: 10000 + 1/3 ft, 1/3 ft higher.
    const text = call({ depths_ft: [0, 10000, 10001, 15000], pore_ppg: [9, 9, 12, 12], fracture_ppg: [11, 11, 14, 14],
      td_ft: 15000, trip_margin_ppg: 0.5, kick_margin_ppg: 0.5 }).content[0].text;
    expect(text).toMatch(/next seat above 10000\.6666\d* ft is at 10000\.3333\d* ft, less than 1 ft higher/);
    expect(text).toMatch(/changes sharply within a few feet/);
    expect(text).not.toMatch(/window closes|crowd/);
  });

  test('method text and known limits state the 1 ft limit without claiming the window closes', () => {
    const out = call(WELL).structuredContent;
    expect(out.method.description).not.toMatch(/window closes/);
    const tool = require('../../mcp-server/tools/casing-seat-selection');
    for (const description of [out.method.description, tool.evidence.known_limits.join(' ')]) {
      expect(description).toMatch(/shorter than 1 ft is refused/);
      expect(description).toMatch(/shallower than TD.*pore EMW rises/);
    }
  });

  test('the bottom-window refusal prints the requirement without float noise', () => {
    // 11.8 + 0.5 + 0.3 = 12.600000000000001 in floats; FG 12.5 at TD is below it.
    const text = call({ ...EQUAL, depths_ft: [0, 5000, 10000, 15000], pore_ppg: [8.6, 9.6, 10.8, 11.8],
      fracture_ppg: [11, 11.9, 12.9, 12.5], td_ft: 15000 }).content[0].text;
    expect(text).toMatch(/of 12\.6 ppg/);
  });
});
