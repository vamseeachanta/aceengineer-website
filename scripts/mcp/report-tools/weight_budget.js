'use strict';

// Report entries for weight_budget (format in README.md).
module.exports = {
  labels: {
    scheme: ['Group scheme'],
    items: ['Weight items'],
    group: ['Group code'],
    item_mass_t: ['Item weight', 'm', 't'],
    vcg_m: ['Vertical centre of gravity above keel', 'VCG', 'm'],
    tcg_m: ['Transverse centre of gravity', 'TCG', 'm'],
    growth: ['Growth allowances by status'],
    estimated: ['Growth of estimated items'],
    calculated: ['Growth of calculated items'],
    weighed: ['Growth of weighed items'],
    weight_fraction: ['Weight growth fraction', 'f'],
    vcg_allowance_m: ['VCG growth allowance', 'Δz', 'm'],
    margined_weight_t: ['Weight with growth', 'W', 't'],
    bare_weight_t: ['Weight without growth', 'W_0', 't'],
    growth_t: ['Weight growth', 'ΔW', 't'],
    bare_vcg_m: ['VCG without growth', 'VCG_0', 'm'],
    bare_lcg_m: ['LCG without growth', 'LCG_0', 'm'],
    bare_tcg_m: ['TCG without growth', 'TCG_0', 'm'],
    item_count: ['Items', 'n', 'items'],
    groups: ['Groups'],
    group_name: ['Group name'],
    count: ['Items in group', 'n', 'items'],
    bare_t: ['Group weight without growth', 'W_0', 't'],
    margined_t: ['Group weight with growth', 'W', 't'],
    share_of_total: ['Share of the total weight', 's'],
    displacement_margin_t: ['Margin to the displacement', 'Δ - W', 't'],
    displacement_margin_fraction: ['Margin to the displacement, fraction', '(Δ - W)/Δ'],
    semisub_stability_arguments: ['Arguments for semisub_stability'],
  },
  plot: ({ q }) => ({
    checked: i => `Weight budget of ${i.items.length} items in ${i.scheme} groups${i.displacement_t ? ` against ${q(i, 'displacement_t')}` : ''}`,
    checks: ['the completeness of the item list', 'the growth allowances', 'the ballast', 'the variable load'],
    limit: [{
      name: 'Weight with growth', value: (i, r) => r.margined_weight_t, limitName: 'displacement', limit: i => i.displacement_t || null, unit: 't',
    }],
    sweep: { input: 'displacement_t', span: [0.8, 1.2], y: 'displacement_margin_t' },
  }),
  answer: (i, r, n) => `The weight with growth is ${n(r.margined_weight_t)} t at VCG ${n(r.vcg_m)} m and LCG ${n(r.lcg_m)} m`
    + `${r.displacement_margin_t === undefined ? '' : `, ${n(r.displacement_margin_t)} t below the displacement`}.`,
};
