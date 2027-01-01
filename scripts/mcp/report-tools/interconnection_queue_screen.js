'use strict';

// Report entries for interconnection_queue_screen (format in README.md).
module.exports = {
  labels: {
    iso: ['ISO or RTO', '—', '—'],
    state_or_county: ['State or county', '—', '—'],
    resource_type: ['Resource type', '—', '—'],
    same_resource_type_only: ['Same resource type only', '—', '—'],
    state: ['State', '—', '—'],
    county: ['County', '—', '—'],
    status: ['Status', '—', '—'],
    queue_date: ['Queue date', '—', 'YYYY-MM-DD'],
    agreement_date: ['Agreement date', '—', 'YYYY-MM-DD'],
    mw: ['Requested capacity of the record', 'P', 'MW'],
    mw_complete: ['Capacity complete', '—', '—'],
    mw_requested: ['Requested capacity', 'P_req', 'MW'],
    queue_entries: ['Queue records supplied', '—', '—'],
    headroom_mw: ['Headroom at the point of interconnection', 'H', 'MW'],
    queue_basis: ['Queue source', '—', '—'],
    retrieval_date: ['Queue retrieval date', '—', '—'],
    nearby_entries_any_type: ['Nearby entries of any type', 'n_near', '—'],
    active_mw_any_type: ['Active capacity of every type in the place', 'P_active,all', 'MW'],
    matched_entries: ['Matched entries', 'n', '—'],
    active_entries: ['Active matched entries', 'n_active', '—'],
    active_mw: ['Active matched capacity', 'P_active', 'MW'],
    withdrawn_entries: ['Withdrawn matched entries', 'n_wd', '—'],
    withdrawal_share_of_exited: ['Withdrawn share of exited entries', 'n_wd / n_exit', '—'],
    withdrawal_share_of_matched: ['Withdrawn share of matched entries', 'n_wd / n', '—'],
    study_durations_days: ['Queue-to-agreement durations', 'd', 'days'],
    median_study_duration_days: ['Median queue-to-agreement duration', 'median(d)', 'days'],
    remaining_headroom_mw: ['Remaining headroom', 'H - P_active,all', 'MW'],
    headroom_flag: ['Headroom flag', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `A ${q(i, 'mw_requested')} request against the queue records supplied`,
    still: 'the queue source and its retrieval date, the status mapping of each record, and the headroom study',
    limit: { none: 'No duration or withdrawal target is an input: the tool reports the counts and the median, it does not judge them.' },
    sweep: { input: 'headroom_mw', span: [0.5, 1.5], y: 'remaining_headroom_mw', line: { key: 'mw_requested' } },
  }),
  answer: (i, r, n) => `${r.matched_entries} matched queue ${r.matched_entries === 1 ? 'entry' : 'entries'}`
    + (r.median_study_duration_days === null ? '' : `, a median of ${n(r.median_study_duration_days)} days to agreement`)
    + `; the headroom flag reads "${r.headroom_flag}".`,
};
