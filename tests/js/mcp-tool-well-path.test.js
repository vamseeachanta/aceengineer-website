/**
 * well_path: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are a published table (USGS WRI 83-4275, Example 2, p. 21) and closed forms worked by hand,
 * not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const st = (md, inc, azi) => ({ measured_depth_m: md, inclination_deg: inc, azimuth_deg: azi });
const dm = (d, m) => d + m / 60;
const call = args => server().call('well_path', args);

describe('well_path', () => {
  const tool = () => TOOLS.find(t => t.name === 'well_path');

  test('USGS WRI 83-4275 Example 2 (p. 21): TVD, departure and latitude to 0.01 at every station', () => {
    // depth, inclination, azimuth, TVD, departure (east), latitude (north); the report works in feet, and lengths
    // come back in the unit given, so the tool's metre labels do not change the numbers.
    const table = [
      [0, dm(14, 30), dm(72, 8), 0, 0, 0],
      [100, dm(14, 40), dm(69, 7), 96.78, 23.74, 8.36],
      [200, dm(15, 0), dm(70, 5), 193.45, 47.74, 17.27],
      [300, dm(15, 20), dm(69, 21), 289.96, 72.28, 26.34],
      [400, dm(15, 35), dm(71, 1), 386.34, 97.35, 35.38],
    ];
    const r = call({ survey: table.map(([md, inc, azi]) => st(md, inc, azi)), dls_course_length_m: 100 })
      .structuredContent.result;
    table.forEach(([, , , tvd, east, north], i) => {
      expect(Math.abs(r.stations[i].tvd_m - tvd)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(r.stations[i].east_m - east)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(r.stations[i].north_m - north)).toBeLessThanOrEqual(0.01);
    });
    expect(Math.abs(r.total_tvd_m - 386.34)).toBeLessThanOrEqual(0.01);
  });

  test('constant build from vertical to 60 deg over 600 m: R sin I, R (1 - cos I) and 3 deg/30 m', () => {
    const survey = Array.from({ length: 7 }, (_, k) => st(100 * k, 10 * k, 45));
    const r = call({ survey, vertical_section_azimuth_deg: 45 }).structuredContent.result;
    const radius = 600 / (Math.PI / 3);
    const last = r.stations[6];
    expect(last.tvd_m).toBeCloseTo(radius * Math.sin(Math.PI / 3), 9);
    expect(last.vertical_section_m).toBeCloseTo(radius * (1 - Math.cos(Math.PI / 3)), 9);
    expect(last.north_m).toBeCloseTo(radius * (1 - Math.cos(Math.PI / 3)) / Math.SQRT2, 9);
    for (const s of r.stations.slice(1)) expect(s.dls_deg_per_course).toBeCloseTo(3, 12);
    expect(r.horizontal_displacement_m).toBeCloseTo(radius * (1 - Math.cos(Math.PI / 3)), 9);
  });

  test('azimuth turn at 90 deg inclination: a horizontal circle of radius L / dA', () => {
    const r = call({ survey: [st(1000, 90, 0), st(1000 + 300 * Math.PI / 2, 90, 90)], tie_in_tvd_m: 1000 })
      .structuredContent.result;
    const radius = 300;
    expect(r.stations[1].tvd_m).toBeCloseTo(1000, 9);
    expect(r.stations[1].north_m).toBeCloseTo(radius, 9);
    expect(r.stations[1].east_m).toBeCloseTo(radius, 9);
  });

  test('a zero dogleg and one of 1e-9 deg give the straight-line answer', () => {
    for (const inc2 of [30, 30 + 1e-9]) {
      const r = call({ survey: [st(0, 30, 0), st(100, inc2, 0)] }).structuredContent.result;
      expect(r.stations[1].tvd_m).toBeCloseTo(100 * Math.cos(Math.PI / 6), 6);
      expect(r.stations[1].north_m).toBeCloseTo(100 * Math.sin(Math.PI / 6), 6);
    }
  });

  test('refuses a dogleg of 180 deg between two stations, as the engine does (digitalmodel #9336)', () => {
    const env = call({ survey: [st(0, 0, 0), st(100, 180, 0)] });
    expect(env.isError).toBe(true);
    expect(JSON.stringify(env.content)).toMatch(/dogleg of 180 degrees between stations 0 and 1/);
  });

  test('names its engine and states its limits', () => {
    expect(tool().portedFrom).toEqual(['digitalmodel.well.wellpath.workflow.minimum_curvature_survey']);
    const env = call(tool().example).structuredContent;
    expect(env.validity_range.join(' ')).toMatch(/no position uncertainty/i);
    expect(env.validity_range.join(' ')).toMatch(/no anti-collision/i);
    expect(env.method.references.join(' ')).toMatch(/83-4275/);
  });
});
