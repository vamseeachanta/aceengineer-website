'use strict';

// Report entries for energy_tech_screen (format in README.md). capex_usd_per_kw, life_years and lcoe_usd_per_mwh
// use the shared entries.
module.exports = {
  labels: {
    technology: ['Technology', '—', '—'],
    capacity_factor: ['Capacity factor', 'CF', '—'],
    fixed_om_usd_per_kw_yr: ['Fixed operating cost', 'FOM', 'USD/kW-yr'],
    variable_om_usd_per_mwh: ['Variable operating cost', 'VOM', 'USD/MWh'],
    fuel_usd_per_mwh: ['Fuel cost', 'F', 'USD/MWh'],
    wacc: ['Real weighted average cost of capital', 'i', '—'],
    trl: ['Technology readiness level', 'TRL', '—'],
    cost_basis: ['Cost source', '—', '—'],
    capacity_factor_range: ['Capacity factor sensitivity, low and high', 'CF range', '—'],
    wacc_range: ['Cost of capital sensitivity, low and high', 'i range', '—'],
    capital_recovery_factor: ['Capital recovery factor', 'CRF', '1/yr'],
    annual_energy_mwh_per_kw: ['Annual energy per kW of capacity', 'E', 'MWh/kW-yr'],
    components_usd_per_mwh: ['Parts of the levelised cost', '—', 'USD/MWh'],
    capital: ['Capital part', 'CRF capex / E', 'USD/MWh'],
    fixed_om: ['Fixed operating part', 'FOM / E', 'USD/MWh'],
    variable_om: ['Variable operating part', 'VOM', 'USD/MWh'],
    fuel: ['Fuel part', 'F', 'USD/MWh'],
    sensitivity: ['Sensitivity rows', '—', '—'],
    lcoe_band_usd_per_mwh: ['Levelised cost band over the rows', 'LCOE band', 'USD/MWh'],
    trl_risk_note: ['Readiness note', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Levelised cost of ${i.technology} at a capacity factor of ${q(i, 'capacity_factor')}`,
    still: 'the cost source and its date, degradation, tax, inflation, grid charges and end-of-life cost',
    limit: { none: 'No cost target is an input: the tool reports the levelised cost, it does not judge it.' },
    sweep: { input: 'capex_usd_per_kw', span: [0.5, 1.5], y: 'lcoe_usd_per_mwh' },
  }),
  answer: (i, r, n) => `Levelised cost of energy is ${n(r.lcoe_usd_per_mwh)} USD/MWh at a capital recovery factor of `
    + `${n(r.capital_recovery_factor)} and ${n(r.annual_energy_mwh_per_kw)} MWh per kW a year; the band over the sensitivity `
    + `rows is ${n(r.lcoe_band_usd_per_mwh.low)} to ${n(r.lcoe_band_usd_per_mwh.high)} USD/MWh.`,
};
