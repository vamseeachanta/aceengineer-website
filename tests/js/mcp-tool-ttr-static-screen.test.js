/**
 * ttr_static_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Comparators use Math only, after tests/subsea/riser/test_ttr_screening.py in digitalmodel.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('ttr_static_screen', () => {
  const tool = TOOLS.find(t => t.name === 'ttr_static_screen');
  const { call } = server();
  const run = args => call('ttr_static_screen', args);
  const ok = args => run(args).structuredContent;
  const annulus = (od, wt) => Math.PI / 4 * (od ** 2 - (od - 2 * wt) ** 2);
  // Archimedes on the example section: steel and oil in air less the seawater displaced by the outer diameter.
  const steel = annulus(0.27305, 0.020244) + annulus(0.1143, 0.00688);
  const contents = Math.PI / 4 * (0.27305 - 2 * 0.020244) ** 2 - annulus(0.1143, 0.00688);
  const ws = 9.80665 * (7850 * steel + 800 * contents - 1025 * Math.PI / 4 * 0.27305 ** 2);

  test('the weight and tension chain agree with the hand calculation', () => {
    const { result: r } = ok(tool.example);
    expect(r.submerged_weight_n_per_m).toBeCloseTo(ws, 9);
    expect(r.total_submerged_weight_n).toBeCloseTo(ws * 1500, 6);
    expect(r.top_tension_n).toBeCloseTo(1.4 * ws * 1500, 6);
    expect(r.base_tension_n).toBeCloseTo(0.4 * ws * 1500, 6);
    expect(r.tension_factor_over_minimum).toBeCloseTo(1.4 / 1.3, 12);
  });

  test('the geometric stroke is sqrt(L^2 + X^2) - L', () => {
    const { result: r } = ok(tool.example);
    expect(r.geometric_stroke_m).toBeCloseTo(Math.sqrt(1500 ** 2 + 30 ** 2) - 1500, 9);
    expect(r.geometric_stroke_ratio).toBeCloseTo(r.geometric_stroke_m / 7.5, 12);
  });

  test('a top tension gives the same tension factor as the factor path', () => {
    const { tf, ...bare } = tool.example;
    const r = ok({ ...bare, top_tension_n: 1.2 * ws * 1500 }).result;
    expect(r.tension_factor).toBeCloseTo(1.2, 12);
    expect(ok({ ...bare, top_tension_n: 1.2 * ws * 1500 }).warnings.join(' ')).toMatch(/below the minimum 1\.3/);
  });

  test('a spring of zero stiffness is the pinned end', () => {
    const pinned = ok(tool.example).result;
    const spring = ok({ ...tool.example, base_k_nm_rad: 0 }).result;
    expect(spring.angle_lower_rad).toBeCloseTo(pinned.angle_lower_rad, 12);
    expect(spring.max_bending_moment_nm).toBeCloseTo(pinned.max_bending_moment_nm, 6);
    expect(spring.base_moment_nm).toBe(0);
    expect(spring.wellhead_end).toBe('rotational spring');
  });

  test('a stress-joint spring carries M(0) = k theta(0) and reduces the lower angle', () => {
    const k = 2e8;
    const pinned = ok(tool.example).result;
    const r = ok({ ...tool.example, base_k_nm_rad: k }).result;
    expect(r.base_moment_nm).toBeCloseTo(k * r.angle_lower_rad, 3);
    expect(Math.abs(r.angle_lower_rad)).toBeLessThan(Math.abs(pinned.angle_lower_rad));
    expect(r.not_established.join(' ')).toMatch(/stress-joint taper is not modelled/);
  });

  test('an end angle above 10 deg is flagged as outside the small-angle model', () => {
    const r = ok({ ...tool.example, length_m: 600, inner: [], fluid_kg_m3: 1025, offset_m: 80,
      current_n_m: 120, tf: 1.25 });
    expect(r.result.small_angle_exceeded).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/small-angle limit/);
  });

  test('tools/list keeps the entry under 1,300 characters and states the units', () => {
    const reply = server().post({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const listed = reply.json.result.tools.find(t => t.name === 'ttr_static_screen');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
    expect(listed.inputSchema.properties.top_tension_n.title).toContain('[N]');
    expect(listed.inputSchema.properties.base_k_nm_rad.title).toContain('[N.m/rad]');
  });

  // At the 1e9 N field cap the example exceeds the factor limit of 10. On this heavier riser
  // the factor is about 6.21, so the force boundary can be tested independently.
  const heavyRiser = { ...tool.example, length_m: 4000, od_m: 1.5, wt_m: 0.15 };
  delete heavyRiser.tf;

  test('the upper limits checked outside the listed schema still refuse', () => {
    const { tf, ...bare } = tool.example;
    const refused = (args, text) => {
      const reply = run(args);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toContain(text);
    };
    refused({ ...bare, top_tension_n: 2e9 }, 'top_tension_n: must be at most 1000000000 N, received 2000000000 N');
    refused({ ...tool.example, base_k_nm_rad: 2e12 },
      'base_k_nm_rad: must be at most 1000000000000 N.m/rad, received 2000000000000 N.m/rad');
    refused({ ...tool.example, tf: 11 }, 'tf: must be at most 10, received 11');
    refused({ ...tool.example, steel_kg_m3: 3e4 }, 'steel_kg_m3: must be at most 20000 kg/m3, received 30000 kg/m3');
    expect(run({ ...heavyRiser, top_tension_n: 1e9 }).isError).toBeFalsy();
    // 1e9 N passes the field cap but is a tension factor of 583, above the tool's limit of 10 (#551 after-merge read).
    expect(run({ ...bare, top_tension_n: 1e9 }).content[0].text).toContain('top_tension_n: the tension factor 583.309 is above');
  });

  // limits.js: a value within 1e-9 (relative) of its limit is at the limit; 1e-6 above is refused.
  describe.each([
    ['steel_kg_m3', 20000, false],
    ['top_tension_n', 1e9, true],
    ['tf', 10, false],
    ['base_k_nm_rad', 1e12, false],
  ])('%s upper limit %d', (name, limit, dropTf) => {
    const { tf, ...bare } = tool.example;
    const base = dropTf ? heavyRiser : tool.example;
    const refusal = value => run({ ...base, [name]: value });
    test.each([
      ['exactly at the limit', 1],
      ['one rounding step above (1e-12 relative)', 1 + 1e-12],
      ['9e-10 relative above', 1 + 9e-10],
    ])('%s gives a result', (_, factor) => {
      const value = limit * factor;
      if (factor !== 1) expect(value).toBeGreaterThan(limit);
      const reply = refusal(value);
      if (dropTf) {
        expect(reply.structuredContent.result.top_tension_n).toBe(value);
        const light = run({ ...bare, top_tension_n: value });
        expect(light.isError).toBe(true);
        expect(light.content[0].text).toContain('tension factor 583.309 is above the tool limit of 10');
      }
      expect(reply.content[0].text).not.toMatch(/Input refused/);
      expect(reply.isError).toBeFalsy();
    });
    test.each([1 + 1e-6, 2])('limit x %d is refused', factor => {
      const reply = refusal(limit * factor);
      expect(reply.isError).toBe(true);
      expect(reply.content[0].text).toContain(`${name}: must be at most ${limit}`);
    });
    // Accepted domain: a finite JSON number. validate.js refuses everything else before crossCheck runs.
    test.each([[true, 'must be a number'], [false, 'must be a number'], [null, 'must not be null'],
      ['about 10', 'must be a number'], ['', 'must be a number'], [[limit], 'must be a number'], [{}, 'must be a number']])(
      'a non-number %j is refused by the schema check', (value, text) => {
        const reply = refusal(value);
        expect(reply.isError).toBe(true);
        expect(reply.content[0].text).toContain(`${name}: ${text}`);
      });
  });

  test('the result is a screen and approves no design', () => {
    expect(ok(tool.example).validity_range.join(' ')).toMatch(/approves no design/);
  });

  // #551 after-merge read, point 1: a factor or stroke at its limit is within it (mcp-server/limits.js).
  test('a tension factor equal to the minimum is not reported below it', () => {
    const r = ok({ ...tool.example, tf: 1.5, tf_min: 1.5 });
    // 1.5 * total / total comes back as 1.4999999999999998, one ulp low.
    expect(r.result.tension_factor).toBeCloseTo(1.5, 12);
    expect(r.warnings.join(' ')).not.toMatch(/below the minimum/);
    // A factor below the minimum by more than rounding still warns.
    expect(ok({ ...tool.example, tf: 1.5 * (1 - 1e-8), tf_min: 1.5 }).warnings.join(' ')).toMatch(/below the minimum 1\.5/);
  });

  test('a stroke equal to the capacity is not reported above it', () => {
    // sqrt(1500^2 + 150^2) - 1500 = 7.48134 m; the tool's X^2 / (hypot(L, X) + L) is 1.4e-14 relative higher.
    const cap = Math.sqrt(1500 ** 2 + 150 ** 2) - 1500;
    const r = ok({ ...tool.example, offset_m: 150, current_n_m: 0, stroke_cap_m: cap });
    expect(r.result.geometric_stroke_m).toBeCloseTo(7.481343168, 9);
    expect(r.warnings.join(' ')).not.toMatch(/stroke capacity/);
    expect(ok({ ...tool.example, offset_m: 150, current_n_m: 0, stroke_cap_m: cap * (1 - 1e-8) }).warnings.join(' '))
      .toMatch(/above the stroke capacity/);
  });

  // #551 after-merge read, point 2: the stated tool limits are the limits enforced.
  test('the length limit of 10 m is enforced at its boundary', () => {
    const refusal = args => run(args).content[0].text;
    expect(refusal({ ...tool.example, length_m: 9.99 })).toContain('length_m: must be at least 10 m');
    expect(refusal({ ...tool.example, length_m: 5, offset_m: 0.01, current_n_m: 0 })).toContain('length_m: must be at least 10 m');
    expect(run({ ...tool.example, length_m: 10, offset_m: 0.01, current_n_m: 0 }).isError).toBeFalsy();
  });

  test('a tension factor computed from top_tension_n is held to the limit of 10', () => {
    const { tf, ...bare } = tool.example;
    const total = ws * 1500;
    // 1e8 N / 1,714,356 N = 58.3309.
    expect(run({ ...bare, top_tension_n: 1e8 }).content[0].text)
      .toContain('top_tension_n: the tension factor 58.3309 is above the tool limit of 10');
    // Exactly ten times the submerged weight is at the limit and answered; 1e-6 relative above it is refused.
    const atLimit = run({ ...bare, top_tension_n: 10 * total });
    expect(atLimit.isError).toBeFalsy();
    expect(atLimit.structuredContent.result.tension_factor).toBeCloseTo(10, 12);
    expect(run({ ...bare, top_tension_n: 10 * total * (1 + 1e-6) }).isError).toBe(true);
    // The refusal gives a top tension the tool accepts: 10 x 1,714,355.78 N = 17,143,557.8 N, rounded down.
    const text = run({ ...bare, top_tension_n: 1e8 }).content[0].text;
    expect(text).toContain('more than 10 times the 1,714,356 N submerged weight. Enter a top tension of at most 17,143,557 N');
    expect(run({ ...bare, top_tension_n: 17143557 }).isError).toBeFalsy();
    // A near-neutral riser (review NOTES): 2.4e6 N over 0.02365 N of weight is refused, not run near the closed-form switch.
    const neutral = run({ ...bare, steel_kg_m3: 1025.0001, fluid_kg_m3: 1025, inner: [], top_tension_n: 2.4e6 }).content[0].text;
    expect(neutral).toMatch(/tension factor 101,477,000 is above the tool limit of 10/);
    expect(neutral).toMatch(/the 0\.02365\d* N submerged weight\. Enter a top tension of at most 10 times the submerged weight/);
    // The tf path keeps its limit: 10 is answered.
    expect(run({ ...tool.example, tf: 10 }).isError).toBeFalsy();
  });

  test('the limits line names only limits the tool enforces or warns on', () => {
    const line = ok(tool.example).validity_range.join(' ');
    expect(line).toMatch(/length 10 to 4,000 m/);
    expect(line).toMatch(/tension factor above 1 to 10, from tf or top_tension_n/);
    expect(line).toMatch(/end angles above 10 deg are answered with a warning/);
  });

  test('the new limits refuse non-numbers through the shared validator', () => {
    const { tf, ...bare } = tool.example;
    for (const bad of [true, null, '1e8', [1e8], { n: 1e8 }]) {
      expect(run({ ...bare, top_tension_n: bad }).isError).toBe(true);
      expect(run({ ...tool.example, length_m: bad }).isError).toBe(true);
    }
  });
});
