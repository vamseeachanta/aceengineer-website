'use strict';

// Property spec for gas_well_flowing_bhp; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented dry-gas wells: sg 0.6-0.8, 2-3.5 in tubing, 4000-14000 ft, warm enough for Brill-Beggs (Tpr > 0.92).
  cases: r => {
    const wht = uniform(r, 80, 140);
    return {
      gas_sg: uniform(r, 0.6, 0.8),
      tubing_id_in: uniform(r, 2, 3.5),
      rel_roughness: uniform(r, 0.0003, 0.001),
      md_ft: uniform(r, 4000, 14000),
      inclination_deg: uniform(r, 0, 30),
      whp_psia: uniform(r, 500, 3000),
      wht_f: wht,
      bht_f: wht + uniform(r, 40, 160),
      rate_mmscfd: uniform(r, 0.5, 8),
    };
  },
  // A higher wellhead pressure or a deeper well raises the bottom-hole pressure of both methods.
  dirs: {
    whp_psia: ['+pwf_atz_psia', '+pwf_cs_psia'],
    md_ft: ['+pwf_atz_psia', '+pwf_cs_psia'],
  },
};
