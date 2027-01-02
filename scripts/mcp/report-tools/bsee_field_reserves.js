'use strict';

// Report entries for bsee_field_reserves (format in README.md).
module.exports = {
  labels: {
    field: ['Field name', '—', '—'],
    field_code: ['BOEM field name code', '—', '—'],
    field_name: ['Field name (the BOEM code; the history gives no text name)', '—', '—'],
    discovery_year: ['Discovery year', '—', '—'],
    field_class: ['BOEM field class', '—', '—'],
    as_of_year: ['Estimate as of December 31 of', '—', '—'],
    original_oil_mmbbl: ['Original oil reserves', 'N_o', 'MMbbl'],
    original_gas_bcf: ['Original gas reserves', 'G_o', 'Bcf'],
    remaining_oil_mmbbl: ['Remaining oil reserves', 'N_r', 'MMbbl'],
    remaining_gas_bcf: ['Remaining gas reserves', 'G_r', 'Bcf'],
    history: ['Estimates by year (source units)', '—', '—'],
    year: ['Year', '—', '—'],
    original_oil_bbl: ['Original oil reserves', 'N_o', 'bbl'],
    original_gas_mcf: ['Original gas reserves', 'G_o', 'Mcf'],
    original_boe_bbl: ['Original reserves, oil equivalent', 'BOE_o', 'bbl'],
    cumulative_oil_bbl: ['Cumulative oil', 'N_p', 'bbl'],
    cumulative_gas_mcf: ['Cumulative gas', 'G_p', 'Mcf'],
    cumulative_boe_bbl: ['Cumulative oil equivalent', 'BOE_p', 'bbl'],
    remaining_oil_bbl: ['Remaining oil reserves', 'N_r', 'bbl'],
    remaining_gas_mcf: ['Remaining gas reserves', 'G_r', 'Mcf'],
    remaining_boe_bbl: ['Remaining reserves, oil equivalent', 'BOE_r', 'bbl'],
    notes: ['Notes', '—', '—'],
    member: ['File in the archive', '—', '—'],
    sheet: ['Sheet in the workbook', '—', '—'],
    member_modified: ['File date in the archive', '—', '—'],
    archive_sha256: ['Archive checksum', '—', '—'],
    terms_url: ['BOEM terms', '—', '—'],
  },
  plot: () => ({
    checked: i => `the BOEM reserve history of field ${i.field}`,
    still: 'the operator\'s own reserves statement and the latest BOEM vintage before any decision',
    limit: { none: 'No limit is an input: the tool reports published estimates, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool reads published values.' },
  }),
  primary: 'remaining_oil_mmbbl',
  answer: (i, r, n) => `BOEM field ${r.field_code}, as of 31 December ${r.as_of_year}: original oil ${n(r.original_oil_mmbbl)} MMbbl and gas `
    + `${n(r.original_gas_bcf)} Bcf; remaining oil ${n(r.remaining_oil_mmbbl)} MMbbl and gas ${n(r.remaining_gas_bcf)} Bcf.`,
};
