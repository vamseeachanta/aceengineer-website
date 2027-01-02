/**
 * cement_volumes: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are worked by hand from circular area times length, not taken from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// bbl/ft per in^2: (pi / 4) x 12 in/ft / (42 x 231 in^3/bbl).
const F = Math.PI / 4 * 12 / (42 * 231);
const EXAMPLE = {
  hole_in: 12.25, casing_od_in: 9.625, casing_id_in: 8.681, shoe_ft: 10000, collar_ft: 9920,
  excess: 0.2, toc_ft: 8000, spacer_ft: 500,
};
const CATALOGUE = require('../../mcp-server/catalogue.json');
const call = args => server().call('cement_volumes', args);

describe('cement_volumes', () => {
  test('tool example by hand: 139.731 bbl of slurry, 33.469 bbl spacer, 726.208 bbl displacement', () => {
    const r = call(EXAMPLE).structuredContent.result;
    const annulus = (12.25 ** 2 - 9.625 ** 2) * F;
    const bore = 8.681 ** 2 * F;
    expect(r.nominal_annular_slurry_bbl).toBeCloseTo(annulus * 2000, 9);
    expect(r.annular_excess_bbl).toBeCloseTo(annulus * 2000 * 0.2, 9);
    expect(r.shoe_track_bbl).toBeCloseTo(bore * 80, 9);
    expect(r.total_slurry_bbl).toBeCloseTo(139.731, 3);
    expect(r.spacer_bbl).toBeCloseTo(33.469, 3);
    expect(r.displacement_to_bump_bbl).toBeCloseTo(726.208, 3);
    expect(r.top_of_cement_from_slurry_ft).toBeUndefined();
  });

  test('the slurry volume it sizes puts the top of cement back at the target', () => {
    const plan = call(EXAMPLE).structuredContent.result;
    const back = call({ ...EXAMPLE, slurry_bbl: plan.total_slurry_bbl }).structuredContent.result;
    expect(back.top_of_cement_from_slurry_ft).toBeCloseTo(8000, 9);
    const track = call({ ...EXAMPLE, slurry_bbl: plan.shoe_track_bbl }).structuredContent.result;
    expect(track.top_of_cement_from_slurry_ft).toBeCloseTo(10000, 9);
  });

  test('excess does not enlarge the shoe track or the displacement', () => {
    const none = call({ ...EXAMPLE, excess: 0 }).structuredContent;
    const double = call({ ...EXAMPLE, excess: 1 }).structuredContent.result;
    expect(double.shoe_track_bbl).toBe(none.result.shoe_track_bbl);
    expect(double.displacement_to_bump_bbl).toBe(none.result.displacement_to_bump_bbl);
    expect(double.annular_excess_bbl).toBeCloseTo(none.result.nominal_annular_slurry_bbl, 9);
    expect(none.warnings.join(' ')).toMatch(/excess is 0/);
  });

  test('refuses a slurry volume that cannot fill the shoe track', () => {
    const out = call({ ...EXAMPLE, slurry_bbl: 5 });
    expect(out.isError).toBe(true);
    expect(JSON.stringify(out)).toMatch(/slurry_bbl cannot fill the shoe track/);
  });

  test('names its engine and states its limits', () => {
    const tool = TOOLS.find(t => t.name === 'cement_volumes');
    expect(tool.portedFrom).toEqual(['digitalmodel.well.drilling.cementing.PrimaryCementing']);
    const out = call(EXAMPLE).structuredContent;
    expect(out.validity_range.join(' ')).toMatch(/Placement pressures/);
    expect(out.assumptions.join(' ')).toMatch(/Screening only/);
  });

  test('the catalogue gives a unit for every input (find_tool, tool_details)', () => {
    const entry = CATALOGUE.tools.find(t => t.name === 'cement_volumes');
    const units = Object.fromEntries(entry.inputs.map(i => [i.name, i.unit]));
    expect(units).toEqual({
      hole_in: 'in', casing_od_in: 'in', casing_id_in: 'in', shoe_ft: 'ft', collar_ft: 'ft',
      excess: 'fraction', toc_ft: 'ft', spacer_ft: 'ft', slurry_bbl: 'bbl',
    });
  });
});
