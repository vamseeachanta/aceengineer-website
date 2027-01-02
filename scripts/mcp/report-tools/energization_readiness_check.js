'use strict';

// Report entries for energization_readiness_check (format in README.md).
module.exports = {
  labels: {
    equipment_type: ['Equipment type', 'type', '—'],
    records_present: ['Acceptance records on hand', 'records', '—'],
    ground_ohm: ['Measured ground-electrode resistance', 'R_g', 'ohm'],
    protection_set: ['Protective-device or interlock settings applied', 'settings', '—'],
    as_builts: ['As-built drawings and one-line diagram issued', 'as-builts', '—'],
    ground_limit_ohm: ['Project ground-resistance limit', 'R_lim', 'ohm'],
    safe_work_confirmed: ['NFPA 70E electrically safe work condition confirmed', 'ESWC', '—'],
    discipline: ['Discipline', 'discipline', '—'],
    required_records: ['Acceptance records required', 'required', '—'],
    missing_records: ['Acceptance records missing', 'missing', '—'],
    ground_resistance_threshold_ohm: ['Ground-resistance limit screened against', 'R_lim', 'ohm'],
    ground_resistance_limit_basis: ['Basis of the ground-resistance limit', 'basis', '—'],
    ready: ['Ready to energize (screening)', 'ready', '—'],
    readiness_gaps: ['Readiness gaps named', 'gaps', '—'],
    screening_warnings: ['Measured values recorded but not screened', 'not screened', '—'],
    energized_work_gate: ['Gate before work inside the enclosure', 'gate', '—'],
    safe_work_gate_applies: ['NFPA 70E gate applies', 'electrical', '—'],
    sign_off: ['Sign-off', 'sign-off', '—'],
    not_established: ['Not established'],
  },
  plot: () => ({
    checked: i => `Energization gates of one ${i.equipment_type.replace(/_/g, ' ')}`,
    still: 'the records themselves, project and manufacturer acceptance values and the clause numbers of the governing editions',
    limit: { none: 'The ground-resistance limit is the only limit; it is listed in the result.' },
    sweep: { none: 'The inputs are records and yes-or-no gates, so no input is swept.' },
  }),
  answer: (i, r) => (r.ready
    ? `Ready by this screen: no gap is named for the ${i.equipment_type.replace(/_/g, ' ')}; this is not a sign-off.`
    : `Not ready: ${r.readiness_gaps.length} gap(s) named for the ${i.equipment_type.replace(/_/g, ' ')}.`),
};
