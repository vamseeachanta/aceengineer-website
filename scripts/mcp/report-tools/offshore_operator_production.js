'use strict';

// Report entries for offshore_operator_production (format in README.md).
module.exports = {
  labels: {
    year: ['Year', '—', '—'],
    operator: ['Operator as the regulator lists it', '—', '—'],
    top_n: ['Operators returned, at most', 'N', '—'],
    boe_rule: ['Gas to boe rule', '—', '—'],
    operators: ['Operators by rank', '—', '—'],
    liquids_kbd: ['Liquids', 'Q_l', 'kb/d'],
    gas_mmcfd: ['Gas', 'Q_g', 'MMcf/d'],
    gas_kboed: ['Gas as oil equivalent', 'Q_g,oe', 'kboe/d'],
    total_kboed: ['Total', 'Q_t', 'kboe/d'],
    share_of_region_pct: ['Share of the region total', 's', '%'],
    n_operators_listed: ['Operators listed', 'n', '—'],
    all_other_operators: ['All other operators', '—', '—'],
    region_total: ['Published region total', '—', '—'],
    region_total_note: ['Region total note', '—', '—'],
    source_locator: ['Locator in the source file', '—', '—'],
    terms: ['Reuse terms', '—', '—'],
    required_attribution: ['Attribution the licence requires', '—', '—'],
  },
  plot: () => ({
    checked: i => `published ${i.region} operator volumes for ${i.year}`,
    still: 'equity shares and parent-company grouping, which the regulators do not publish in these files',
    limit: { none: 'No limit is an input: the tool reports published volumes, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool reads published values.' },
  }),
  primary: 'operators',
  answer: (i, r) => `${r.region} ${r.year}: ${r.operators[0].operator} ranks ${r.operators[0].rank} with `
    + `${r.operators[0].total_kboed} kboe/d, ${r.operators[0].share_of_region_pct} % of ${r.region_total.total_kboed} kboe/d.`,
};
