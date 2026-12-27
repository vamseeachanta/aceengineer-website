/**
 * casing_kick_tolerance: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const tool = toolNamed('casing_kick_tolerance');
const EX = tool.example;
const SWABBED = { ...EX, kick_intensity_ppg: 0, hole_diameter_in: 8.5 };
const envelope = args => {
  const reply = server().call(tool.name, args);
  if (reply.isError) throw new Error(reply.content[0].text);
  return reply.structuredContent;
};
const unitWarnings = reply => reply.warnings.filter(w => /^Check the unit/.test(w));

test('every input is required and none has a default', () => {
  expect([...tool.inputSchema.required].sort()).toEqual(Object.keys(tool.inputSchema.properties).sort());
  expect(JSON.stringify(tool.inputSchema)).not.toContain('"default"');
  for (const key of ['trip_margin_ppg', 'kick_margin_ppg', 'kick_intensity_ppg', 'influx_density_ppg', 'minimum_volume_bbl']) {
    expect(tool.inputSchema.properties[key].description).toContain('no default');
  }
});

test('the reply states screening only, claims no standard and carries an empty review block', () => {
  const reply = envelope(EX);
  expect(reply.assumptions.join(' ')).toMatch(/Screening only\. This is not an operational casing programme or a well-control approval/);
  expect(reply.method).not.toHaveProperty('edition_basis');
  expect(reply.method.references.join(' ')).toMatch(/No standard or clause is cited/);
  expect(reply.review).toMatchObject({ status: 'provisional', reviewer: null, date: null, decision: null, change: null });
});

describe('a section with no tolerance never reads as a pass', () => {
  const limit = 8800 * 0.5 / 12000; // kick intensity at zero volume
  test.each([
    ['kick intensity above the limit', { kick_intensity_ppg: 0.5 }],
    ['kick intensity at the limit', { kick_intensity_ppg: limit }],
    ['kick intensity at the limit within rounding', { kick_intensity_ppg: limit * (1 - 1e-10) }],
    ['fracture gradient equal to the mud weight', { fracture_emw_at_shoe_ppg: 15.5, kick_margin_ppg: 0, kick_intensity_ppg: 0 }],
    ['fracture gradient below the mud weight', { fracture_emw_at_shoe_ppg: 15, kick_margin_ppg: 0, kick_intensity_ppg: 0 }],
  ])('%s', (_label, change) => {
    for (const minimum_volume_bbl of [0, 10]) {
      const reply = envelope({ ...EX, ...change, minimum_volume_bbl });
      expect(reply.result).toMatchObject({ no_tolerance: true, volume_pass_fail: 'FAIL', pass_fail: 'FAIL' });
      expect(reply.warnings[0]).toMatch(/^NO KICK TOLERANCE/);
      expect(reply.result).toMatchObject({ influx_height_ft: 0, kick_tolerance_bbl: 0 });
    }
  });

  test('a margin within rounding of the demand reports no height and no volume (issue #516)', () => {
    const reply = envelope({
      shoe_depth_ft: 9600, section_bottom_depth_ft: 12000, pore_emw_at_bottom_ppg: 15.2, fracture_emw_at_shoe_ppg: 15.7, trip_margin_ppg: 0,
      kick_margin_ppg: 0, kick_intensity_ppg: 0.39999999996, influx_density_ppg: 2, hole_diameter_in: 8.5, pipe_diameter_in: 5, minimum_volume_bbl: 10,
    });
    expect(reply.result).toMatchObject({ no_tolerance: true, influx_height_ft: 0, kick_tolerance_bbl: 0, volume_pass_fail: 'FAIL', pass_fail: 'FAIL' });
    expect(reply.warnings[0]).toMatch(/^NO KICK TOLERANCE/);
  });

  test('it stays a FAIL when a unit is in doubt', () => {
    const reply = envelope({ ...EX, kick_intensity_ppg: 0.5, minimum_volume_bbl: 0.5 });
    expect(unitWarnings(reply)).toHaveLength(1);
    expect(reply.result).toMatchObject({ no_tolerance: true, volume_pass_fail: 'FAIL', pass_fail: 'FAIL', shoe_margin_pass_fail: 'CHECK_UNITS' });
  });

  test('just inside the limit there is a tolerance', () => {
    expect(envelope({ ...EX, kick_intensity_ppg: limit * (1 - 1e-6), minimum_volume_bbl: 0 }).result).toMatchObject({ no_tolerance: false, pass_fail: 'PASS' });
  });
});

test('a section that meets the volume fails without the kick margin', () => {
  const { result } = envelope({ ...EX, kick_margin_ppg: 0.6 });
  expect(result).toMatchObject({ volume_pass_fail: 'PASS', shoe_margin_pass_fail: 'FAIL', pass_fail: 'FAIL' });
});

test('an influx as tall as the open hole is refused, and a slightly shorter one is not', () => {
  // H = D_shoe (FG - MW) / (MW - influx) = 4400 / (15.5 - influx); it equals 3200 ft at 14.125 ppg.
  const call = influx_density_ppg => server().call(tool.name, { ...SWABBED, influx_density_ppg });
  for (const density of [14.125, 14.13]) expect(call(density).content[0].text).toMatch(/neither a pass nor a fail/);
  const reply = call(14.12);
  expect(reply.isError).toBe(false);
  expect(reply.structuredContent.result.influx_height_ft).toBeLessThan(3200);
});

describe('units', () => {
  test.each([
    ['pore_emw_at_bottom_ppg', 1.86, 'specific gravity'],
    ['fracture_emw_at_shoe_ppg', 1.92, 'specific gravity'],
    ['trip_margin_ppg', 0.026, 'psi/ft'],
    ['kick_margin_ppg', 0.06, 'specific gravity'],
    ['kick_intensity_ppg', 0.03, 'specific gravity'],
    ['influx_density_ppg', 0.1, 'psi/ft'],
    ['pipe_diameter_in', 0.5, 'feet'],
    ['minimum_volume_bbl', 0.5, 'a value below any pit gain'],
    ['minimum_volume_bbl', 1590, 'litres'],
  ])('%s = %d, %s, gives a unit warning and no pass', (field, value) => {
    // Keep the influx lighter than a mud weight that was entered in specific gravity.
    const lighter = field === 'pore_emw_at_bottom_ppg' ? { influx_density_ppg: 0.24, shoe_depth_ft: 1000 } : {};
    const args = { ...EX, ...lighter, [field]: value };
    const reply = envelope(args);
    expect(unitWarnings(reply)[0]).toContain(field);
    expect(reply.result.pass_fail).not.toBe('PASS');
  });

  // Ordinary sections, from surface casing to a deep liner and a depleted reservoir.
  test.each([
    ['surface hole', { shoe_depth_ft: 500, section_bottom_depth_ft: 3000, pore_emw_at_bottom_ppg: 8.6, fracture_emw_at_shoe_ppg: 11.5, trip_margin_ppg: 0.4,
      kick_margin_ppg: 0.5, kick_intensity_ppg: 0.3, influx_density_ppg: 0.5, hole_diameter_in: 17.5, pipe_diameter_in: 5, minimum_volume_bbl: 10 }],
    ['intermediate hole', { shoe_depth_ft: 5000, section_bottom_depth_ft: 10500, pore_emw_at_bottom_ppg: 10.5, fracture_emw_at_shoe_ppg: 14.2, trip_margin_ppg: 0.5,
      kick_margin_ppg: 0.5, kick_intensity_ppg: 1, influx_density_ppg: 1.5, hole_diameter_in: 12.25, pipe_diameter_in: 5.5, minimum_volume_bbl: 50 }],
    ['deep liner', { shoe_depth_ft: 22000, section_bottom_depth_ft: 28000, pore_emw_at_bottom_ppg: 15.6, fracture_emw_at_shoe_ppg: 17.4, trip_margin_ppg: 0.2,
      kick_margin_ppg: 0.5, kick_intensity_ppg: 0.5, influx_density_ppg: 2.4, hole_diameter_in: 8.5, pipe_diameter_in: 6.75, minimum_volume_bbl: 20 }],
    ['depleted reservoir', { shoe_depth_ft: 9000, section_bottom_depth_ft: 11000, pore_emw_at_bottom_ppg: 4, fracture_emw_at_shoe_ppg: 10, trip_margin_ppg: 4.5,
      kick_margin_ppg: 0.5, kick_intensity_ppg: 0, influx_density_ppg: 1, hole_diameter_in: 6, pipe_diameter_in: 4, minimum_volume_bbl: 5 }],
    ['slim hole, brine influx', { shoe_depth_ft: 7000, section_bottom_depth_ft: 12000, pore_emw_at_bottom_ppg: 12, fracture_emw_at_shoe_ppg: 14, trip_margin_ppg: 0.3,
      kick_margin_ppg: 0.5, kick_intensity_ppg: 0.5, influx_density_ppg: 9, hole_diameter_in: 4.125, pipe_diameter_in: 2.875, minimum_volume_bbl: 5 }],
  ])('%s: no unit warning and a verdict', (_label, args) => {
    const reply = envelope(args);
    expect(unitWarnings(reply)).toEqual([]);
    expect(['PASS', 'FAIL']).toContain(reply.result.pass_fail);
  });

  test('a margin that is ordinary in ppg and in specific gravity is given both readings', () => {
    const reply = envelope({ ...EX, kick_intensity_ppg: 0.12 });
    expect(reply.result.pass_fail).toBe('PASS');
    expect(unitWarnings(reply)).toEqual([]);
    expect(reply.assumptions.join(' ')).toMatch(/kick_intensity_ppg is read as 0\.12 ppg\. If 0\.12 specific gravity was meant, enter 1\.00/);
  });
});
