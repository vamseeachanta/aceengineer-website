'use strict';

// Report entries for tug_rom31_bollard_pull (format in README.md).
module.exports = {
  labels: {
    brake_power_kw: ['Brake power', 'W_R', 'kW'],
    propeller: ['Propeller system (ROM 3.1-99 row or curve)', 'row', '—'],
    brake_power_cv: ['Brake power in metric horsepower', 'W_R', 'CV'],
    rom_row: ['ROM 5.4.4 row as printed', 'row', '—'],
    band_cv: ['ROM 5.4.4 power band', 'band', 'CV'],
    kpf_min: ['Bollard pull coefficient, low end', 'K_PF,min', 't/1000 CV'],
    kpf_mid: ['Bollard pull coefficient, mid value', 'K_PF,mid', 't/1000 CV'],
    kpf_max: ['Bollard pull coefficient, high end', 'K_PF,max', 't/1000 CV'],
    kpf_t_per_kw_min: ['Bollard pull per kW, low end', 'K_PF,min', 't/kW'],
    kpf_t_per_kw_mid: ['Bollard pull per kW, mid value', 'K_PF,mid', 't/kW'],
    kpf_t_per_kw_max: ['Bollard pull per kW, high end', 'K_PF,max', 't/kW'],
    bollard_pull_t_min: ['Bollard pull, low end', 'T_PF,min', 't'],
    bollard_pull_t_mid: ['Bollard pull, mid value', 'T_PF,mid', 't'],
    bollard_pull_t_max: ['Bollard pull, high end', 'T_PF,max', 't'],
    toolkit_propulsion: ['Matching toolkit propulsion type', 'type', '—'],
    toolkit_factor_t_per_kw: ['Toolkit bollard pull factor (no cited source)', 'f_BP', 't/kW'],
    toolkit_bollard_pull_t: ['Toolkit bollard pull', 'T_BP', 't'],
    toolkit_ratio_to_rom_mid: ['Toolkit pull over the ROM mid value', 'T_BP/T_PF,mid', '—'],
    toolkit_inside_rom_range: ['Toolkit pull inside the ROM range', 'inside', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `ROM 3.1-99 5.4.4 bollard pull of a ${q(i, 'brake_power_kw')} tug`,
    still: 'the pull at speed and in directions other than ahead (the ROM speed curves)',
    limit: { none: 'No limit is an input: the tool returns the ROM bollard pull range and the toolkit spread, not a check.' },
    // Inside the 500-2000 CV band of the example (368 to 1471 kW), so every point has a K_PF row.
    sweep: { input: 'brake_power_kw', range: [400, 1450], y: 'bollard_pull_t_mid' },
  }),
  answer: (i, r, n) => (r.status === 'cited'
    ? `ROM 3.1-99 5.4.4 gives a bollard pull of ${n(r.bollard_pull_t_min)} to ${n(r.bollard_pull_t_max)} t for `
      + `${n(r.brake_power_cv)} CV (${r.propeller}).`
    : `The ROM 3.1-99 5.4.4 bollard pull is not established for ${Number(r.brake_power_cv.toPrecision(10))} CV, outside 500 to 4000 CV.`),
};
