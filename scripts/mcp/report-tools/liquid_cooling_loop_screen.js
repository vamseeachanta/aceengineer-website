'use strict';

// Report entries for liquid_cooling_loop_screen (format in README.md).
module.exports = {
  labels: {
    it_load_kw: ['Cooling load to carry', 'Q', 'kW'],
    supply_temp_c: ['Loop supply temperature', 'T_s', '°C'],
    target_dt_c: ['Loop temperature rise', 'ΔT', 'K'],
    branches: ['Parallel branches', 'branches', '—'],
    segments: ['Path segments', '—', '—'],
    length_m: ['Length', 'L', 'm'],
    diameter_m: ['Cylinder diameter', 'D', 'm'],
    roughness_m: ['Absolute roughness', 'ε', 'm'],
    k_factor: ['Sum of minor-loss K at the first segment', 'K', '-'],
    flow_lpm: ['Branch flow', 'V̇_i', 'L/min'],
    flow_gpm: ['Branch flow', 'V̇_i', 'gpm'],
    flow_fraction: ['Share of the total flow', 'V̇_i/V̇', '—'],
    velocity_m_s: ['Mean velocity', 'V', 'm/s'],
    reynolds: ['Reynolds number', 'Re', '—'],
    friction_factor: ['Darcy friction factor', 'f', '—'],
    regime: ['Flow regime', 'regime', '—'],
    coldplate_thermal_resistance_c_per_w: ['Cold-plate resistance, junction to coolant', 'R', 'K/W'],
    chip_power_w: ['Hottest chip power', 'P', 'W'],
    junction_limit_c: ['Allowed junction temperature', 'T_j,max', '°C'],
    facility_supply_temp_c: ['Facility water supply', 'T_fws', '°C'],
    pump_curve: ['Pump curve points', 'curve', 'L/min, kPa'],
    coolant: ['Coolant', 'coolant', '—'],
    coolant_evaluated_at_c: ['Coolant property temperature', 'T_m', '°C'],
    density_kg_m3: ['Fluid density', 'ρ', 'kg/m³'],
    cp_j_kgk: ['Coolant specific heat', 'c_p', 'J/(kg K)'],
    dynamic_viscosity_pa_s: ['Coolant viscosity', 'μ', 'Pa s'],
    mass_flow_kg_s: ['Coolant mass flow', 'ṁ', 'kg/s'],
    total_flow_lpm: ['Coolant volume flow', 'V̇', 'L/min'],
    total_flow_gpm: ['Coolant volume flow', 'V̇', 'gpm'],
    loop_pressure_drop_kpa: ['Loop pressure drop', 'Δp', 'kPa'],
    flow_imbalance_ratio: ['Largest over smallest branch flow', 'imbalance', '—'],
    split_established: ['Equal-drop parallel split found', 'split', '—'],
    split_max_residual_kpa: ['Largest branch drop residual', 'r_Δp', 'kPa'],
    pump_flow_lpm: ['Pump operating flow', 'V̇_op', 'L/min'],
    pump_flow_gpm: ['Pump operating flow', 'V̇_op', 'gpm'],
    pump_pressure_kpa: ['Pump operating pressure', 'p_op', 'kPa'],
    pump_residual_kpa: ['Pump and system pressure residual at the pump point', 'r_p', 'kPa'],
    pump_flow_margin_pct: ['Pump flow margin over the required flow', 'margin', '%'],
    pump_meets_required_flow: ['Pump meets the required flow', 'meets', '—'],
    return_temp_c: ['Loop return temperature', 'T_r', '°C'],
    approach_temp_k: ['CDU approach', 'T_s − T_fws', 'K'],
    junction_temp_c: ['Junction temperature', 'Tj', 'degC'],
    junction_headroom_k: ['Junction headroom', 'T_j,max − T_j', 'K'],
    ashrae_class: ['ASHRAE TC9.9 liquid-cooling class', 'class', '—'],
    ashrae_temperature_c: ['Temperature the class is taken for', 'T', '°C'],
    ashrae_temperature_basis: ['Which temperature the class is taken for', 'basis', '—'],
    not_established: ['Not established'],
  },
  // The report passes checked loop inputs and saved results. The plotter skips
  // rows without a finite value and limit, including unresolved pump points.
  plot: () => ({
    checked: i => `direct-to-chip loop of ${i.it_load_kw} kW from ${i.supply_temp_c} °C with a ${i.target_dt_c} K rise`,
    still: 'header, CDU and quick-disconnect losses, glycol properties and the vendor cold-plate data',
    limit: {
      rows: [
        { name: 'Junction temperature', value: (i, r) => r.junction_temp_c,
          limitName: 'junction limit', limit: i => i.junction_limit_c, unit: '°C', kelvinRatio: true,
          verdict: r => r.junction_headroom_k < 0 ? 'FAIL' : 'PASS' },
        { name: 'Pump flow', value: (i, r) => r.pump_flow_lpm,
          limitName: 'required flow', limit: (i, r) => r.total_flow_lpm, unit: 'L/min', minimum: true,
          useLabels: ['Required flow', 'delivered pump flow'],
          verdict: r => r.pump_meets_required_flow ? 'PASS' : 'FAIL' },
      ],
      absent: 'No pump flow or junction temperature can be compared with a limit.',
    },
    sweep: { none: 'Each point is a nested bisection over the branches; the flow is proportional to the load, so the curve adds nothing.' },
  }),
  // reportView validates the water-loop inputs and saved result. n formats
  // finite measurements. Report every failed check even when another governs.
  answer: (i, r, n) => {
    const lines = [
      `The load requires ${n(r.mass_flow_kg_s)} kg/s (${n(r.total_flow_lpm)} L/min) of ${r.coolant}.`,
      r.split_established
        ? `The pressure drop across the branches is ${n(r.loop_pressure_drop_kpa)} kPa.`
        : 'The flow split and loop pressure drop are not established.',
    ];
    if (i.pump_curve !== undefined) {
      if (r.pump_meets_required_flow === null) lines.push('Pump flow is not established.');
      else if (!r.pump_meets_required_flow) lines.push('Pump flow is below the required minimum.');
    }
    if (i.junction_limit_c !== undefined) {
      if (r.junction_headroom_k === null) lines.push('Junction headroom is not established.');
      else if (r.junction_headroom_k < 0) lines.push('Junction temperature exceeds the limit.');
    }
    lines.push(`The ASHRAE class is ${r.ashrae_class}.`);
    return lines.join(' ');
  },
};
