'use strict';

// Property spec for cost_escalation_factor; the format is in _helpers.js.
const { logUniform } = require('./_helpers');

module.exports = {
  cases: r => ({ amount_usd: logUniform(r, 1e3, 1e9), base_year: 2010 + Math.floor(r() * 16), target_year: 2026 }),
  scale: [{ by: { amount_usd: 2 }, expect: { amount_usd: 2, factor: 1 } }],
};
