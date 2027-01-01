/**
 * soft_string_torque_drag: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the closed-form checks of digitalmodel #9329 worked by hand, not the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

// 5-in drill pipe in 1,200 kg/m3 mud: 284.7 N/m in air, buoyancy factor 1 - 1200 / 7850.
const BF = 1 - 1200 / 7850;
const PIPE = { length_m: 2000, weight_in_air_n_per_m: 284.7, od_m: 0.127, tool_joint_od_m: 0.1683 };
const COMMON = { mud_density_kg_m3: 1200, friction_cased: 0.2, friction_open: 0.3, casing_shoe_md_m: 1000 };

describe('soft_string_torque_drag', () => {
  const tool = () => TOOLS.find(t => t.name === 'soft_string_torque_drag');

  test('vertical well: every hook load is the buoyed weight and the torque is zero', () => {
    const r = server().call('soft_string_torque_drag', {
      survey: [{ measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
        { measured_depth_m: 2000, inclination_deg: 0, azimuth_deg: 0 }],
      sections: [PIPE], ...COMMON,
    }).structuredContent.result;
    const buoyed = 284.7 * 2000 * BF / 1000;
    expect(r.buoyed_string_weight_kn).toBeCloseTo(buoyed, 9);
    for (const k of ['hook_load_pull_out_kn', 'hook_load_run_in_kn', 'hook_load_rotate_off_bottom_kn']) {
      expect(r[k]).toBeCloseTo(buoyed, 9);
    }
    expect(r.surface_torque_off_bottom_knm).toBeCloseTo(0, 12);
    expect(r.buoyancy_factor).toBeCloseTo(BF, 15);
  });

  test.each([
    ['default', 0], [30, 0], [5, 0], [1, 0], [30, 3],
  ])('adds torque across a contact reversal (element length %s, weight on bit %s kN)', (maxLen, wob) => {
    const r = server().call('soft_string_torque_drag', {
      survey: [{ measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
        { measured_depth_m: 1000, inclination_deg: 0, azimuth_deg: 0 },
        { measured_depth_m: 1030, inclination_deg: 5, azimuth_deg: 0 }],
      sections: [{ ...PIPE, length_m: 1030 }], ...COMMON,
      bit_weight_kn: wob, max_element_length_m: maxLen === 'default' ? undefined : maxLen,
    }).structuredContent.result;

    // Integrate w R |k - 2 sin(theta)| along the build. Weight on bit shifts
    // the reversal away from the midpoint, so a single bisection is insufficient.
    const B = 5 * Math.PI / 180;
    const wR = 284.7 * BF * (30 / B);
    const torque = bitWeightN => {
      const k = Math.sin(B) - bitWeightN / wR;
      const zero = Math.asin(k / 2);
      const integral = theta => theta * k + 2 * Math.cos(theta);
      const contact = wR * (2 * integral(zero) - integral(0) - integral(B));
      return 0.3 * 0.08415 * contact / 1000;
    };
    expect(Math.abs(r.surface_torque_off_bottom_knm / torque(0) - 1)).toBeLessThan(0.01);
    expect(Math.abs(r.surface_torque_on_bottom_knm / torque(wob * 1000) - 1)).toBeLessThan(0.01);
  });

  test.each([0.5, 1, 2, 10])('keeps a tiny dogleg exact on fine subarcs: build 1 to 1.01 deg, %s m elements', maxLen => {
    const r = server().call('soft_string_torque_drag', {
      survey: [{ measured_depth_m: 0, inclination_deg: 1, azimuth_deg: 0 },
        { measured_depth_m: 30, inclination_deg: 1.01, azimuth_deg: 0 },
        { measured_depth_m: 3030, inclination_deg: 1.01, azimuth_deg: 0 }],
      sections: [{ ...PIPE, length_m: 3030 }], mud_density_kg_m3: 1200,
      friction_cased: 0.2, friction_open: 0, casing_shoe_md_m: 30, max_element_length_m: maxLen,
    }).structuredContent.result;

    // Tension F0 = w 3000 cos(1.01 deg) enters the build from below. On the build the wall load per
    // length is w |k - 2 sin(theta)|, k = F0 kappa / w + sin(1.01 deg); it passes through zero near 1.005 deg.
    const w = 284.7 * BF;
    const t1 = Math.PI / 180;
    const t2 = 1.01 * Math.PI / 180;
    const R = 30 / (t2 - t1);
    const k = 3000 * Math.cos(t2) / R + Math.sin(t2);
    const zero = Math.asin(k / 2);
    // Integral of k - 2 sin(theta) from a to b, without cancellation in cos(a) - cos(b).
    const g = (a, b) => k * (b - a) - 4 * Math.sin((a + b) / 2) * Math.sin((b - a) / 2);
    const torque = 0.2 * 0.08415 * w * R * (Math.abs(g(t1, zero)) + Math.abs(g(zero, t2))) / 1000;
    expect(torque).toBeCloseTo(1.0626076007e-5, 15);
    expect(Math.abs(r.surface_torque_off_bottom_knm / torque - 1)).toBeLessThan(0.001);
  });

  // Independent vector integral of mu r |F kappa + w (down - t_z t)| on each minimum-curvature arc,
  // 1 cm midpoint steps from the bit, F = -3 kN at the bit and dF = w t_z ds when rotating.
  const TURN = [[0, 0, 0], [1000, 0, 0], [1030, 3, 0], [1060, 4, 50]];
  const turnTorqueKnm = (() => {
    const survey = TURN;
    const w = 284.7 * BF;
    const unit = ([, inc, azi]) => {
      const i = inc * Math.PI / 180;
      const a = azi * Math.PI / 180;
      return [Math.sin(i) * Math.cos(a), Math.sin(i) * Math.sin(a), Math.cos(i)];
    };
    const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    let f = -3000;
    let torque = 0;
    for (let s = survey.length - 2; s >= 0; s -= 1) {
      const a = unit(survey[s]);
      const b = unit(survey[s + 1]);
      const length = survey[s + 1][0] - survey[s][0];
      const cross = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const beta = Math.atan2(Math.sqrt(dot(cross, cross)), dot(a, b));
      const p = b.map((x, j) => x - dot(a, b) * a[j]);
      const pn = Math.sqrt(dot(p, p));
      const u = pn > 0 ? p.map(x => x / pn) : p;
      const n = Math.round(length / 0.01);
      for (let j = n - 1; j >= 0; j -= 1) {
        const th = beta * (j + 0.5) / n;
        const t = a.map((x, q) => Math.cos(th) * x + Math.sin(th) * u[q]);
        const kappa = a.map((x, q) => (beta / length) * (Math.cos(th) * u[q] - Math.sin(th) * x));
        const fm = f + w * t[2] * length / n / 2;
        const lat = [0, 1, 2].map(q => fm * kappa[q] + w * ((q === 2 ? 1 : 0) - t[2] * t[q]));
        const mu = survey[s][0] + length * (j + 0.5) / n <= 1000 ? 0.2 : 0.3;
        torque += mu * 0.08415 * Math.sqrt(dot(lat, lat)) * length / n;
        f += w * t[2] * length / n;
      }
    }
    return torque / 1000;
  })();

  test.each([30, 15, 10, 5, 0.5])('adds torque where the wall load turns in a 3D build and turn (%s m elements)', maxLen => {
    const r = server().call('soft_string_torque_drag', {
      survey: TURN.map(([md, inc, azi]) => ({ measured_depth_m: md, inclination_deg: inc, azimuth_deg: azi })),
      sections: [{ ...PIPE, length_m: 1060 }], ...COMMON, bit_weight_kn: 3, max_element_length_m: maxLen,
    }).structuredContent.result;
    expect(turnTorqueKnm).toBeCloseTo(0.01765731036, 7);
    expect(Math.abs(r.surface_torque_on_bottom_knm / turnTorqueKnm - 1)).toBeLessThan(0.001);
  });

  test('straight 30 deg hole in open hole: w L (cos 30 +/- mu sin 30) and torque mu w L sin 30 r', () => {
    const r = server().call('soft_string_torque_drag', {
      survey: [{ measured_depth_m: 0, inclination_deg: 30, azimuth_deg: 45 },
        { measured_depth_m: 2000, inclination_deg: 30, azimuth_deg: 45 }],
      sections: [PIPE], ...COMMON, casing_shoe_md_m: 0,
    }).structuredContent.result;
    const w = 284.7 * 2000 * BF / 1000;
    const c = Math.cos(Math.PI / 6);
    const s = Math.sin(Math.PI / 6);
    expect(r.hook_load_pull_out_kn).toBeCloseTo(w * (c + 0.3 * s), 6);
    expect(r.hook_load_run_in_kn).toBeCloseTo(w * (c - 0.3 * s), 6);
    expect(r.hook_load_rotate_off_bottom_kn).toBeCloseTo(w * c, 6);
    expect(r.surface_torque_off_bottom_knm).toBeCloseTo(0.3 * w * s * 0.1683 / 2, 6);
  });

  test('rejects a near-180 deg dogleg interval, as the engine does (#9337)', () => {
    const env = server().call('soft_string_torque_drag', {
      survey: [{ measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
        { measured_depth_m: 100, inclination_deg: 180, azimuth_deg: 0 }],
      sections: [{ ...PIPE, length_m: 100 }], ...COMMON,
    });
    expect(env.isError).toBe(true);
    expect(JSON.stringify(env.content)).toMatch(/add intermediate survey stations/);
  });

  test('section lengths that do not sum exactly leave no sliver, as the engine after digitalmodel #9339', () => {
    // 200 m + 0.2157052 m: subtracting them one by one leaves about 5e-15 m at the top.
    const env = server().call('soft_string_torque_drag', {
      survey: [{ measured_depth_m: 0, inclination_deg: 0, azimuth_deg: 0 },
        { measured_depth_m: 300, inclination_deg: 0, azimuth_deg: 0 }],
      sections: [{ ...PIPE, length_m: 200, weight_in_air_n_per_m: 730 }, { ...PIPE, length_m: 0.2157052 }],
      ...COMMON,
    });
    expect(env.isError).toBeFalsy();
    const r = env.structuredContent.result;
    const buoyed = (730 * 200 + 284.7 * 0.2157052) * BF / 1000;
    for (const k of ['hook_load_pull_out_kn', 'hook_load_run_in_kn', 'hook_load_rotate_off_bottom_kn']) {
      expect(r[k]).toBeCloseTo(buoyed, 9);
    }
  });

  test('names its engine and states its limits', () => {
    expect(tool().portedFrom).toEqual(['digitalmodel.well.drilling.torque_drag.soft_string_torque_drag']);
    const env = server().call('soft_string_torque_drag', tool().example).structuredContent;
    expect(env.validity_range.join(' ')).toMatch(/No buckling check/);
    expect(env.method.references.join(' ')).toMatch(/SPE-11380-PA/);
  });
});
