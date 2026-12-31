/**
 * semisub_heave: tests specific to this tool. Shared checks run in mcp-server.test.js.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');

const OVERLAP = /overlap: members may share a face but not a volume \(the overlap would count twice\)/;

const tool = toolNamed('semisub_heave');
const RHO_G = 1.025 * 9.80665;

describe('semisub_heave', () => {
  test('tools/list keeps the entry under 1,300 characters and states the units', () => {
    const { post } = server();
    const reply = post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'semisub_heave');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
    expect(listed.description).toMatch(/natural, cancellation periods \(s\), RAO \(m\/m\), none near Tn undamped; z up from still water/);
    const p = listed.inputSchema.properties;
    expect(listed.inputSchema.required).toEqual(['members', 'mass_t', 'added_mass_t']);
    for (const [key, unit] of Object.entries({ mass_t: 't', added_mass_t: 't', damping_kn_s_m: 'kN s/m', water_depth_m: 'm', heading_deg: 'degrees' })) {
      expect(p[key].title).toContain(`[${unit}]`);
    }
  });

  test('natural period and stiffness by hand for the invented four-column hull', () => {
    const envelope = server().call(tool.name, tool.example).structuredContent;
    expect(envelope.code.ported_from.functions[0]).toBe('digitalmodel.naval_architecture.semisub_heave.heave_screen');
    const r = envelope.result;
    expect(r.waterplane_area_m2).toBe(576);
    expect(r.stiffness_kn_m).toBeCloseTo(RHO_G * 576, 9);
    expect(r.natural_period_s).toBeCloseTo(2 * Math.PI * Math.sqrt(42700.8 / (RHO_G * 576)), 12); // 17.063 s
    expect(r.rao_table).toHaveLength(26);
    expect(r.rao_table[0].period_s).toBe(5);
    expect(r.rao_table[25].period_s).toBe(30);
    expect(r.rao_table.every(row => row.rao_m_m >= 0)).toBe(true);
    expect(envelope.warnings).toEqual([]);
  });

  test('cancellation period of one column on a plate agrees with the closed form', () => {
    // 452.4 e^{-20k} = (452.4 - 113.1) e^{-14k}: k = ln(4/3) / 6, T = 2 pi / sqrt(g k) = 9.163 s.
    const args = {
      members: [
        { x_m: 0, y_m: 0, z_bottom_m: -14, z_top_m: 10, diameter_m: 12 },
        { x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: -14, diameter_m: 24 },
      ],
      mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100,
    };
    const k = Math.log(4 / 3) / 6;
    expect(tool.compute(args).result.cancellation_period_s).toBeCloseTo(2 * Math.PI / Math.sqrt(9.80665 * k), 6);
  });

  test('in finite depth the added-mass term follows the vertical acceleration, sinh k(z+h) / sinh kh (#514)', () => {
    // One 10 m square column on a 20 m square plate at the origin, head seas, 40 m of water, 30 s. Both plan
    // factors are sinc(kL / 2 pi) = sin(kL / 2) / (kL / 2). The pressure on the faces takes cosh; the added-mass
    // force a33 w^2 takes sinh at the plate centre z_c = -19 m (digitalmodel _vertical_motion_factor).
    const [h, t, a33, mass, damping] = [40, 30, 2000, 3000, 200];
    const args = {
      members: [
        { x_m: 0, y_m: 0, z_bottom_m: -18, z_top_m: 10, length_m: 10, width_m: 10 },
        { x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: -18, length_m: 20, width_m: 20 },
      ],
      mass_t: mass, added_mass_t: a33, damping_kn_s_m: damping, water_depth_m: h,
    };
    const w = 2 * Math.PI / t;
    let kh = w * w * h / 9.80665;
    for (let i = 0; i < 200; i += 1) kh = w * w * h / 9.80665 / Math.tanh(kh);
    const k = kh / h;
    const plan = L => Math.sin(k * L / 2) / (k * L / 2);
    const cosh = z => Math.cosh(k * (z + h)) / Math.cosh(k * h);
    const sinh = z => Math.sinh(k * (z + h)) / Math.sinh(k * h);
    const force = RHO_G * 100 * cosh(-18) * plan(10)
      + (RHO_G * 400 * (cosh(-20) - cosh(-18)) - a33 * w * w * sinh(-19)) * plan(20);
    const c = RHO_G * 100;
    const expected = Math.abs(force) / Math.hypot(c - (mass + a33) * w * w, w * damping);
    const row = tool.compute(args).result.rao_table.find(r => r.period_s === t);
    expect(row.rao_m_m).toBeCloseTo(expected, 10);
  });

  test('the invented hull at 30 s in 1000 m matches digitalmodel heave_screen to 1e-9 (#514)', () => {
    // digitalmodel naval_architecture.semisub_heave at 651689458: 1.018826702344 m/m (the tool gave 1.018821729897).
    const row = tool.compute(tool.example).result.rao_table.find(r => r.period_s === 30);
    expect(Math.abs(row.rao_m_m / 1.018826702344 - 1)).toBeLessThan(1e-9);
  });

  test('without damping there is no RAO within 15 % of the natural period, and a warning says so', () => {
    const { damping_kn_s_m: _, ...args } = tool.example;
    const out = tool.compute(args);
    const tn = out.result.natural_period_s;
    for (const row of out.result.rao_table) {
      if (Math.abs(row.period_s - tn) <= 0.15 * tn) expect(row.rao_m_m).toBeNull();
      else expect(row.rao_m_m).toBeGreaterThan(0);
    }
    expect(out.warnings.join(' ')).toMatch(/No damping given: no RAO value within 15 % of the natural period 17\.06 s/);
  });

  describe('members may share a face but not a volume, as digitalmodel HeaveInput (#6438)', () => {
    // Each case was also run through digitalmodel 651689458 HeaveInput: it refuses exactly the cases marked true.
    const col = (x, y, extra) => ({ x_m: x, y_m: y, z_bottom_m: -20, z_top_m: 10, ...extra });
    const pair = (a, b) => ({ members: [a, b], mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100 });
    const refuses = args => tool.crossCheck(args) !== null && OVERLAP.test(tool.crossCheck(args));

    test('the published hull with its columns run to the keel through the pontoons is refused, not answered', () => {
      // Same solid as the example: the side pontoons cover each column footprint (x 24..36, y 24..36, z -20..-12).
      // Before the check the tool gave Tc 16.080 s and RAO(30 s) 0.97005 here, against 15.043 s and 1.01883.
      const args = { ...tool.example, members: tool.example.members.map(m => (m.z_top_m > 0 ? { ...m, z_bottom_m: -20 } : m)) };
      const reply = server().call(tool.name, args);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toMatch(/members\.0 and members\.4 overlap/);
      expect(tool.crossCheck(tool.example)).toBeNull();
    });

    test('one column given twice is refused, not counted as a fifth waterplane', () => {
      // Before the check: A_w for 5 columns, T_n 15.262 s instead of 17.063 s, with no warning.
      const args = { ...tool.example, members: [...tool.example.members, tool.example.members[4]] };
      expect(tool.crossCheck(args)).toMatch(/^members\.4 and members\.8 overlap/);
    });

    test.each([
      ['a vertical overlap of 0.9 um is a shared face', pair(col(0, 0, { diameter_m: 12, z_bottom_m: -14 }), col(0, 0, { diameter_m: 24, z_top_m: -14 + 0.9e-6 })), false],
      ['a vertical overlap of 2 um is a shared volume', pair(col(0, 0, { diameter_m: 12, z_bottom_m: -14 }), col(0, 0, { diameter_m: 24, z_top_m: -14 + 2e-6 })), true],
      ['two 10 m circles 10 m apart touch', pair(col(0, 0, { diameter_m: 10 }), col(10, 0, { diameter_m: 10 })), false],
      ['two 10 m circles 0.9 um into each other share only a face', pair(col(0, 0, { diameter_m: 10 }), col(10 - 0.9e-6, 0, { diameter_m: 10 })), false],
      ['two 10 m circles 1.1 um into each other share a volume', pair(col(0, 0, { diameter_m: 10 }), col(10 - 1.1e-6, 0, { diameter_m: 10 })), true],
      ['two 10 m circles 9.99 m apart overlap', pair(col(0, 0, { diameter_m: 10 }), col(0, 9.99, { diameter_m: 10 })), true],
      ['a 10 m circle touching a 10 m square side', pair(col(0, 0, { diameter_m: 10 }), col(10, 0, { length_m: 10, width_m: 10 })), false],
      ['a 10 m circle 0.1 m into a 10 m square side', pair(col(0, 0, { diameter_m: 10 }), col(-9.9, 0, { length_m: 10, width_m: 10 })), true],
      ['a 10 m circle clear of a square corner (corner 5.66 m from the centre)', pair(col(0, 0, { diameter_m: 10 }), col(9, 9, { length_m: 10, width_m: 10 })), false],
      ['a 10 m circle over a square corner (corner 4.24 m from the centre)', pair(col(0, 0, { diameter_m: 10 }), col(8, -8, { length_m: 10, width_m: 10 })), true],
      ['two rectangles side by side', pair(col(0, 0, { length_m: 10, width_m: 4 }), col(10, 0, { length_m: 10, width_m: 4 })), false],
      ['two rectangles 1 mm into each other', pair(col(0, 0, { length_m: 10, width_m: 4 }), col(9.999, 0, { length_m: 10, width_m: 4 })), true],
      ['two rectangles corner to corner', pair(col(0, 0, { length_m: 10, width_m: 4 }), col(10, 4, { length_m: 10, width_m: 4 })), false],
    ])('%s', (_, args, refused) => {
      expect(refuses(args)).toBe(refused);
    });
  });

  test('the doubly symmetric hull answers the same at 0 and 90 degrees heading', () => {
    const at = heading => tool.compute({ ...tool.example, heading_deg: heading }).result.rao_table.map(row => row.rao_m_m);
    const [zero, ninety] = [at(0), at(90)];
    zero.forEach((value, i) => expect(ninety[i]).toBeCloseTo(value, 12));
  });

  test('a hull scaled to 1e-100 m: the sign test does not underflow (issue #532, as digitalmodel)', () => {
    // rho g A for a 1e-100 m column is about 8e-200 kN/m, and the product of two such forces underflows to 0.
    // digitalmodel _cancellation compares signs, (a < 0) != (b < 0), and returns None for this column.
    const column = { members: [{ x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: 10, diameter_m: 1e-100 }], mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100 };
    const out = tool.compute(column);
    expect(out.result.cancellation_period_s).toBeNull();
    expect(out.warnings.join(' ')).toMatch(/do not cancel between 3 and 60 s/);
    // The column-on-plate case scaled by 1e-100 in diameter keeps the 4:1 area ratio, so T = 9.163 s still.
    const plate = {
      members: [
        { x_m: 0, y_m: 0, z_bottom_m: -14, z_top_m: 10, diameter_m: 12e-100 },
        { x_m: 0, y_m: 0, z_bottom_m: -20, z_top_m: -14, diameter_m: 24e-100 },
      ],
      mass_t: 5000, added_mass_t: 0, damping_kn_s_m: 100,
    };
    const k = Math.log(4 / 3) / 6;
    expect(tool.compute(plate).result.cancellation_period_s).toBeCloseTo(2 * Math.PI / Math.sqrt(9.80665 * k), 6);
  });
});

// Simulated test after PR #925: added mass for a barge was refused with no next step. digitalmodel refuses it too
// (HeaveInput: the added mass would be dropped and the natural period read short), so the refusal stays and says how.
describe('semisub_heave on a barge', () => {
  const barge = { mass_t: 18450, damping_kn_s_m: 500, water_depth_m: 100 };
  const hull = { x_m: 0, y_m: 0, length_m: 100, width_m: 30 };

  test('added mass with every member through the surface is refused, with the model that carries it', () => {
    const reply = server().call('semisub_heave', { ...barge, added_mass_t: 9000, members: [{ ...hull, z_bottom_m: -6, z_top_m: 4 }] });
    expect(reply.isError).toBe(true);
    expect(reply.content[0].text).toMatch(/added_mass_t: no member is fully submerged, .*natural period read short\. For a barge .*give the hull bottom as a separate fully submerged member/);
  });

  test('the barge with its bottom as a submerged member gives a defined result with the added mass', () => {
    const members = [{ ...hull, z_bottom_m: -5.5, z_top_m: 4 }, { ...hull, z_bottom_m: -6, z_top_m: -5.5 }];
    const call = added => server().call('semisub_heave', { ...barge, added_mass_t: added, members });
    const withAdded = call(9000);
    const without = call(0);
    expect([withAdded.isError, without.isError]).toEqual([false, false]);
    // Stiffness rho g Aw with Aw = 3000 m2; Tn = 2 pi sqrt(M / k): the added mass lengthens the period.
    const k = RHO_G * 3000;
    expect(withAdded.structuredContent.result.natural_period_s).toBeCloseTo(2 * Math.PI * Math.sqrt((18450 + 9000) / k), 6);
    expect(without.structuredContent.result.natural_period_s).toBeCloseTo(2 * Math.PI * Math.sqrt(18450 / k), 6);
  });
});
