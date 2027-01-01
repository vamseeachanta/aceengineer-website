'use strict';

// Refused inputs and overflow fields for gas_well_flowing_bhp (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['a heavy gas at a cold wellhead (Tpr below 0.92)', a => { a.gas_sg = 1.5; a.wht_f = 100; }, /wht_f: Brill-Beggs z needs Tpr > 0\.92/],
    ['a heavy gas with a cold bottom (Tpr below 0.92 at bht_f)', a => { a.gas_sg = 1.2; a.bht_f = 20; }, /bht_f: Brill-Beggs z needs Tpr > 0\.92, got 0\.8889/],
    ['a negative Brill-Beggs z at the wellhead', a => { a.gas_sg = 1.2; a.wht_f = 37; a.whp_psia = 800; }, /Brill-Beggs z is not positive \(-0\.2248\)/],
    ['a hot, deep well without a positive-z root', a => { a.gas_sg = 0.56; a.bht_f = 470; a.whp_psia = 7000; a.md_ft = 18000; }, /No positive-z root.*Cullender-Smith.*bht_f.*whp_psia/],
    ['no bracketed pressure root at the maximum rate', a => { a.rate_mmscfd = 500; }, /pressure bracket.*Check whp_psia.*rate_mmscfd/],
    ['a horizontal well', a => { a.inclination_deg = 90; }, /inclination_deg: must be less than 90/],
    ['a negative rate', a => { a.rate_mmscfd = -1; }, /rate_mmscfd: must be at least 0/],
    ['roughness as an absolute length', a => { a.rel_roughness = 0.6; }, /rel_roughness: must be less than 0\.5/],
    ['no wellhead pressure', a => { delete a.whp_psia; }, /whp_psia: field required/],
    ['depth as text', a => { a.md_ft = 'about 8000'; }, /md_ft: must be a number/],
    ['depth above range', a => { a.md_ft = SENTINEL; }, /md_ft: must be at most 40000/],
    ['a degrees-per-radian factor is not offered', a => { a.degrees_per_radian = 57.3; }, /unknown field/],
  ],
  overflowFields: ['whp_psia', 'rate_mmscfd'],
};
