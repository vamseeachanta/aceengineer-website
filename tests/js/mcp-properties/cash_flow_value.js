'use strict';

// Property spec for cash_flow_value; the format is in _helpers.js.
const { uniform, pick } = require('./_helpers');

module.exports = {
  // An investment followed by returns: the NPV falls as the rate rises and rises with every inflow.
  cases: r => ({ cash_flows: [-uniform(r, 500, 2000), ...Array.from({ length: 6 }, () => uniform(r, 100, 600))], discount_rate_percent: uniform(r, 0, 25), period: pick(r, ['annual', 'monthly']) }),
  dirs: { discount_rate_percent: ['-npv'] },
};
