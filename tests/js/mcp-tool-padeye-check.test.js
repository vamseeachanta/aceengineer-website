/**
 * padeye_check: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the hand check of aceengineer-website #837, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const PLATES = [
  { radius_mm: 180, thickness_mm: 40, count: 1 },
  { radius_mm: 150, thickness_mm: 20, count: 2 },
];
const BASE = { load_n: 500000, pin_mm: 90, hole_mm: 94, plates: PLATES };

describe('padeye_check', () => {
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
    const tool = TOOLS.find(t => t.name === 'padeye_check');
    const env = server().call('padeye_check', BASE).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/every allowable stress are not covered/);
    expect(tool.verdicts).toBeUndefined();
    expect(tool.portedFrom).toContain('digitalmodel.lifting_lug.padeye_checks.padeye_bearing_stress');
  });

  test('warns that a loose pin raises the contact peak', () => {
    const env = server().call('padeye_check', { ...BASE, hole_mm: 110 }).structuredContent;
    // max(90 + 3, 1.05 x 90) = 94.5 mm; the example's 94 mm hole gives no such warning.
    expect(env.warnings.join(' ')).toMatch(/close-fit rule of thumb max\(D \+ 3 mm, 1\.05 D\) = 94\.5 mm/);
    expect(server().call('padeye_check', BASE).structuredContent.warnings).toHaveLength(1);
  });
});
