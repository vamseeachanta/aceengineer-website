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
    thickness_mm: ['Plate thickness at weld', 't', 'mm'],
    heat_input_kj_mm: ['Heat input', 'Q', 'kJ/mm'],
    hd_ml_100g: ['Diffusible hydrogen', 'HD', 'ml/100 g'],
    preheat_method: ['Preheat method'],
    ce_iiw: ['Carbon equivalent (IIW)', 'CE(IIW)', '%'],
    pcm: ['Carbon equivalent (Ito-Bessyo)', 'Pcm', '%'],
    cet: ['Carbon equivalent (EN 1011-2 method B)', 'CET', '%'],
    min_preheat_c: ['Minimum preheat', 'Tp', 'degC'],
    term_cet_c: ['Preheat term from CET', '697 CET', 'degC'],
    term_thickness_c: ['Preheat term from thickness', '160 tanh(d/35)', 'degC'],
    term_hydrogen_c: ['Preheat term from hydrogen', '62 HD^0.35', 'degC'],
    term_heat_input_c: ['Preheat term from heat input', '(53 CET - 32) Q', 'degC'],
    governing_parameter: ['Largest term the user can change'],
    in_method_range: ['Inside the method range'],
    interpass_range: ['Interpass temperature'],
    notes: ['Notes'],
  },
  plot: ({ q }) => ({
    checked: i => `Minimum preheat by the CET method for ${q(i, 'thickness_mm')} plate at ${q(i, 'heat_input_kj_mm')}`,
    still: 'the coefficients against the edition of EN 1011-2 held, the maximum interpass temperature and the welding '
      + 'procedure qualification',
    limit: { none: 'No limit is an input; the method range is reported, not enforced.' },
    sweep: { input: 'thickness_mm', span: [0.5, 1.5], y: 'min_preheat_c' },
  }),
  answer: (i, r, n) => `CET is ${n(r.cet)} %, CE(IIW) ${n(r.ce_iiw)} % and Pcm ${n(r.pcm)} %; the minimum preheat by `
    + `EN 1011-2 method B is ${n(r.min_preheat_c)} degC.`,
};
