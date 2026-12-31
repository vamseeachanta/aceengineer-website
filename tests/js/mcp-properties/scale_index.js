'use strict';

// Property spec for scale_index; the format is in _helpers.js.
const { uniform, logUniform } = require('./_helpers');

module.exports = {
  // Invented produced waters: 100-150,000 mg/L NaCl, Ca, Ba, Sr, SO4 and HCO3 over their usual spans, 2-30 % CO2
  // in the gas, 80-300 degF and 100-10,000 psia.
  cases: r => {
    const na = logUniform(r, 100, 60000);
    return {
      temperature_f: uniform(r, 80, 300),
      pressure_psia: logUniform(r, 100, 10000),
      na_mg_l: na,
      cl_mg_l: na * 1.54,
      ca_mg_l: logUniform(r, 10, 20000),
      ba_mg_l: logUniform(r, 0.1, 500),
      sr_mg_l: logUniform(r, 1, 2000),
      so4_mg_l: logUniform(r, 1, 3000),
      hco3_mg_l: logUniform(r, 20, 2000),
      co2_mole_fraction_gas: uniform(r, 0.02, 0.3),
    };
  },
  // More calcium raises the calcium IAP and the ionic strength.
  dirs: {
    ca_mg_l: ['+ionic_strength_mol_l'],
    so4_mg_l: ['+ionic_strength_mol_l'],
  },
  scale: [],
};
