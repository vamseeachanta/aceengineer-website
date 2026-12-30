'use strict';

// Property spec for decline_and_eur; the format is in _helpers.js.
const { uniform, logUniform, pick, close } = require('./_helpers');

module.exports = {
  cases: r => {
    const q0 = logUniform(r, 100, 20000);
    const d = uniform(r, 0.005, 0.08);
    const model = pick(r, ['exponential', 'harmonic']);
    return { first_month: '2020-01', monthly_oil_rate_bopd: Array.from({ length: 12 + Math.floor(r() * 24) }, (_, i) => +(q0 * Math.exp(-d * i) * uniform(r, 0.97, 1.03)).toFixed(3)), model, economic_limit_bopd: q0 * uniform(r, 0.005, 0.2), max_forecast_months: 600 };
  },
  dirs: { economic_limit_bopd: ['-eur_bbl', '-remaining_bbl'] },
  paths: [
    args => ({ args: { ...args, monthly_oil_rate_bopd: args.monthly_oil_rate_bopd.map(q => q * 2), economic_limit_bopd: args.economic_limit_bopd * 2 }, check: (a, b) => close(b.eur_bbl, 2 * a.eur_bbl, 1e-6) }),
  ],
};
