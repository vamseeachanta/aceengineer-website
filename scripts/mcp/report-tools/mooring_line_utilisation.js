'use strict';

// Report entries for mooring_line_utilisation (format in README.md).
module.exports = {
  labels: {
    water_depth_m: ['Water depth', 'h', 'm'],
    lines: ['Mooring lines, numbered from 1', '—', '—'],
    line_number: ['Line number', '—', '—'],
    fairlead_m: ['Fairlead x, y, z (vessel axes, z up from the sea surface)', '—', 'm'],
    anchor_m: ['Anchor x, y on the seabed', '—', 'm'],
    submerged_kg_per_m: ['Submerged weight', 'm_w', 'kg/m'],
    mbs_kn: ['Minimum breaking strength', 'MBS', 'kN'],
    offset_m: ['Vessel offset along x', 'Δx', 'm'],
    damaged_line: ['Line lost', '—', '—'],
    dynamic_factor: ['Dynamic factor on static tension', 'DAF', '—'],
    analysis_method: ['Analysis method of the strength factor', '—', '—'],
    load_increase_factor: ['Load increase on the lines left', 'n / (n - 1)', '—'],
    pretension_kn: ['Fairlead tension at zero offset', 'T_0', 'kN'],
    max_tension_kn: ['Maximum line tension', 'T_max', 'kN'],
    safety_factor: ['Safety factor on MBS', 'MBS / T_max', '—'],
    required_safety_factor: ['Required safety factor', 'SF_req', '—'],
    utilisation_of_mbs: ['Tension over MBS', 'T_max / MBS', '—'],
    min_mbs_required_kn: ['MBS required', 'T_max SF_req', 'kN'],
    passes: ['Line passes', '—', '—'],
    governing_line: ['Governing line', '—', '—'],
    governing_tension_kn: ['Tension of the governing line', 'T_gov', 'kN'],
    governing_allowable_kn: ['Allowable tension of the governing line', 'MBS / SF_req', 'kN'],
    governing_utilisation: ['Governing utilisation', 'U_max', '—'],
    margin: ['Margin of the governing line', '1 - U_max', '—'],
    all_pass: ['All lines pass', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Line tension utilisation of a ${i.lines.length}-line spread in ${q(i, 'water_depth_m')} of water, ${i.condition}`,
    still: 'the offset from the environmental load, the line make-up and stretch, the dynamic tension from a coupled analysis, and the new equilibrium with a line lost',
    limit: [{
      name: 'Tension of the governing line', value: (i, r) => r.governing_tension_kn,
      limitName: 'its MBS over the required safety factor', limit: (i, r) => r.governing_allowable_kn, unit: 'kN',
    }],
    sweep: { input: 'offset_m', span: [0.5, 1.5], y: 'governing_tension_kn' },
  }),
  answer: (i, r, n) => `Line ${r.governing_line} governs with a utilisation of ${n(r.governing_utilisation)} `
    + `(required safety factor ${n(r.lines[0].required_safety_factor)}); ${r.all_pass ? 'every line passes' : 'at least one line fails'}.`,
};
