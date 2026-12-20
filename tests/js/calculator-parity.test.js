/**
 * Calculator parity (PRO-100): the same case through a calculator page's engine,
 * its MCP tool and the digitalmodel function the tool ports. Cases come from a
 * fixed seed (scripts/calculator-parity/cases.js); digitalmodel values from
 * scripts/calculator-parity/generate.py. Full values first, then the value as
 * the page displays it. Intended differences are asserted as differences.
 */
const path = require('path');
const { buildCases, SEED } = require('../../scripts/calculator-parity/cases');
const cases = require('../../scripts/calculator-parity/cases.json');
const fixture = require('../parity/calculator-parity.json');
const { server } = require('./mcp-tools/_helpers');
const wall = require('../../assets/js/wall-thickness-engine');
const obs = require('../../assets/js/obs-calculator-engine');
const sn = require('../../assets/js/dnv-c203-sn-engine');
const decline = require('../../assets/js/decline-curve-engine');

const REL = 1e-12;
const close = (a, b, rel = REL) => Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b), 1e-300);
const tool = (() => {
  const s = server();
  return (name, args) => {
    const result = s.call(name, args);
    if (result.isError) throw new Error(`${name}: ${JSON.stringify(result.content)}`);
    return result.structuredContent.result;
  };
})();
const dm = fixture.values;

