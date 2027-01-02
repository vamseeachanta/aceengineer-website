'use strict';

// Property spec for nodal_analysis; the format is in _helpers.js.
const { uniform } = require('./_helpers');

module.exports = {
  // Invented oil wells with a linear PI that flow: reservoir pressure well above the static column.
  cases: r => ({
    ipr_model: 'linear',
    pr_psi: uniform(r, 4000, 8000),
    pi_bopd_psi: uniform(r, 0.5, 5),
    depth_ft: uniform(r, 4000, 9000),
    tubing_id_in: uniform(r, 2, 4),
    roughness_in: 0.0006,
    oil_api: uniform(r, 25, 45),
    gas_gravity: uniform(r, 0.6, 0.9),
    temp_f: uniform(r, 100, 220),
    watercut: uniform(r, 0, 0.6),
    gor_scf_bbl: uniform(r, 0, 800),
    whp_psi: uniform(r, 100, 600),
  }),
  // More reservoir pressure or PI gives more rate. Wellhead pressure has no direction here: at high rate and GOR the
  // engine's single average-pressure step lets a higher WHP raise the rate (digitalmodel gives the same values; the
  // tool lists it under known_limits).
  dirs: {
    pr_psi: ['+q_bopd'],
    pi_bopd_psi: ['+q_bopd'],
  },
};
