'use strict';

// Report entries for spudcan_punch_through_risk_zone (format in README.md).
module.exports = {
  labels: {
    q_max_kn: ['Peak capacity of the strong layer', 'Qmax', 'kN'],
    q_min_kn: ['Minimum capacity of the weak layer', 'Qmin', 'kN'],
    preload_kn: ['Leg preload', 'V_p', 'kN'],
    fs: ['Punch-through factor', 'Fs = Qmax/VLo', '1'],
    // The shared rp label refers to seismic response.
    'spudcan_punch_through_risk_zone.rp': ['Weak-layer ratio', 'Rp = Qmin/VLo', '1'],
    zone: ['Risk zone (Table 1)', '—', '—'],
    risk: ['Risk', '—', '—'],
    strong_over_weak: ['Strong over weak (Qmin <= Qmax)', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Punch-through risk zone (Jack-up conference 2025, Paper 13) for a peak of ${q(i, 'q_max_kn')} and a minimum of ${q(i, 'q_min_kn')} under a maximum preload VLo of ${q(i, 'preload_kn')}`,
    still: 'the peak and minimum capacities against the site investigation, geohazards and footprints, and the acceptance of the zones in ISO 19905-4',
    limit: { none: 'The published chart fixes the zone boundaries.' },
    sweep: { input: 'preload_kn', span: [0.8, 1.2], y: 'fs' },
  }),
  answer: (i, r, n) => (r.zone === null
    ? `Qmin exceeds Qmax, so the profile is not strong over weak and the zone is not established (Fs ${n(r.fs)}, Rp ${n(r.rp)}).`
    : `Fs is ${n(r.fs)} and Rp is ${n(r.rp)}, giving zone ${r.zone}, ${r.risk} risk (zones proposed for ISO 19905-4, not accepted).`),
};
