'use strict';

// Report entries for scale_index (format in README.md).
module.exports = {
  labels: {
    temperature_f: ['Temperature', 'T', '°F'],
    pressure_psia: ['Pressure', 'P', 'psia'],
    co2_mole_fraction_gas: ['CO2 mole fraction in the gas', 'y_CO2', '—'],
    na_mg_l: ['Sodium', 'c_Na', 'mg/L'],
    k_mg_l: ['Potassium', 'c_K', 'mg/L'],
    mg_mg_l: ['Magnesium', 'c_Mg', 'mg/L'],
    ca_mg_l: ['Calcium', 'c_Ca', 'mg/L'],
    sr_mg_l: ['Strontium', 'c_Sr', 'mg/L'],
    ba_mg_l: ['Barium', 'c_Ba', 'mg/L'],
    fe_mg_l: ['Iron (II)', 'c_Fe', 'mg/L'],
    cl_mg_l: ['Chloride', 'c_Cl', 'mg/L'],
    so4_mg_l: ['Sulfate', 'c_SO4', 'mg/L'],
    hco3_mg_l: ['Bicarbonate alkalinity as HCO3', 'c_HCO3', 'mg/L'],
    ph: ['Measured pH', 'pH', '—'],
    density_g_ml: ['Solution density', 'rho', 'g/mL'],
    solution_density_g_ml: ['Solution density used', 'rho', 'g/mL'],
    water_kg_per_l: ['Water mass per litre of solution', 'w', 'kg/L'],
    calcite_route: ['Calcite route', '—', '—'],
    f_co2_psia: ['CO2 fugacity (partial pressure)', 'fCO2', 'psia'],
    estimated_ph: ['In-situ pH from CO2 partitioning', 'pH', '—'],
    family: ['Scale family', '—', '—'],
    si: ['Saturation index', 'SI', '—'],
    log10_iap: ['log10 of the ion product', 'log IAP', '—'],
    pk_cond: ['Conditional constant', 'pK', '—'],
    ionic_strength_mol_l: ['Ionic strength', 'I', 'mol/L'],
    tds_mg_l: ['Total dissolved solids', 'TDS', 'mg/L'],
    families: ['Saturation index by scale family', 'SI', '—'],
  },
  plot: ({ q }) => ({
    checked: i => `Mineral scale saturation indices of one water at ${q(i, 'temperature_f')} and ${q(i, 'pressure_psia')}`,
    still: 'coefficients calibrated to the user\'s data, precipitation, kinetics, inhibitor dose and mixing with another water',
    limit: { none: 'No limit is an input: SI > 0 marks a scaling tendency, not an amount of scale.' },
    sweep: { input: 'temperature_f', span: [0.8, 1.2], y: 'ionic_strength_mol_l' },
  }),
  answer: (i, r, n) => {
    const done = r.families.filter(f => f.si !== null);
    const missing = r.families.filter(f => f.si === null).map(f => f.family);
    const over = done.filter(f => f.si > 0).map(f => `${f.family} (SI ${n(f.si)})`);
    let verdict;
    if (!done.length) verdict = 'No family could be assessed: every family lacks an ion of its pair.';
    else if (over.length) verdict = `Supersaturated: ${over.join(', ')}.`;
    else verdict = `None of the assessed families (${done.map(f => f.family).join(', ')}) is supersaturated.`;
    if (done.length && missing.length) verdict += ` Not assessed (an ion of the pair is absent): ${missing.join(', ')}.`;
    return `${verdict} `
      + `Ionic strength ${n(r.ionic_strength_mol_l)} mol/L; calcite by the ${r.calcite_route === 'gas_co2' ? 'gas-CO2' : 'measured-pH'} route. `
      + 'The coefficients are the engine defaults, not paper values.';
  },
};
