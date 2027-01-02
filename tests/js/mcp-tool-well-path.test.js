/**
 * well_path: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are a published table (USGS WRI 83-4275, Example 2, p. 21) and closed forms worked by hand,
 * not the tool.
 */
const fs = require('node:fs');
const path = require('node:path');
const { answer } = require('../../scripts/mcp/report-answer');
const { server, TOOLS, ROOT, golden } = require('./mcp-tools/_helpers');

const st = (md, inc, azi) => ({ measured_depth_m: md, inclination_deg: inc, azimuth_deg: azi });
const dm = (d, m) => d + m / 60;
const call = args => server().call('well_path', args);

describe('well_path', () => {
  const tool = () => TOOLS.find(t => t.name === 'well_path');

  test('the guide and returned assumptions require lengths in metres', () => {
    const guide = fs.readFileSync(path.join(ROOT, 'docs/mcp/tools/well_path.md'), 'utf8');
    const reply = call(tool().example).structuredContent;
    for (const text of [guide, reply.assumptions.join(' ')]) {
      expect(text).toMatch(/all lengths must be in metres/i);
      expect(text).not.toMatch(/feet in give feet out/i);
    }
  });

  test('USGS WRI 83-4275 Example 2 (p. 21): TVD, departure and latitude to 0.01 at every station', () => {
    // USGS depth, inclination, azimuth, TVD, departure (east), latitude (north). Lengths in feet.
    // The printed 400 ft row transposes departure and latitude (35.38, 97.35); the row below swaps them back.
    const metresPerFoot = 0.3048;
    const table = [
      [0, dm(14, 30), dm(72, 8), 0, 0, 0],
      [100, dm(14, 40), dm(69, 7), 96.78, 23.74, 8.36],
      [200, dm(15, 0), dm(70, 5), 193.45, 47.74, 17.27],
      [300, dm(15, 20), dm(69, 21), 289.96, 72.28, 26.34],
      [400, dm(15, 35), dm(71, 1), 386.34, 97.35, 35.38],
    ];
    const inputs = {
      survey: table.map(([md, inc, azi]) => st(md * metresPerFoot, inc, azi)),
      dls_course_length_m: 100 * metresPerFoot,
    };
    const r = call(inputs).structuredContent.result;
    table.forEach(([, , , tvd, east, north], i) => {
      expect(Math.abs(r.stations[i].tvd_m / metresPerFoot - tvd)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(r.stations[i].east_m / metresPerFoot - east)).toBeLessThanOrEqual(0.01);
      expect(Math.abs(r.stations[i].north_m / metresPerFoot - north)).toBeLessThanOrEqual(0.01);
    });
    expect(r.total_tvd_m).toBeCloseTo(117.758506, 6);
    expect(r.horizontal_displacement_m).toBeCloseTo(31.571512, 6);
    expect(answer({ tool: 'well_path', inputs, result: r })).toMatch(/117.8 m.*31.57 m.*per 30.48 m/);
    const reference = golden.cases.find(c => c.tool === 'well_path' && c.label.includes('Example 2'));
    expect(reference.arguments).toEqual(inputs);
  });

  test('USGS Example 2 prints the 400 ft departure and latitude transposed, and every surface says so', () => {
    const metresPerFoot = 0.3048;
    const survey = [[0, dm(14, 30), dm(72, 8)], [100, dm(14, 40), dm(69, 7)], [200, dm(15, 0), dm(70, 5)],
      [300, dm(15, 20), dm(69, 21)], [400, dm(15, 35), dm(71, 1)]].map(([md, inc, azi]) => st(md * metresPerFoot, inc, azi));
    const last = call({ survey, dls_course_length_m: 100 * metresPerFoot }).structuredContent.result.stations[4];
    // As printed (departure 35.38 ft, latitude 97.35 ft) both columns miss by about 61.97 ft.
    expect(last.east_m / metresPerFoot - 35.38).toBeCloseTo(61.972033, 5);
    expect(97.35 - last.north_m / metresPerFoot).toBeCloseTo(61.971747, 5);
    const guide = fs.readFileSync(path.join(ROOT, 'docs/mcp/tools/well_path.md'), 'utf8');
    const catalogue = JSON.parse(fs.readFileSync(path.join(ROOT, 'mcp-server/catalogue.json'), 'utf8'));
    const surfaces = [guide, tool().evidence.checked_against.comparator,
      catalogue.tools.find(e => e.name === 'well_path').checked_against.comparator,
      JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/js/fixtures/mcp-golden/well_path.json'), 'utf8')).review_basis];
    for (const text of surfaces) {
      expect(text).toMatch(/transpos/i);
      expect(text).not.toMatch(/departure and latitude (?:at all five stations )?match/i);
    }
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
