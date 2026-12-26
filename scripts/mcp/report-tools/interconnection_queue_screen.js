'use strict';

// Report entries for interconnection_queue_screen (format in README.md).
module.exports = {
  labels: {
    mw_requested: ['Requested capacity', 'P_req', 'MW'],
    queue_entries: ['Queue records supplied', '—', '—'],
    headroom_mw: ['Headroom at the point of interconnection', 'H', 'MW'],
    queue_basis: ['Queue source', '—', '—'],
    retrieval_date: ['Queue retrieval date', '—', '—'],
    nearby_entries_any_type: ['Nearby entries of any type', 'n_near', '—'],
    matched_entries: ['Matched entries', 'n', '—'],
    active_entries: ['Active matched entries', 'n_active', '—'],
    active_mw: ['Active matched capacity', 'P_active', 'MW'],
    withdrawn_entries: ['Withdrawn matched entries', 'n_wd', '—'],
    withdrawal_share_of_exited: ['Withdrawn share of exited entries', 'n_wd / n_exit', '—'],
    withdrawal_share_of_matched: ['Withdrawn share of matched entries', 'n_wd / n', '—'],
    study_durations_days: ['Queue-to-agreement durations', 'd', 'days'],
    median_study_duration_days: ['Median queue-to-agreement duration', 'median(d)', 'days'],
    remaining_headroom_mw: ['Remaining headroom', 'H - P_active', 'MW'],
    headroom_flag: ['Headroom flag', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `A ${q(i, 'mw_requested')} request against the queue records supplied`,
    still: 'the queue source and its retrieval date, the status mapping of each record, and the headroom study',
    limit: { none: 'No duration or withdrawal target is an input: the tool reports the counts and the median, it does not judge them.' },
    sweep: { input: 'mw_requested', span: [0.5, 1.5], y: 'remaining_headroom_mw' },
  }),
  answer: (i, r, n) => `${r.matched_entries} matched queue entries`
    + (r.median_study_duration_days === null ? '' : `, a median of ${n(r.median_study_duration_days)} days to agreement`)
    + `; the headroom flag reads "${r.headroom_flag}".`,
};
