'use strict';

const { validate } = require('../../../mcp-server/validate');
const { RefusedInput } = require('../../../mcp-server/tools/common');
const { inputSchema, crossCheck } = require('../../../mcp-server/tools/spudcan-clay-crust-punch-through');

// Saved reports use the screen's inputs, the result fields below and the shared number formatter.
const fields = {
  governing_method: { enum: ['punching_6.05', 'punching_6.34'] },
  peak_reaction_kn: { type: 'number', minimum: 0 },
  peak_reaction_depth_m: { type: 'number', minimum: 0 },
  interface_load_kn: { type: 'number', minimum: 0 },
  punch_through_flag: { type: 'boolean' },
};
const resultSchema = { type: 'object', required: Object.keys(fields), properties: fields };

// Report entries for spudcan_clay_crust_punch_through (format in README.md).
module.exports = {
  labels: {
    crust_thickness_m: ['Stiff clay crust thickness', 'H', 'm'],
    su_crust_kpa: ['Measured crust undrained shear strength', 's_u,t', 'kPa'],
    su_soft_kpa: ['Soft clay undrained shear strength', 's_u,b', 'kPa'],
    soft_bottom_m: ['Bottom of the investigated soft clay', 'z_b', 'm'],
    crust_weight_kn_m3: ['Crust submerged unit weight', "γ'_t", 'kN/m³'],
    soft_weight_kn_m3: ['Soft clay submerged unit weight', "γ'_b", 'kN/m³'],
    preload_kn: ['Leg preload', 'V_p', 'kN'],
    crust_cone_factor: ['Thin-crust cone factor on the crust strength', 'f_c', '—'],
    soft_gradient_kpa_m: ['Soft clay strength gradient below the crust', 'k', 'kPa/m'],
    governing_method: ['Governing general-shear factor', 'N', '—'],
    peak_reaction_kn: ['Governing peak reaction in the clay crust', 'V_peak', 'kN'],
    peak_reaction_depth_m: ['Depth of the governing peak in the clay crust', 'z_peak', 'm'],
    peak_load_6_34_kn: ['Peak reaction with N = 6.34', 'V_peak,6.34', 'kN'],
    peak_load_6_05_kn: ['Peak reaction with N = 6.05', 'V_peak,6.05', 'kN'],
    spread_ratio: ['Spread of the two peaks', 'max / min', '—'],
    preload_to_peak_ratio: ['Preload share of the peak', 'V_p / V_peak', '—'],
    punch_through_margin_kn: ['Peak minus preload', 'V_peak - V_p', 'kN'],
    punch_through_flag: ['Punch-through flagged', '—', '—'],
    su_crust_used_kpa: ['Crust strength used', 's_u,t f_c', 'kPa'],
    curve: ['Load-penetration curve', '—', '—'],
    tip_depth_m: ['Bearing-plane depth below mudline', 'z', 'm'],
    pressure_kpa: ['Bearing pressure', 'q', 'kPa'],
    branch: ['Mechanism', '—', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Punch-through screen of a ${q(i, 'diameter_m')} spudcan on a ${q(i, 'crust_thickness_m')} stiff clay crust over soft clay under ${q(i, 'preload_kn')}`,
    still: 'the soil profile against the site investigation, the crust strength from thin-layer cone data, the ISO 19905-1 and SNAME methods, and the dynamic and factored checks',
    limit: { none: 'No limit is an input: the flag compares the preload with the governing peak reaction, without a safety factor.' },
    sweep: { input: 'su_soft_kpa', span: [0.8, 1.2], y: 'peak_reaction_kn' },
  }),
  answer(i, r, n) {
    const invalid = validate(inputSchema, i) || crossCheck(i) || validate(resultSchema, r);
    if (invalid) throw new RefusedInput(invalid);
    return `The governing peak reaction (${r.governing_method}) is ${n(r.peak_reaction_kn)} kN at ${n(r.peak_reaction_depth_m)} m. `
      + `The reaction at the crust base is ${n(r.interface_load_kn)} kN. `
      + `Punch-through is ${r.punch_through_flag ? '' : 'not '}flagged for a preload of ${n(i.preload_kn)} kN.`;
  },
};