describe('calculator parity cases', () => {
  test('the cases are the fixed-seed cases and digitalmodel values come from its main branch', () => {
    expect(cases.seed).toBe(SEED);
    expect(JSON.parse(JSON.stringify(buildCases()))).toEqual(cases);
    expect(fixture.seed).toBe(SEED);
    expect(fixture.digitalmodel.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(fixture.digitalmodel.commit_is_origin_main).toBe(true);
    for (const name of ['wall', 'collapse', 'obs', 'sn', 'decline']) {
      expect(cases[name].length).toBeGreaterThanOrEqual(20);
      expect(dm[name]).toHaveLength(cases[name].length);
    }
  });
});

describe('wall thickness page and pipe_wall_thickness (ASME B31.4, joint factor 1)', () => {
  test.each(cases.wall.map((c, i) => [i, c]))('case %i: minimum wall', (i, c) => {
    const page = wall.minWallThickness(c.D, c.SMYS, c.P_internal, 0, c.CA, c.F).t_min;
    const mcp = tool('pipe_wall_thickness', {
      design_pressure_mpa: c.P_internal, outside_diameter_mm: c.D * 1000, corrosion_allowance_mm: c.CA * 1000,
      mill_undertolerance_fraction: 0, smys_mpa: c.SMYS, b31_4: { design_factor: c.F, joint_factor: 1 },
    }).codes.find(x => x.code === 'ASME B31.4').nominal_thickness_mm / 1000;
    const python = dm.wall[i].nominal_thickness_m;
    expect(close(page, mcp, 1e-12)).toBe(true);
    expect(close(page, python, 1e-12)).toBe(true);
    // Displayed as (t_min * 1000).toFixed(2) mm on the page.
    expect((page * 1000).toFixed(2)).toBe((python * 1000).toFixed(2));
  });

  test('with external pressure the page credits it and the tool does not (stated on the page)', () => {
    const c = cases.wall[0];
    const pe = 5;
    const page = wall.minWallThickness(c.D, c.SMYS, c.P_internal, pe, c.CA, c.F);
    const full = wall.minWallThickness(c.D, c.SMYS, c.P_internal, 0, c.CA, c.F);
    expect(page.t_min_net / full.t_min_net).toBeCloseTo(1 - pe / c.P_internal, 12);
  });
});

describe('wall thickness page elastic collapse and pipe_collapse', () => {
  test.each(cases.collapse.map((c, i) => [i, c]))('case %i: elastic collapse pressure', (i, c) => {
    const page = wall.collapseCheck(c.D, c.t, 1, c.SMYS, c.E, c.nu).P_collapse;
    const mcp = tool('pipe_collapse', {
      outside_diameter_m: c.D, wall_thickness_m: c.t, smys_mpa: c.SMYS, youngs_modulus_mpa: c.E, poisson_ratio: c.nu,
    });
    expect(close(page, mcp.elastic_collapse_pressure_mpa)).toBe(true);
    expect(close(page, dm.collapse[i].elastic_collapse_pressure_mpa)).toBe(true);
    expect(page.toFixed(2)).toBe(dm.collapse[i].elastic_collapse_pressure_mpa.toFixed(2));
    // The page labels its value elastic and not the code resistance: the
    // API RP 1111 collapse pressure of the tool and digitalmodel is lower.
    expect(close(mcp.collapse_pressure_mpa, dm.collapse[i].collapse_pressure_mpa, 1e-9)).toBe(true);
    expect(mcp.collapse_pressure_mpa).toBeLessThan(page);
  });
});

describe('on-bottom stability page and stability_weight (gamma = 1)', () => {
  test.each(cases.obs.map((c, i) => [i, c]))('case %i: utilisation and verdict', (i, c) => {
    const page = obs.absoluteStabilityCheck(c.W_s, c.F_H, c.F_L, c.mu);
    const mcp = tool('stability_weight', {
      submerged_weight_n_per_m: c.W_s, horizontal_peak_n_per_m: c.F_H, lift_peak_n_per_m: c.F_L,
      mu_soil: c.mu, gamma_sc: 1,
    });
    const python = dm.obs[i];
    expect(close(page.lateral_utilisation, mcp.lateral_utilisation)).toBe(true);
    expect(close(page.lateral_utilisation, python.lateral_utilisation)).toBe(true);
    expect(close(page.vertical_utilisation, python.vertical_utilisation)).toBe(true);
    expect(page.is_stable).toBe(python.is_stable);
    // Displayed as (utilisation * 100).toFixed(1) %.
    expect((page.utilisation * 100).toFixed(1)).toBe((python.lateral_utilisation * 100).toFixed(1));
  });
});

describe('fatigue life page (DNV-RP-C203 2011) and sn_fatigue_life', () => {
  // Documented difference (stated on the page): the tool applies no B1 cap, the
  // page caps lives below 1e5 cycles at the B1 curve. Below 1e4 allowable cycles
  // the page and the tool both give the number with a warning and no PASS
  // (PRO-141). On both segments the page, the tool and digitalmodel use the table
  // values: log a1 above the knee stress, log a2 below it (PRO-131).
  const run = c => {
    const s = server().call('sn_fatigue_life', {
      detail_class: c.cls, environment: c.env, thickness_mm: c.t_mm,
      stress_histogram: [{ stress_range_mpa: c.S, cycles: 1000 }],
      design_life_years: 20, histogram_period_years: 1, allowable_damage: 1,
    });
    return s.isError ? null : { ...s.structuredContent.result.bins[0], pass_fail: s.structuredContent.result.pass_fail, warnings: s.structuredContent.warnings };
  };

  test.each(cases.sn.map((c, i) => [i, c]))('case %i: allowable cycles', (i, c) => {
    const factor = sn.thicknessCorrection(c.cls, c.t_mm).factor;
    const page = sn.allowableCycles(c.cls, c.env, c.S * factor);
    const bin = run(c);
    const python = dm.sn[i];
    expect(close(c.S * factor, python.corrected_stress_range_mpa, 1e-12)).toBe(true);
    expect(bin).not.toBeNull();
    // Below 1e4 cycles: the same curve formula, a warning on both and no PASS (PRO-141).
    expect(page.below_curve_range).toBe(bin.allowable_cycles < 1e4);
    if (bin.allowable_cycles < 1e4) {
      expect(bin.pass_fail).toBe('OUTSIDE_CURVE_RANGE');
      expect(bin.warnings.join(' ')).toMatch(/fewer than 1e4 allowable cycles/);
    } else {
      expect(bin.pass_fail).not.toBe('OUTSIDE_CURVE_RANGE');
    }
    expect(close(c.S * factor, bin.thickness_corrected_stress_range_mpa, 1e-12)).toBe(true);
    expect(close(bin.allowable_cycles, python.allowable_cycles, 1e-9)).toBe(true);
    if (page.capped) {
      expect(page.N).toBeLessThanOrEqual(bin.allowable_cycles);
    } else {
      expect(close(page.N, bin.allowable_cycles, 1e-9)).toBe(true);
      expect(page.N.toPrecision(3)).toBe(python.allowable_cycles.toPrecision(3));
    }
  });

  test('the page and the tool give the same second segment in every class (PRO-131)', () => {
    for (const env of ['air', 'seawater_cp']) {
      for (const cls of ['B1', 'B2', 'C', 'C1', 'C2', 'D', 'E', 'F', 'F1', 'F3', 'G', 'W1', 'W2', 'W3']) {
        const p = sn.curveParams(cls, env);
        const below = 0.9 * 10 ** ((p.log_a1 - Math.log10(p.knee_cycles)) / p.m1);
        const bin = run({ cls, env, t_mm: 25, S: below });
        const page = sn.allowableCycles(cls, env, below);
        expect(page.segment).toBe(2);
        expect(close(page.N, bin.allowable_cycles, 1e-12)).toBe(true);
      }
    }
  });
});

describe('decline page rate and digitalmodel monthly_rate (ported by decline_and_eur)', () => {
  test.each(cases.decline.map((c, i) => [i, c]))('case %i: rate at a month', (i, c) => {
    const page = decline.rateAtTime(c.qi, c.Di, c.b, c.month / 12);
    expect(close(page, dm.decline[i].rate, 1e-12)).toBe(true);
  });

  test('per-day rates use 365.25 days per year, as the tool and digitalmodel do', () => {
    expect(decline.DAYS_PER_YEAR).toBe(365.25);
    const toolSource = require('fs').readFileSync(path.join(__dirname, '..', '..', 'mcp-server', 'tools', 'decline-eur.js'), 'utf8');
    expect(toolSource).toMatch(/const DAYS_PER_YEAR = 365\.25;/);
  });
});
