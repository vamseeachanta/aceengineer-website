'use strict';

// Property spec for cathodic_protection_anode_design; the format is in _helpers.js.
const { TOOLS, uniform, logUniform } = require('./_helpers');

module.exports = {
  cases: r => {
    const ex = TOOLS.find(t => t.name === 'cathodic_protection_anode_design').example;
    const f = [uniform(r, 0.02, 0.5), uniform(r, 0.02, 0.5), uniform(r, 0.02, 0.5)].sort((a, b) => a - b);
    return { ...ex, surface_area_m2: logUniform(r, 100, 20000), initial_coating_breakdown_factor: f[0], mean_coating_breakdown_factor: f[1], final_coating_breakdown_factor: f[2], design_life_years: uniform(r, 5, 40), seawater_resistivity_ohm_m: uniform(r, 0.2, 1.5) };
  },
  dirs: {
    surface_area_m2: ['+number_of_anodes', '+required_total_net_anode_mass_kg'],
    design_life_years: ['+required_total_net_anode_mass_kg', '+number_of_anodes'],
    mean_current_density_ma_m2: ['+required_total_net_anode_mass_kg'],
    seawater_resistivity_ohm_m: ['+number_of_anodes'],
    anode_utilisation_factor: ['-required_total_net_anode_mass_kg'],
  },
  // The tool rounds the mass to 0.01 kg.
  scale: [{ by: { surface_area_m2: 2 }, expect: { required_total_net_anode_mass_kg: 2 }, abs: 0.02 }],
};
