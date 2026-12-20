'use strict';

const labels = require('./report-labels');

// Keep four significant figures in measurements. Suppress trailing zeroes in prose.
function number(value, table = false, failed = false, limit = 1) {
  if (value == null) return '—';
  if (value === 0) return '0';
  // Keep the first digit that distinguishes a failed value from its limit.
  let precision = 4;
  while (failed && value !== limit && value.toPrecision(precision) === limit.toPrecision(precision)) precision++;
  const [mantissa, exponent] = value.toPrecision(precision).split('e');
  const digits = table ? mantissa : String(Number(mantissa));
  if (!exponent) return digits;
  const power = String(Number(exponent)).replace(/[-0-9]/g, c => c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[c]);
  return digits + ' × 10' + power;
}

const primary = {
  pipe_pressure_containment_dnv: 'maop_mpa',
  pipe_burst: 'burst_pressure_mpa',
  pipe_collapse: 'collapse_pressure_mpa',
  ovality_collapse: 'collapse_pressure_mpa',
  corrosion_capacity: 'capacity_pressure_psi',
  towline_load: 'required_towline_mbl_t',
  bollard_pull_required: 'required_bollard_pull_tf',
  snapback_energy: 'stored_energy_kj',
  submerged_pipe_weight: 'submerged_weight_n_per_m',
  mooring_catenary: 'fairlead_tension_kn',
  current_drag: 'drag_n_per_m',
  morison_pipe_loads: 'total_horizontal_n_per_m',
  pile_axial_capacity_clay: 'total_capacity_kn',
  scatter_workability: 'operability_pct',
  tank_sloshing_period: 'convective_period_s',
  seabed_pressure: 'seabed_pressure_mpa',
  thermal_growth: 'free_growth_mm',
  wind_lcoe: 'lcoe_usd_per_mwh',
  cost_escalation_factor: 'factor',
  decline_and_eur: 'eur_bbl',
  berthing_energy: 'berthing_energy_kj',
  propagating_buckle: 'propagating_buckle_pressure_mpa',
};

