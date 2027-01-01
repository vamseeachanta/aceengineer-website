'use strict';

// Report entries for resource_volumetrics (format in README.md).
module.exports = {
  labels: {
    area_acres: ['Reservoir area', 'A', 'acres'],
    net_pay_ft: ['Net pay', 'h', 'ft'],
    porosity: ['Porosity', 'phi', '-'],
    water_saturation: ['Water saturation', 'Sw', '-'],
    oil_fvf_rb_per_stb: ['Oil formation volume factor', 'Bo', 'rb/STB'],
    recovery_factor: ['Recovery factor', 'RF', '-'],
    draws: ['Monte Carlo draws', 'n', '-'],
    seed: ['Random seed', '—', '—'],
    oil_in_place_stb: ['Oil in place', 'OOIP', 'STB'],
    recoverable_stb: ['Recoverable oil', 'EUR', 'STB'],
    p90_stb: ['P90, equalled or exceeded with 90 % probability', 'P90', 'STB'],
    p50_stb: ['P50, equalled or exceeded with 50 % probability', 'P50', 'STB'],
    p10_stb: ['P10, equalled or exceeded with 10 % probability', 'P10', 'STB'],
    mean_stb: ['Mean of the draws', 'mean', 'STB'],
    input_distributions: ['Input distributions', '—', '—'],
    distribution_form: ['Distribution form', '—', '—'],
    given_values: ['Values given', '—', '—'],
    percentile_convention: ['Percentile convention', '—', '—'],
    reserves_classification: ['Reserves classification', '—', '—'],
  },
  plot: () => ({
    checked: () => 'Volumetric oil in place and recoverable oil with P90, P50 and P10',
    still: 'correlation between inputs, gas and condensate, chance of discovery and the PRMS category of the volume',
    limit: { none: 'No limit is an input: the tool gives volumes, not a verdict.' },
    sweep: { none: 'The inputs are ranges, so no single input is swept.' },
  }),
  answer: (i, r, n) => `Recoverable oil is ${n(r.recoverable_stb.p90_stb)} STB (P90), ${n(r.recoverable_stb.p50_stb)} STB (P50) `
    + `and ${n(r.recoverable_stb.p10_stb)} STB (P10), from oil in place of ${n(r.oil_in_place_stb.p50_stb)} STB (P50).`,
};
