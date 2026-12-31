'use strict';

// Report entries for hull_resistance_holtrop (format in README.md).
module.exports = {
  labels: {
    length_waterline_m: ['Waterline length', 'LWL', 'm'],
    beam_m: ['Beam', 'B', 'm'],
    draft_m: ['Draft', 'T', 'm'],
    draft_forward_m: ['Forward draught', 'TF', 'm'],
    displacement_volume_m3: ['Displacement volume', '∇', 'm³'],
    midship_coefficient: ['Midship section coefficient', 'CM', '—'],
    waterplane_coefficient: ['Waterplane area coefficient', 'CWP', '—'],
    lcb_aft_percent_lwl: ['Centre of buoyancy aft of 0.5 LWL', 'lcb', '% LWL'],
    stern_shape_cstern: ['Stern shape coefficient', 'Cstern', '—'],
    bulb_transverse_area_m2: ['Bulb transverse area', 'ABT', 'm²'],
    bulb_centre_height_m: ['Bulb area centre above keel', 'hB', 'm'],
    transom_area_m2: ['Immersed transom area', 'AT', 'm²'],
    appendage_areas_m2: ['Appendage wetted areas', 'S_app', 'm²'],
    appendage_form_factors: ['Appendage form factors', '1+k2', '—'],
    speeds_knots: ['Ship speeds', 'V', 'kn'],
    block_coefficient: ['Block coefficient', 'CB', '—'],
    prismatic_coefficient: ['Prismatic coefficient', 'CP', '—'],
    wetted_surface_m2: ['Wetted surface of the hull', 'S', 'm²'],
    form_factor_1_plus_k1: ['Form factor of the hull', '1+k1', '—'],
    correlation_allowance: ['Model-ship correlation allowance', 'CA', '—'],
    by_speed: ['Resistance by speed'],
    speed_knots: ['Ship speed', 'V', 'kn'],
    froude_number: ['Froude number', 'Fn', '—'],
    rf_n: ['Frictional resistance, ITTC 1957', 'RF', 'N'],
    rapp_n: ['Appendage resistance', 'RAPP', 'N'],
    rw_n: ['Wave-making resistance', 'RW', 'N'],
    rb_n: ['Bulb resistance', 'RB', 'N'],
    rtr_n: ['Immersed transom resistance', 'RTR', 'N'],
    ra_n: ['Correlation allowance resistance', 'RA', 'N'],
    rt_n: ['Total calm-water resistance', 'RT', 'N'],
    pe_kw: ['Effective power', 'PE', 'kW'],
  },
  plot: ({ q }) => ({
    checked: i => `Calm-water resistance by Holtrop and Mennen of a ${q(i, 'length_waterline_m')} waterline hull`,
    still: 'the propulsion factors and delivered power, added resistance in waves and wind, shallow water and a '
      + 'towing-tank or CFD check of the hull',
    limit: { none: 'No limit is an input; Fn above 0.4 is reported as not established.' },
    sweep: { input: 'displacement_volume_m3', span: [0.9, 1.1], y: 'wetted_surface_m2' },
  }),
  answer: (i, r, n) => {
    const last = [...r.by_speed].reverse().find(row => row.status === 'computed');
    return last
      ? `At ${n(last.speed_knots)} kn the calm-water resistance is ${n(last.rt_n)} N and the effective power `
        + `${n(last.pe_kw)} kW, with a wetted surface of ${n(r.wetted_surface_m2)} m².`
      : 'Every speed is above Fn 0.4, where the method is not established.';
  },
};
