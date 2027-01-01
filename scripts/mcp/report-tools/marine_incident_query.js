'use strict';

// Report entries for marine_incident_query (format in README.md).
module.exports = {
  labels: {
    start_year: ['First year', '—', '—'],
    end_year: ['Last year', '—', '—'],
    occurrence_count: ['Matching occurrences', 'N', '—'],
    count_by_year: ['Occurrences per year', 'N', '—'],
    count_unit: ['Unit of the counts', '—', '—'],
    count_by_year_and_type: ['Occurrences per year and incident type', 'N', '—'],
    records: ['Matching records, latest month first', '—', '—'],
    records_truncated: ['More records match than are listed', '—', '—'],
    records_order: ['Order of the records', '—', '—'],
    data_kind: ['Kind of data', '—', '—'],
    source_id: ['Record id at the source', '—', '—'],
    source_address: ['Source file address', '—', '—'],
    retrieval_date: ['Retrieval date', '—', '—'],
    snapshot: ['Snapshot file', '—', '—'],
    snapshot_sha256: ['Snapshot checksum', '—', '—'],
    incident_type: ['Incident type', '—', '—'],
    vessel_type: ['Vessel type', '—', '—'],
    date: ['Occurrence month (first day of the month)', '—', '—'],
    date_precision: ['Precision of the dates', '—', '—'],
    years_held: ['Years held for the source', '—', '—'],
    raw_files: ['Source files and their sha256', '—', '—'],
    role: ['Use of the source file', '—', '—'],
  },
  plot: () => ({
    checked: i => `${i.source} occurrences from ${i.start_year} to ${i.end_year}`,
    still: 'the exposure basis (fleet size or vessel-days) of any rate, and the source classification of each record',
    limit: { none: 'No limit is an input: the tool reports counts, it gives no verdict.' },
    sweep: { none: 'No input is swept: the tool counts held records.' },
  }),
  primary: 'occurrence_count',
  answer: (i, r) => `${r.query.source}: ${r.occurrence_count} ${r.count_unit} from ${r.query.start_year} to ${r.query.end_year}.`,
};
