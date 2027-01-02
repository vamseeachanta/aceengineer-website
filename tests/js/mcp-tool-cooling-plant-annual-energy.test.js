/**
 * cooling_plant_annual_energy: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are the closed forms of digitalmodel power.datacenter.cooling_plant_annual, as in its
 * tests/power/datacenter/test_cooling_plant_annual.py: T_e = CHW supply - evaporator approach, lift
 * L = max(T_cond - T_e, minimum lift), COP = eta (T_e + 273.15) / L, W = (1 - f) Q / COP, tower evaporation
 * E = Q_rej / h_fg, drift D = drift x Q_rej / (c_p range), blowdown B = E / (C - 1) - D. Each expected value below
 * is written by hand from those forms, not read from the tool or the digitalmodel port. Inputs are synthetic.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

const K0 = 273.15;
const BASE = {
  weather_bins: [{ hours: 1000, dry_bulb_c: 30, wet_bulb_c: 20 }],
  it_load_kw: 1000,
  plant: 'water_cooled',
  chw_supply_c: 15,
  chw_return_c: 25,
  evaporator_approach_k: 5,
  air_cooled_condenser_approach_k: 15,
  water_cooled_condenser_approach_k: 2,
  tower_approach_k: 4,
  condenser_water_range_k: 5,
  economizer_approach_k: 2,
  minimum_lift_k: 15,
  carnot_efficiency: 0.5,
  chw_pump_kw_per_kw: 0.02,
  heat_rejection_kw_per_kw: 0.03,
  installed_cooling_capacity_kw: 1200,
  cycles_of_concentration: 4,
  drift_fraction: 0.0005,
  latent_heat_kj_per_kg: 2450,
  water_specific_heat_kj_per_kgk: 4.18,
  water_density_kg_per_m3: 1000,
};

describe('cooling_plant_annual_energy', () => {
  const tool = TOOLS.find(t => t.name === 'cooling_plant_annual_energy');
  const { call } = server();
  const run = args => call('cooling_plant_annual_energy', args);
  const ok = args => run(args).structuredContent;

  test('the tool is listed, ports the digitalmodel screen and its example is the 1000 kW water-cooled case', () => {
    expect(tool).toBeDefined();
    expect(tool.example).toEqual(BASE);
    expect(tool.portedFrom).toEqual(['digitalmodel.power.datacenter.cooling_plant_annual.cooling_plant_annual_energy']);
  });

  test('air-cooled, one bin: lift 35 K, COP = 0.5 x 283.15 / 35, no site water', () => {
    const r = ok({ ...BASE, plant: 'air_cooled' }).result;
    const cop = 0.5 * (10 + K0) / 35;
    const w = 1000 / cop;
    const aux = 0.02 * 1000 + 0.03 * (1000 + w);
    expect(r.compressor_energy_mwh).toBeCloseTo(w, 10);
    expect(r.annual_cooling_energy_mwh).toBeCloseTo(w + aux, 10);
    expect(r.annual_it_energy_mwh).toBe(1000);
    expect(r.partial_pue_cooling).toBeCloseTo((1000 + w + aux) / 1000, 12);
    expect([r.annual_water_m3, r.wue_l_per_kwh, r.full_free_cooling_hours]).toEqual([0, 0, 0]);
    expect(r.peak.cop).toBeCloseTo(cop, 12);
  });

  test('water-cooled, one bin: T_cond = 20 + 4 + 5 + 2 = 31 degC; tower evaporation, drift and blowdown', () => {
    const out = ok(BASE);
    const r = out.result;
    const cop = 0.5 * (10 + K0) / 21;
    const qRej = 1000 + 1000 / cop;
    const evapKg = qRej * 3600 / 2450 * 1000;
    const driftKg = 0.0005 * qRej * 3600 / (4.18 * 5) * 1000;
    const blowKg = evapKg / 3 - driftKg;
    expect(r.evaporation_m3).toBeCloseTo(evapKg / 1000, 8);
    expect(r.drift_m3).toBeCloseTo(driftKg / 1000, 10);
    expect(r.blowdown_m3).toBeCloseTo(blowKg / 1000, 8);
    expect(r.annual_water_m3).toBeCloseTo((evapKg + driftKg + blowKg) / 1000, 8);
    // Make-up = E C / (C - 1) when blowdown is not clipped.
    expect(r.annual_water_m3).toBeCloseTo((evapKg * 4 / 3) / 1000, 8);
    expect(r.wue_l_per_kwh).toBeCloseTo(r.annual_water_m3 * 1000 / 1e6, 12);
    expect(r.capacity_check).toMatchObject({ installed_kw: 1200, required_kw: 1000, margin_kw: 200, passes: true });
    expect(out.warnings.join(' ')).toMatch(/not a full year of 8760 h/);
    expect(out.warnings.join(' ')).toMatch(/upper bound/);
  });

  test('water-side economizer: full free cooling at 5 degC wet bulb, partial at 15 degC', () => {
    // T_econ = wb + 4 + 2; f = clamp((25 - T_econ) / 10, 0, 1): wb 5 -> f = 1.4 -> 1; wb 15 -> f = 0.4.
    const bins = [{ hours: 4000, dry_bulb_c: 8, wet_bulb_c: 5 }, { hours: 4760, dry_bulb_c: 20, wet_bulb_c: 15 }];
    const out = ok({ ...BASE, plant: 'water_cooled_economizer', weather_bins: bins });
    const r = out.result;
    expect([r.full_free_cooling_hours, r.partial_free_cooling_hours, r.total_hours]).toEqual([4000, 4760, 8760]);
    // Compressors run only in the second bin: lift = max(15 + 11 - 10, 15) = 16 K.
    const cop = 0.5 * (10 + K0) / 16;
    expect(r.compressor_energy_mwh).toBeCloseTo(0.6 * 1000 / cop * 4760 / 1000, 9);
    expect(out.warnings.join(' ')).not.toMatch(/not a full year/);
  });

  test('refuses a wet bulb above the dry bulb, hours above a leap year and a return at or below the supply', () => {
    expect(run({ ...BASE, weather_bins: [{ hours: 10, dry_bulb_c: 20, wet_bulb_c: 21 }] }).content[0].text)
      .toMatch(/weather_bins\.0\.wet_bulb_c: 21 exceeds dry_bulb_c 20/);
    expect(run({ ...BASE, weather_bins: [{ hours: 8784, dry_bulb_c: 20, wet_bulb_c: 10 }, { hours: 1, dry_bulb_c: 21, wet_bulb_c: 10 }] })
      .content[0].text).toMatch(/hours must total more than 0 and at most 8784/);
    expect(run({ ...BASE, chw_return_c: 15 }).content[0].text).toMatch(/chw_return_c: 15 must exceed chw_supply_c 15/);
  });
});
