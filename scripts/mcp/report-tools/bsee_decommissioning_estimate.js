'use strict';

// Report entries for bsee_decommissioning_estimate (format in README.md).
module.exports = {
  labels: {
    asset_class: ['Asset class', '—', '—'],
    scope: ['Scope', '—', '—'],
    percentile: ['Percentile', '—', '—'],
    usd_mm: ['Decommissioning cost estimate', 'C', 'USD million'],
    P50: ['P50 estimate', 'C_50', 'USD million'],
    P70: ['P70 estimate', 'C_70', 'USD million'],
    P90: ['P90 estimate', 'C_90', 'USD million'],
    deterministic_usd_mm: ['Deterministic part (DTR_COST)', 'C_d', 'USD million'],
    asset_count: ['Assets counted', 'n', '—'],
    block_water_depth_m: ['Block water depth (maximum)', 'd', 'm'],
    structure_type: ['Structure type', '—', '—'],
    pipeline_km: ['Pipeline length', 'L', 'km'],
    field_codes: ['Field codes on the lease', '—', '—'],
    bsee_columns: ['BSEE table and columns', '—', '—'],
    notes: ['Notes', '—', '—'],
    archive_sha256: ['Archive checksum', '—', '—'],
    table_sha256: ['Table checksum', '—', '—'],
    query_rules: ['BSEE query rules', '—', '—'],
    terms_url: ['BSEE terms', '—', '—'],
  },
  plot: () => ({
    checked: i => `the BSEE decommissioning cost estimates of ${i.lease ? `lease ${i.lease}` : `field ${i.field}`}`,
    still: 'the operator\'s own decommissioning estimate and the current BSEE release before any decision',
    limit: { none: 'No limit is an input: the tool reports published estimates, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool reads published values.' },
  }),
  primary: 'groups',
  answer: (i, r, n) => `BSEE decommissioning estimates for ${r.leases.join(', ')}: `
    + r.groups.map(g => `${g.lease} ${g.asset_class} ${g.scope} ${Object.entries(g.usd_mm).map(([p, v]) => `${p} ${n(v)}`).join(', ')} USD million`).join('; ')
    + '.',
};
