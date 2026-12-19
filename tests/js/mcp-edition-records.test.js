/**
 * Issue #374: one reference case per tool whose edition is established, worked by hand from the clause.
 * The expected numbers were calculated outside the tool. The working is in review_basis of
 * tests/js/fixtures/mcp-golden/<tool>.json.
 */
const { TOOLS } = require('../../mcp-server/server');
const { review_basis: records } = require('./fixtures/mcp-golden');

const X65 = { outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16 };
const CASES = [
  ['pipe_burst', { ...X65, smts_mpa: 530.9 }, { burst_pressure_mpa: 35.965 }],
  ['pipe_burst', { ...X65, wall_thickness_m: 0.0254, smts_mpa: 530.9 }, { burst_pressure_mpa: 75.17 }],
  ['pipe_collapse', { ...X65, youngs_modulus_mpa: 207000, poisson_ratio: 0.3, manufacturing: 'seamless', water_depth_m: 1000 },
    { yield_pressure_mpa: 35.150, elastic_collapse_pressure_mpa: 27.437, collapse_pressure_mpa: 21.628, utilisation: 0.664 }],
  ['propagating_buckle', X65, { propagating_buckle_pressure_mpa: 4.528, transition_water_depth_m: 450.3 }],
  ['corrosion_capacity',
    { outside_diameter_in: 30, wall_thickness_in: 0.375, defect_depth_in: 0.15, defect_length_in: 8, smts_psi: 66700 },
    { Q: 1.6624, intact_pressure_psi: 1688.6, capacity_pressure_psi: 1334.2 }],
  ['stability_weight',
    { submerged_weight_n_per_m: 600, horizontal_peak_n_per_m: 200, lift_peak_n_per_m: 100, mu_soil: 0.5, gamma_sc: 1.25 },
    { lateral_utilisation: 1.0417, vertical_utilisation: 0.2083, required_weight_n_per_m: 625 }],
  ['submerged_pipe_weight',
    { outside_diameter_m: 0.5, wall_thickness_m: 0.02, steel_density_kg_m3: 7800, coating_density_kg_m3: 2400,
      coating_thickness_m: 0.05, contents_density_kg_m3: 800, water_density_kg_m3: 1000 },
    { submerged_weight_n_per_m: 2872.3 }],
  ['pipe_pressure_containment_dnv',
    { outside_diameter_m: 0.3239, wall_thickness_m: 0.01905, smys_mpa: 448, smts_mpa: 531, safety_class: 'normal',
      fabrication_tolerance_pct: 12.5, corrosion_allowance_m: 0.003 },
    { t1_m: 0.01366875, f_cb_mpa: 430.08, burst_resistance_mpa: 43.76, maop_mpa: 30.40 }],
];

test.each(CASES)('%s gives the hand-worked reference case', (name, args, expected) => {
  const { result } = TOOLS.find(t => t.name === name).compute(args);
  for (const [key, value] of Object.entries(expected)) {
    expect([key, Math.abs(result[key] / value - 1) < 3e-4]).toEqual([key, true]);
  }
});

test('cathodic_protection_anode_design gives the hand-worked reference case', () => {
  const tool = TOOLS.find(t => t.name === 'cathodic_protection_anode_design');
  const { result } = tool.compute(tool.example);
  expect(result.number_of_anodes_by_case).toEqual({ mass: 487, initial_current: 506, final_current: 475 });
  expect(result.one_anode.initial_resistance_ohm).toBeCloseTo(0.07899, 4);
  expect(result.one_anode.final_resistance_ohm).toBeCloseTo(0.11412, 4);
});

test('each record states the date, the clause and a hand check', () => {
  for (const name of new Set([...CASES.map(c => c[0]), 'cathodic_protection_anode_design'])) {
    expect([name, /Issue #374 \(19 Dec 2026\): .*\bread in .*Hand check/s.test(records[name])]).toEqual([name, true]);
  }
});
