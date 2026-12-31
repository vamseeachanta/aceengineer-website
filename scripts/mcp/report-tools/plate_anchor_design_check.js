'use strict';

// Report entries for plate_anchor_design_check (format in README.md).
module.exports = {
  labels: {
    static_resistance_kn: ['Static resistance', 'R_s', 'kN'],
    mean_tension_kn: ['Characteristic mean line tension', 'T_C,mean', 'kN'],
    dynamic_tension_kn: ['Characteristic dynamic line tension', 'T_C,dyn', 'kN'],
    limit_state: ['Limit state', 'LS', '—'],
    consequence_class: ['Consequence class', 'CC', '—'],
    neqv: ['Equivalent number of cycles', 'N_eqv'],
    ucy0: ['Two-way mean cyclic loading factor of the clay', 'U_cy0'],
    ocr: ['Overconsolidation ratio', 'OCR'],
    design_tension_kn: ['Design line tension', 'T_d', 'kN'],
    design_mean_tension_kn: ['Design mean line tension', 'T_d,mean', 'kN'],
    gamma_mean: ['Partial factor on the mean tension', 'γ_mean'],
    gamma_dyn: ['Partial factor on the dynamic tension', 'γ_dyn'],
    gamma_m: ['Material resistance factor', 'γ_m'],
    cyclic_loading_factor_ucy: ['Characteristic cyclic loading factor', 'U_cy'],
    tau_ratio: ['Average shear stress over DSS strength', 'τ_a/s_u,D'],
    ucy_drammen: ['Cyclic loading factor of Drammen clay', 'U_cy,Drammen'],
    kocr: ['OCR adjustment factor', 'K_OCR'],
    ucy_solver: ['Solver for U_cy', 'solver', '—'],
    characteristic_resistance_kn: ['Characteristic resistance', 'R_s U_cy', 'kN'],
    design_resistance_kn: ['Design resistance', 'R_d', 'kN'],
    margin_kn: ['Margin', 'R_d − T_d', 'kN'],
    utilisation: ['Utilisation', 'U'],
    resistance_adequate: ['Design check met', 'R_d ≥ T_d', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Plate anchor with a static resistance of ${q(i, 'static_resistance_kn')} against its design line tension`,
    still: 'the static resistance Rs, the clay\'s Ucy0, keying loss and installation',
    limit: [
      { name: 'Design line tension', value: (i, r) => r.design_tension_kn, limitName: 'the design resistance Rd',
        limit: (i, r) => r.design_resistance_kn, unit: 'kN' },
    ],
    sweep: { input: 'dynamic_tension_kn', span: [0.5, 1.5], y: 'utilisation' },
  }),
  answer: (i, r, n) => `Td is ${n(r.design_tension_kn)} kN (Td,mean ${n(r.design_mean_tension_kn)} kN); Ucy is `
    + `${n(r.cyclic_loading_factor_ucy)} at tau_a / su,D ${n(r.tau_ratio)}; Rd = Rs Ucy / gamma_m = ${n(r.design_resistance_kn)} kN, `
    + `utilisation ratio Td / Rd ${n(r.utilisation)}, `
    // null is a verdict withheld by the unit check: neither met nor failed until the units are confirmed.
    + (r.resistance_adequate === null ? 'and the verdict on Rd - Td >= 0 is withheld. Check the input units.'
      : `so the anchor ${r.resistance_adequate ? 'meets' : 'does not meet'} Rd - Td >= 0.`),
};
