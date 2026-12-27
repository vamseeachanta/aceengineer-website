'use strict';

// Report entries for fault_current_point_to_point (format in README.md).
module.exports = {
  labels: {
    transformer_kva: ['Transformer rating', 'S', 'kVA'],
    transformer_percent_z: ['Transformer impedance', '%Z_T', '%'],
    secondary_volts_ll: ['Secondary line-to-line voltage', 'V_LL', 'V'],
    primary_volts_ll: ['Primary line-to-line voltage', 'V_LL,p', 'V'],
    primary_short_circuit_a: ['Utility short-circuit current at the primary', 'I_SC,p', 'A'],
    transformer_percent_r: ['Transformer resistance', '%R', '%'],
    transformer_percent_x: ['Transformer reactance', '%X', '%'],
    equipment_rating_a: ['Equipment interrupting rating', 'I_rating', 'A'],
    full_load_current_a: ['Secondary full-load current', 'I_FL', 'A'],
    source_percent_impedance: ['Source impedance on the transformer base', '%Z_S', '%'],
    total_percent_impedance: ['Sum of impedance magnitudes', '%Z_T + %Z_S', '%'],
    fault_current_a: ['Estimated bolted three-phase fault current at the bus', 'I_SC', 'A'],
    fault_current_infinite_source_a: ['Fault current with an infinite bus', 'I_SC,inf', 'A'],
    short_circuit_kva: ['Utility short-circuit power', 'kVA_sc', 'kVA'],
    x_over_r: ['Transformer X/R', 'X/R', '—'],
    rating_margin_a: ['Margin against estimate', 'I_rating - I_SC', 'A'],
    rating_satisfied: ['Interrupting rating check', 'Rating adequate', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Fault current at the secondary of a ${q(i, 'transformer_kva')} transformer`,
    still: 'conductor runs to downstream buses, motor contribution, transformer impedance tolerance, circuit X/R and arc-flash energy',
    verdicts: [{ field: 'rating_satisfied', pass: true }],
    limit: {
      rows: [{ name: 'Estimated current', value: (i, r) => r.fault_current_a,
        limitName: 'interrupting rating', limit: i => i.equipment_rating_a, unit: 'A' }],
      absent: 'No equipment rating was given.',
    },
    governs: i => i.equipment_rating_a === undefined ? null
      : 'The rating must cover the infinite-bus current for each supplied transformer impedance.',
    sweep: { input: 'transformer_percent_z', span: [0.5, 1.5], y: 'fault_current_a' },
  }),
  answer: (i, r, n) => {
    const estimate = `Estimated bolted three-phase fault current at the secondary bus is ${n(r.fault_current_a)} A `
      + `(${n(r.fault_current_infinite_source_a)} A with an infinite bus). `;
    if (i.equipment_rating_a === undefined) return estimate + 'No equipment rating was given.';
    if (r.rating_satisfied === null) return estimate + 'Rating adequacy is indeterminate. Verify the impedances before selecting equipment.';
    return estimate + (r.rating_satisfied ? 'The rating covers the infinite-bus current.' : 'The rating is below the estimate.');
  },
};
