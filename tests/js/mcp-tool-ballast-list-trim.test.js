'use strict';

// ballast_list_trim: hand arithmetic on a box barge (independent of the golden cases).
// Box barge L 100 m, B 20 m, T 5 m, rho 1.025 t/m3 (assumed inputs, as digitalmodel
// tests/process_piping/test_floater_list_trim_7720.py).
const tool = require('../../mcp-server/tools/ballast-list-trim');
const { RefusedInput } = require('../../mcp-server/tools/common');

const L = 100, B = 20, T = 5, RHO = 1.025, KG = 6;
const DISP = L * B * T * RHO;
const KM = T / 2 + B ** 2 / (12 * T);
const MCT = DISP * (T / 2 + L ** 2 / (12 * T) - KG) / L;
const TPM = RHO * L * B;
const H = { displacement_t: DISP, kg_m: KG, tcg_m: 0, km_t_m: KM, lcf_m: 50, mct_t_m_per_m: MCT, tonnes_per_m_immersion: TPM, lbp_m: L };
const TANK = { tank: 'fwd stbd', capacity_m3: 200, density_t_m3: RHO, cx_m: 80, cy_m: 5, cz_m: 2 };

const close = (a, b, rel = 1e-12) => expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.max(Math.abs(a), Math.abs(b)));

describe('ballast_list_trim', () => {
  test('direct calls refuse non-numeric entries in every numeric field', () => {
    const tank = { ...TANK, i_t_m4: 0, i_l_m4: 0 };
    const args = { hydrostatics: H, tanks: [tank], fill_fractions: [1] };
    for (const value of [true, false, null, NaN, Infinity, '1', 'bad', new Date(0), { real: 1 }, [1]]) {
      for (const key of Object.keys(H)) {
        expect(() => tool.compute({ ...args, hydrostatics: { ...H, [key]: value } })).toThrow(RefusedInput);
      }
      for (const key of Object.keys(tank).filter(k => k !== 'tank')) {
        expect(() => tool.compute({ ...args, tanks: [{ ...tank, [key]: value }] })).toThrow(RefusedInput);
      }
      expect(() => tool.compute({ ...args, fill_fractions: [value] })).toThrow(RefusedInput);
    }
  });

  test('direct calls refuse a missing centroid column across all tanks', () => {
    const { cz_m, ...partial } = TANK;
    expect(() => tool.compute({ ...tool.example, tanks: [partial, partial] })).toThrow(/cz_m: field required/);
  });

  test('full fill snaps through four ulps and refuses the next larger value', () => {
    const step = Number.EPSILON;
    const result = tool.compute({ ...tool.example, fill_fractions: [1 + 4 * step] }).result;
    expect(result.steps[0].fill_fraction).toBe(1);
    expect(() => tool.compute({ ...tool.example, fill_fractions: [1 + 5 * step] })).toThrow(/fill_fractions/);
  });

  test('a five-ulp GM just below a power of two remains positive', () => {
    // Immediately below 8 the spacing is 2^(2 - 52), half the spacing at 8.
    const spacing = 2 ** -50;
    const hydrostatics = { ...H, displacement_t: 1024, km_t_m: 8 - spacing, kg_m: 8 - 6 * spacing };
    const { steps } = tool.compute({ hydrostatics, tanks: [TANK], fill_fractions: [0] }).result;
    expect(steps[0].gm_t_m).toBe(5 * spacing);
  });

  test('full tank matches the small-weight arithmetic', () => {
    const s = tool.compute({ hydrostatics: H, tanks: [TANK], fill_fractions: [1] }).result.steps[0];
    const w = 200 * RHO;
    const d1 = DISP + w;
    const gm = KM - (DISP * KG + w * 2) / d1;
    const trim = -w * 30 / MCT;
    close(s.gm_t_m, gm);
    close(s.list_deg, Math.atan(w * 5 / d1 / gm) * 180 / Math.PI);
    close(s.trim_change_m, trim);
    close(s.sinkage_m, w / TPM);
    close(s.draft_change_fwd_m, w / TPM - trim * 50 / L);
    expect(s.trim_change_m).toBeCloseTo(-0.36772, 4);
    expect(s.list_deg).toBeCloseTo(1.7305, 3);
  });

  test('free surface applies only at a part-filled step', () => {
    const tank = { ...TANK, i_t_m4: 1000, i_l_m4: 5000 };
    const [empty, half, full] = tool.compute({ hydrostatics: H, tanks: [tank], fill_fractions: [0, 0.5, 1] }).result.steps;
    expect(empty.free_surface_correction_m).toBe(0);
    expect(full.free_surface_correction_m).toBe(0);
    close(half.free_surface_correction_m, RHO * 1000 / (DISP + 100 * RHO));
    close(half.mct_effective_t_m_per_m, MCT - RHO * 5000 / L);
  });

  test('GM <= 0 leaves the list not established', () => {
    const r = tool.compute({ hydrostatics: { ...H, kg_m: 8.9 }, tanks: [{ ...TANK, cz_m: 12, i_t_m4: 3000 }], fill_fractions: [0.5] });
    expect(r.result.steps[0].list_deg).toBeNull();
    expect(r.result.steps[0].list_status).toBe('not established');
    expect(r.warnings).toContain('GM <= 0 at one or more fill steps');
  });
});
