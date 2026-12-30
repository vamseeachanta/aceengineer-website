'use strict';

// Report entries for ballast_time (format in README.md).
module.exports = {
  labels: {
    transfer_volume_m3: ['Volume moved', 'V', 'm³'],
    number_of_pumps: ['Pumps in parallel', 'n', '—'],
    pump_flow_m3_h: ['Flow per pump', 'q', 'm³/h'],
    target_time_h: ['Target time', 't_target', 'h'],
    time_h: ['Transfer time', 't', 'h'],
  },
  plot: () => ({
    checked: i => `Time to move ${i.transfer_volume_m3} m³ of ballast`,
    still: 'the pump curve against the system head, tank venting, and list and trim during the transfer',
    limit: { none: 'No limit is an input: the tool returns a time or a duty, not a verdict.' },
    sweep: { input: 'transfer_volume_m3', span: [0.5, 1.5], y: 'time_h' },
  }),
  answer: (i, r, n) => `Moving ${n(r.transfer_volume_m3)} m³ with ${r.number_of_pumps} pump(s) of ${n(r.pump_flow_m3_h)} m³/h `
    + `each takes ${n(r.time_h)} h.`,
};
