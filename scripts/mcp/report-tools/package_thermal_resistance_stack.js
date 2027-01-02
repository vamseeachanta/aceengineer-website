'use strict';

// Report entries for package_thermal_resistance_stack (format in README.md).
module.exports = {
  labels: {
    die_power_w: ['Die power', 'P', 'W'],
    layer_stack: ['Layer stack from the junction outward', 'layers', '—'],
    conductivity_w_mk: ['Thermal conductivity', 'k', 'W/(m K)'],
    area_mm2: ['Layer area', 'A', 'mm2'],
    sink_rth_k_w: ['Sink-to-ambient resistance', 'R_sink', 'K/W'],
    sink_h_w_m2k: ['Sink convection coefficient', 'h', 'W/(m2 K)'],
    sink_area_mm2: ['Sink convection area', 'A_sink', 'mm2'],
    ambient_temp_c: ['Ambient temperature', 'T_amb', 'degC'],
    tj_limit_c: ['Junction temperature limit', 'Tj_max', 'degC'],
    theta_jc_k_w: ['Junction-to-case resistance', 'theta-JC', 'K/W'],
    theta_ca_k_w: ['Case-to-ambient resistance', 'theta-CA', 'K/W'],
    theta_ja_k_w: ['Junction-to-ambient resistance', 'theta-JA', 'K/W'],
    junction_temp_c: ['Junction temperature', 'Tj', 'degC'],
    margin_k: ['Margin to the limit', 'Tj_max - Tj', 'K'],
    sink: ['Sink', 'sink', '—'],
    dominant: ['Largest resistance', 'R_max', '—'],
    resistance_k_w: ['Resistance', 'R', 'K/W'],
    fraction_of_theta_ja: ['Share of theta-JA', 'R / theta-JA', '—'],
    temperature_rise_k: ['Temperature rise', 'P R', 'K'],
    // The shared entries of these generic result keys name other tools' quantities ("Soil layers from the
    // mudline", "Line section"), so the results table of this tool reads these instead.
    'package_thermal_resistance_stack.layers': ['Layers from the junction outward', '—', '—'],
    'package_thermal_resistance_stack.name': ['Resistance element', '—', '—'],
    'package_thermal_resistance_stack.dominant.name': ['Largest resistance element', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Junction temperature of the package stack at ${q(i, 'die_power_w')}`,
    still: 'spreading resistance, contact resistance at interfaces not given as layers, and JESD51 test-board equivalence',
    limit: [{ name: 'Junction temperature', value: (i, r) => r.junction_temp_c, limitName: 'junction temperature limit', limit: i => i.tj_limit_c, unit: 'degC' }],
    sweep: { input: 'die_power_w', span: [0.5, 1.5], y: 'junction_temp_c', line: { key: 'tj_limit_c' } },
  }),
  answer: (i, r, n) => `Junction temperature is ${n(r.junction_temp_c)} degC at theta-JA ${n(r.theta_ja_k_w)} K/W, `
    + `${r.status} ${n(r.tj_limit_c)} degC with a margin of ${n(r.margin_k)} K; the largest resistance is ${r.dominant.name}.`,
};
