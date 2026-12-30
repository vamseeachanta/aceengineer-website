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
    total_percent_impedance: ['Total impedance', '%Z_T + %Z_S', '%'],
    fault_current_a: ['Bolted three-phase fault current at the bus', 'I_SC', 'A'],
    fault_current_infinite_source_a: ['Fault current with an infinite bus', 'I_SC,inf', 'A'],
    short_circuit_kva: ['Utility short-circuit power', 'kVA_sc', 'kVA'],
    x_over_r: ['Transformer X/R', 'X/R', '—'],
    rating_margin_a: ['Rating margin', 'I_rating - I_SC', 'A'],
    rating_satisfied: ['Rating at least the fault current', 'I_rating >= I_SC', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Fault current at the secondary of a ${q(i, 'transformer_kva')} transformer`,
    still: 'conductor runs to downstream buses, motor contribution, transformer impedance tolerance, X/R and arc-flash energy',
    limit: { none: 'An equipment rating is an optional input: without it the tool reports the fault current and makes no rating check.' },
    sweep: { input: 'transformer_percent_z', span: [0.5, 1.5], y: 'fault_current_a' },
  }),
  answer: (i, r, n) => `Bolted three-phase fault current at the secondary bus is ${n(r.fault_current_a)} A `
    + `(${n(r.fault_current_infinite_source_a)} A with an infinite bus)`
    + (r.rating_satisfied === null ? '; no equipment rating was given.'
      : `; the equipment rating ${r.rating_satisfied ? 'covers' : 'does not cover'} it, margin ${n(r.rating_margin_a)} A.`),
};
