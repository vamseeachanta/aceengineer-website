'use strict';

// Refused inputs and overflow fields for nodal_analysis (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['an unknown inflow model', a => { a.ipr_model = 'composite'; }, /ipr_model/],
    ['a linear IPR without a PI', a => { delete a.pi_bopd_psi; }, /pi_bopd_psi: field required for the linear IPR/],
    ['a Vogel qmax on a linear IPR', a => { a.qmax_bopd = 1000; }, /qmax_bopd: not an input of the linear IPR/],
    ['a water cut above one', a => { a.watercut = 1.2; }, /watercut: must be at most 1/],
    ['a test quality above 100', a => { a.test_quality_score = 120; }, /test_quality_score: must be at most 100/],
    ['a negative GOR', a => { a.gor_scf_bbl = -1; }, /gor_scf_bbl: must be at least 0/],
    ['no wellhead pressure', a => { delete a.whp_psi; }, /whp_psi: field required/],
    ['depth as text', a => { a.depth_ft = 'about 8000'; }, /depth_ft: must be a number/],
    ['depth above range', a => { a.depth_ft = SENTINEL; }, /depth_ft: must be at most 40000/],
    ['a correlation name is not offered', a => { a.correlation = 'beggs_brill'; }, /unknown field/],
  ],
  overflowFields: ['pr_psi', 'pi_bopd_psi'],
};
