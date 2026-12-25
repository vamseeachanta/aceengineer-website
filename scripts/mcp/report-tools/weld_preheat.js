'use strict';

// Report entries for weld_preheat (format in README.md).
module.exports = {
  labels: {
    c_pct: ['Carbon', 'C', '%'],
    mn_pct: ['Manganese', 'Mn', '%'],
    cr_pct: ['Chromium', 'Cr', '%'],
    mo_pct: ['Molybdenum', 'Mo', '%'],
    v_pct: ['Vanadium', 'V', '%'],
    ni_pct: ['Nickel', 'Ni', '%'],
    cu_pct: ['Copper', 'Cu', '%'],
    si_pct: ['Silicon', 'Si', '%'],
    b_pct: ['Boron', 'B', '%'],
    nb_pct: ['Niobium', 'Nb', '%'],
    ti_pct: ['Titanium', 'Ti', '%'],
    plate_thickness_mm: ['Plate thickness', 'd', 'mm'],
    heat_input_kj_per_mm: ['Heat input', 'Q', 'kJ/mm'],
    diffusible_hydrogen_ml_per_100g: ['Diffusible hydrogen', 'HD', 'ml/100 g'],
    ce_iiw: ['Carbon equivalent (IIW)', 'CE', '%'],
    pcm: ['Carbon equivalent Pcm', 'Pcm', '%'],
    cet: ['Carbon equivalent CET', 'CET', '%'],
    min_preheat_c: ['Minimum preheat', 'Tp', '°C'],
    min_interpass_c: ['Minimum interpass temperature', 'T_i,min', '°C'],
    max_interpass_c: ['Maximum interpass temperature (not established)', 'T_i,max', '°C'],
    preheat_terms_c: ['Terms of the preheat formula'],
    cet_term_c: ['CET term, 697 CET', 'T_CET', '°C'],
    thickness_term_c: ['Thickness term, 160 tanh(d/35)', 'T_d', '°C'],
    hydrogen_term_c: ['Hydrogen term, 62 HD^0.35', 'T_HD', '°C'],
    heat_input_term_c: ['Heat input term, (53 CET - 32) Q', 'T_Q', '°C'],
    governing_parameter: ['Governing term'],
    in_method_range: ['Inputs inside the method range'],
    notes: ['Notes'],
  },
  plot: ({ q }) => ({
    checked: i => `Minimum preheat of a ${q(i, 'plate_thickness_mm')} plate at ${q(i, 'heat_input_kj_per_mm')} heat input`,
    still: 'the maximum interpass temperature, the welding procedure qualification and the edition of EN 1011-2 the project holds',
    limit: { none: 'No limit is an input: the result is a preheat estimate, not a check against a requirement.' },
    sweep: { input: 'plate_thickness_mm', span: [0.5, 1.5], y: 'min_preheat_c' },
  }),
  answer: (i, r, n) => `The minimum preheat is ${n(r.min_preheat_c)} °C (CET ${n(r.cet)}, CE(IIW) ${n(r.ce_iiw)}) `
    + `for ${n(i.plate_thickness_mm)} mm plate at ${n(i.heat_input_kj_per_mm)} kJ/mm and ${n(i.diffusible_hydrogen_ml_per_100g)} ml/100 g.`,
};