function answer({ tool, inputs: i, result: r, pass }) {
  const n = (value, limit) => number(value, false, pass === false, limit);
  // Tools added later bring their sentence in scripts/mcp/report-tools/<tool>.js.
  const own = require('./report-tool-files').reportToolFiles()[tool];
  if (own?.answer) return own.answer(i, r, n);
  if (pass === null) return 'The verdict is withheld. Check the input units.';
  // Use the saved decision even where rounded numbers appear equal.
  function check(quantity, value, unit, limit, bound, ratio, minimum = false) {
    const verb = minimum ? (pass ? 'meets' : 'falls short of') : (pass ? 'is within' : 'exceeds');
    const suffix = unit ? ' ' + unit : '';
    const comparison = ratio == null ? 'no ratio at a zero limit' : 'ratio ' + n(ratio);
    return `The ${n(value, bound)}${suffix} ${quantity} ${verb} the ${limit} of ${n(bound, value)}${suffix} (${comparison}).`;
  }

  switch (tool) {
    case 'code_values_needed':
      return `This check needs ${r.values.length} values from your edition. The tool made no calculation.`;
    case 'pipe_pressure_containment_dnv':
      if (pass !== undefined) return check('design pressure', i.design_pressure_mpa, 'MPa',
        'MAOP', r.maop_mpa, r.design_pressure_to_maop);
      break;
    case 'sn_fatigue_life':
      return `Miner damage of ${n(r.miner_damage_over_design_life, r.allowable_damage)} over ${n(i.design_life_years)} years `
        + `${pass ? 'is within' : 'exceeds'} the limit of ${n(r.allowable_damage, r.miner_damage_over_design_life)} `
        + `(ratio ${n(r.miner_damage_over_design_life / r.allowable_damage)}); fatigue life ${n(r.fatigue_life_years)} years.`;
    case 'sling_tension':
      return `Each leg carries ${n(r.tension_per_leg_kn)} kN in tension under a ${n(i.load_kn)} kN load at ${n(i.angle_from_vertical_deg)}° from vertical.`;
    case 'bsee_lease_history': {
      const periods = r.holder_periods || r.holders_by_lease;
      if (periods.length === 1 && periods[0].message) {
        const { message, lease_number } = periods[0];
        return message.includes('lease was never issued') ? `BOEM never issued lease ${lease_number}, so it lists no holder.` : message;
      }
      return `BOEM lists ${r.row_count} records for ${r.leases.length === 1 ? 'lease ' + r.leases[0] : r.leases.length + ' leases'}.`;
    }
    case 'bsee_production_lookup':
      return `BSEE reports ${n(r.total.oil_bbl)} bbl of oil, ${n(r.total.gas_mcf)} Mcf of gas and ${n(r.total.water_bbl)} bbl of water for ${r.code}.`;
    case 'weather_window':
      if (r.operation_fits_a_window && i.required_workability_pct > 0) {
        return check('workability', r.workability_pct, '%', 'required minimum', i.required_workability_pct,
          r.workability_pct / i.required_workability_pct, true);
      }
      return check('longest window', r.longest_window_hours, 'h', 'required duration', i.required_duration_hours,
        r.longest_window_hours / i.required_duration_hours, true);
    case 'pipe_burst':
      if (r.pass_fail) return check('net internal pressure', r.net_internal_pressure_mpa, 'MPa',
        'allowable pressure', r.allowable_pressure_mpa, r.utilisation);
      break;
    case 'pipe_collapse':
      if (r.pass_fail) return check('water pressure', r.water_pressure_mpa, 'MPa',
        'allowable pressure', r.allowable_pressure_mpa, r.utilisation);
      break;
    case 'pipe_combined_loading':
      return check('combined load ratio', r.combined_load_ratio, '', 'limit', r.combined_load_limit, r.utilisation);
    case 'pipe_bending_external_pressure':
      return `The bending and pressure utilisation ratio of ${n(r.utilisation)} ${pass ? 'is within' : 'exceeds'} the limit of 1.`;
    case 'slay_strain':
      if (!r.pass_fail) return `The sagbend strain is ${n(r.sagbend_strain)} and the overbend strain is ${n(r.overbend_strain)}.`;
      return `The ${r.governing_region} governs with a utilisation ratio of ${n(r[r.governing_region + '_utilisation'])}, `
        + `${pass ? 'within' : 'above'} the limit of 1.`;
    case 'propagating_buckle':
      if (r.depth_exceeds_arrestor_limit != null) return check('external pressure', r.external_pressure_mpa, 'MPa',
        'arrestor limit', r.arrestor_pressure_limit_mpa, r.external_to_arrestor_limit_ratio);
      break;
    case 'stability_weight':
      return check('submerged weight', r.supplied_weight_n_per_m, 'N/m', 'required weight',
        r.required_weight_n_per_m, r.weight_margin_ratio, true);
    case 'berthing_energy':
      if (r.adequate != null) return check('berthing energy', r.berthing_energy_kj, 'kJ',
        'fender rating', r.fender_rated_energy_kj, r.utilisation);
      break;
    case 'jtube_pull_in':
      if (r.bending_pass_fail) return check('peak bending stress', r.peak_bending_stress_mpa, 'MPa',
        'allowable stress', i.allowable_bending_stress_mpa, r.bending_utilisation);
      return `The pull-in tension is ${n(r.top_tension_kn)} kN. Bending was not evaluated.`;
    case 'towline_load':
      if (r.towline_strong_enough != null) return check('required breaking load', r.required_towline_mbl_t, 'tf',
        'selected towline rating', i.selected_mbl_t, r.towline_utilisation);
      break;
    case 'casing_kick_tolerance':
      if (r.shoe_margin_pass_fail === 'FAIL' || (pass && !r.minimum_volume_bbl)) {
        return check('shoe fracture gradient', i.fracture_emw_at_shoe_ppg, 'ppg', 'required gradient',
          r.required_fracture_emw_ppg, i.fracture_emw_at_shoe_ppg / r.required_fracture_emw_ppg, true);
      }
      if (!r.minimum_volume_bbl) return 'The section fails because the kick tolerance is zero and must be positive (no ratio at a zero limit).';
      return check('kick tolerance', r.kick_tolerance_bbl, 'bbl', 'minimum volume', r.minimum_volume_bbl,
        r.kick_tolerance_bbl / r.minimum_volume_bbl, true);
    case 'pipe_wall_thickness':
      return `${r.governing_code} governs with a required nominal wall thickness of ${n(r.governing_nominal_thickness_mm)} mm.`;
    case 'wave_number':
      return `The wave number is ${n(r.wave_number_rad_per_m)} rad/m and the wavelength is ${n(r.wavelength_m)} m.`;
    case 'mudmat_bearing_capacity':
      return `The vertical capacity is ${n(r.vertical_capacity_kn)} kN and the sliding capacity is ${n(r.sliding_capacity_kn)} kN.`;
    case 'cathodic_protection_anode_design':
      return `The design requires ${r.number_of_anodes} anodes for a total installed net mass of ${n(r.installed_net_anode_mass_kg)} kg.`;
    case 'cost_scope_crosscheck':
      return `Reference ranges cover ${r.summary.with_range.length} of ${r.elements.length} scope items.`;
    case 'semisub_heave':
      return `The heave natural period is ${n(r.natural_period_s)} s`
        + (Number.isFinite(r.cancellation_period_s) ? ` and the cancellation period is ${n(r.cancellation_period_s)} s.` : '; no cancellation period was found below 60 s.');
    case 'semisub_stability': {
      const gm = `The intact GM is ${n(r.intact.gm_trans_m)} m transverse and ${n(r.intact.gm_long_m)} m longitudinal.`;
      const b = r.ballast;
      if (!b || !Number.isFinite(b.usable_with_one_unavailable_t)) return gm;
      return `${gm} With ${b.worst_unavailable_tank} unavailable, ${n(b.usable_with_one_unavailable_t)} t of ballast is usable `
        + `against ${n(b.required_t)} t required.`;
    }
    case 'extreme_wave_height': {
      const levels = r.return_levels.map(l => `${n(l.hs_m)} m at ${l.return_period_years} years`).join(', ');
      return `The fitted return levels are ${levels}; no confidence interval is given.`;
    }
    case 'cash_flow_value': {
      const npv = `The net present value is ${n(r.npv)} at ${n(i.discount_rate_percent)} % per year`;
      const irr = Number.isFinite(r.irr_annual) ? `; the rate of return is ${n(r.irr_annual * 100)} % per year` : '';
      return `${npv}${irr}; ${r.payback_note}.`;
    }
  }
  const key = own?.primary || primary[tool];
  const [name, , unit] = labels[key];
  return `The ${name.toLowerCase()} is ${n(r[key])}${unit === '1' ? '' : ' ' + unit}.`;
}

module.exports = { number, answer };
