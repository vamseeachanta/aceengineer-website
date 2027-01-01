/**
 * scale_index: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are the hand check of aceengineer-website #840, not the tool.
 */
const { server, toolNamed } = require('./mcp-tools/_helpers');
const { calculate } = require('../../mcp-server/server');

// Case 2 of the parity file: a dilute water at 77 degF and 14.7 psia, pH 7, no Na or Cl.
const BASE = { temperature_f: 77, pressure_psia: 14.7, ca_mg_l: 10, ba_mg_l: 10, so4_mg_l: 100, hco3_mg_l: 100, ph: 7 };

describe('scale_index', () => {
  const tool = toolNamed('scale_index');

  test('returns the hand check of #840', () => {
    const r = server().call('scale_index', BASE).structuredContent.result;
    // mol/L = mg/L / MW / 1000 with MW Ca 40.078, Ba 137.327, SO4 96.060, HCO3 61.016 g/mol.
    const ca = 10 / 40.078 / 1000;
    const ba = 10 / 137.327 / 1000;
    const so4 = 100 / 96.06 / 1000;
    const hco3 = 100 / 61.016 / 1000;
    // I = 0.5 (4 Ca + 4 Ba + 4 SO4 + 1 HCO3) = 0.0035462 mol/L.
    const i = 0.5 * (4 * ca + 4 * ba + 4 * so4 + hco3);
    expect(r.ionic_strength_mol_l).toBeCloseTo(0.0035462, 7);
    expect(r.ionic_strength_mol_l).toBeCloseTo(i, 12);
    const fam = Object.fromEntries(r.families.map(f => [f.family, f]));
    // Barite pK = 10.618 - 0.010597 T + 2.541e-5 T^2 - 5e-5 P - 4 sqrt(I) + 1.7 I = 9.71978;
    // log10(IAP) = log10(Ba x SO4) = -7.12030; SI = 2.59948.
    const pkBarite = 10.618 - 0.010597 * 77 + 2.541e-5 * 77 * 77 - 5e-5 * 14.7 - 4 * Math.sqrt(i) + 1.7 * i;
    expect(fam.barite.pk_cond).toBeCloseTo(pkBarite, 12);
    expect(fam.barite.si).toBeCloseTo(2.59948, 4);
    // Calcite, measured pH: K = 2.548 - 0.00993 T + 1.256e-5 T^2 - 2.03e-8 T^3 + 3.5e-5 P + 2.55 sqrt(I) - I;
    // SI = log10(Ca x HCO3) + pH - K.
    const k = 2.548 - 0.00993 * 77 + 1.256e-5 * 77 ** 2 - 2.03e-8 * 77 ** 3 + 3.5e-5 * 14.7 + 2.55 * Math.sqrt(i) - i;
    expect(fam.calcite.si).toBeCloseTo(Math.log10(ca * hco3) + 7 - k, 12);
    expect(r.calcite_route).toBe('measured_ph');
    // No Na or Cl: halite has no index, and the tool says why.
    expect(fam.halite.si).toBeNull();
    const env = server().call('scale_index', BASE).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/no saturation index for celestite, halite: an ion of the pair is absent/);
  });

  test('gas CO2 route: fCO2 = y P and the in-situ pH', () => {
    const args = { temperature_f: 200, pressure_psia: 3000, ca_mg_l: 3000, hco3_mg_l: 800, so4_mg_l: 50, co2_mole_fraction_gas: 0.02 };
    const r = server().call('scale_index', args).structuredContent.result;
    expect(r.calcite_route).toBe('gas_co2');
    expect(r.f_co2_psia).toBeCloseTo(60, 12);
    const hco3 = 800 / 61.016 / 1000;
    const ca = 3000 / 40.078 / 1000;
    const calcite = r.families.find(f => f.family === 'calcite');
    expect(calcite.log10_iap).toBeCloseTo(Math.log10(ca * hco3 ** 2 / 60), 12);
  });

  test('names its basis and gives no verdict', () => {
    const env = server().call('scale_index', BASE).structuredContent;
    expect(env.warnings[0]).toMatch(/not the values printed by Oddo and Tomson/);
    expect(tool.verdicts).toBeUndefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.production_chemistry.scale_si.saturation_indices']);
  });

  test('warns outside the fitted 77-302 degF range', () => {
    const env = server().call('scale_index', { ...BASE, temperature_f: 350 }).structuredContent;
    expect(env.warnings.join(' ')).toMatch(/outside 77-302 degF/);
  });

  test('refuses a water with neither pH nor gas CO2, and a density below the dissolved solids', () => {
    const noPh = { ...BASE };
    delete noPh.ph;
    expect(calculate({ name: tool.name, arguments: noPh }, {}).state).toBe('invalid_input');
    expect(() => tool.compute(noPh)).toThrow(/calcite needs either co2_mole_fraction_gas/);
    expect(() => tool.compute({ ...noPh, co2_mole_fraction_gas: 0 })).toThrow(/calcite needs/);
    expect(() => tool.compute({ ...BASE, na_mg_l: 100000, cl_mg_l: 150000, density_g_ml: 0.2 })).toThrow(/density_g_ml: the water mass/);
  });

  // Review round 2, point 1: a TDS below the dissolved ions is impossible and reversed the halite result.
  test('refuses a TDS below the listed ions by name, and accepts one at the 5 % floor', () => {
    const salty = { temperature_f: 77, pressure_psia: 14.7, ph: 7, na_mg_l: 126445, cl_mg_l: 194991.5 };
    const halite = args => tool.compute(args).result.families.find(f => f.family === 'halite').si;
    expect(halite(salty)).toBeCloseTo(0.0121, 4);
    expect(calculate({ name: tool.name, arguments: { ...salty, tds_mg_l: 0 } }, {}).state).toBe('invalid_input');
    expect(() => tool.compute({ ...salty, tds_mg_l: 0 })).toThrow(/tds_mg_l: 0 mg\/L is below/);
    // Dried residue: Na + Cl + 60.008 / (2 x 61.016) HCO3. With 1000 mg/L HCO3:
    // 126445 + 194991.5 + 491.740 = 321928.24 mg/L; the floor is 0.95 of it, 305831.83 mg/L.
    const withHco3 = { ...salty, hco3_mg_l: 1000 };
    expect(() => tool.compute({ ...withHco3, tds_mg_l: 305831 })).toThrow(/tds_mg_l: 305831 mg\/L is below the 305831.8/);
    expect(tool.compute({ ...withHco3, tds_mg_l: 305832 }).result.tds_mg_l).toBe(305832);
  });

  // Review round 2, point 2: no index, no all-clear; partial results name what was assessed.
  test('the report gives no all-clear when no family was assessed', () => {
    const { answer } = require('../../scripts/mcp/report-tools/scale_index');
    const none = tool.compute({ temperature_f: 77, pressure_psia: 14.7, ph: 7 }).result;
    expect(none.families.every(f => f.si === null)).toBe(true);
    const text = answer({}, none, String);
    expect(text).toMatch(/^No family could be assessed/);
    expect(text).not.toMatch(/No family is supersaturated/);
    const part = tool.compute({ ...BASE, ba_mg_l: 0 }).result;
    const partText = answer({}, part, String);
    expect(partText).toMatch(/^None of the assessed families \(calcite, gypsum, hemihydrate, anhydrite\) is supersaturated/);
    expect(partText).toMatch(/Not assessed \(an ion of the pair is absent\): barite, celestite, halite\./);
    expect(answer({}, tool.compute(BASE).result, String)).toMatch(/^Supersaturated: barite/);
  });

  // Review round 2, point 3: the method names pKsp for the sulfates and halite and the gas-CO2 condition.
  test('the method names the fitted constant as pKsp and the gas-CO2 condition', () => {
    const { method } = tool.compute(BASE);
    expect(method).toMatch(/SI = log10\(IAP\) \+ pKsp_cond/);
    expect(method).not.toMatch(/Ksp_cond is a polynomial/);
    expect(method).toMatch(/co2_mole_fraction_gas is above 0/);
  });

  test('direct calls and the server reject nonnumeric values', () => {
    const invalid = [true, null, NaN, Infinity, 'about 7', new Date(0), { value: 1 }, [1]];
    for (const value of invalid) {
      for (const field of ['temperature_f', 'pressure_psia', 'ca_mg_l', 'ph', 'density_g_ml', 'co2_mole_fraction_gas', 'tds_mg_l']) {
        const args = { ...BASE, [field]: value };
        expect(calculate({ name: tool.name, arguments: args }, {}).state).toBe('invalid_input');
        expect(() => tool.compute(args)).toThrow(field);
      }
    }
  });

  test('the public example question names every ion of the worked example', () => {
    // The prompt beside EXAMPLE must describe the same water, else its answer does not match
    // (without Na, K, Mg, Sr and Cl the prompt water gives calcite +0.794, not -0.115).
    const text = tool.catalog.page.example.replace(/,(?=\d{3})/g, '');
    const names = { na: 'sodium', k: 'potassium', mg: 'magnesium', ca: 'calcium', sr: 'strontium', ba: 'barium',
      fe: 'iron', cl: 'chloride', so4: 'sulfate', hco3: 'bicarbonate' };
    for (const [ion, word] of Object.entries(names)) {
      const v = tool.example[`${ion}_mg_l`];
      if (v) expect(text).toContain(`${v} mg/L ${word}`);
    }
    expect(text).toContain(`${tool.example.temperature_f} degF`);
    expect(text).toContain(`${tool.example.pressure_psia} psia`);
    expect(text).toContain(`${tool.example.co2_mole_fraction_gas * 100} % CO2`);
  });

  test('marks the Oddo-Tomson attribution of the form as assumed wherever it is stated', () => {
    const ref = tool.compute(BASE).references.find(r => /Oddo/.test(r));
    expect(ref).toMatch(/assumed/);
    expect(tool.compute(BASE).method).toMatch(/assumed/);
    expect(tool.catalog.page.basis).toMatch(/assumed/);
    expect(tool.catalog.page.summary).not.toMatch(/Oddo/);
  });
});
