'use strict';

// Report entries for fire_water_demand_screen (format in README.md).
module.exports = {
  labels: {
    hazard_class: ['Occupancy hazard class', 'class', '—'],
    criteria: ['Design criteria', 'criteria', '—'],
    system_type: ['Sprinkler system type', 'system', '—'],
    design_area_ft2: ['Design area', 'A', 'ft²'],
    ceiling_height_ft: ['Ceiling height', 'H', 'ft'],
    supervised_monitored: ['Alarms supervised and monitored', 'supervised', '—'],
    hose_from_tank: ['Tank also serves hose streams', 'hose from tank', '—'],
    overage_factor: ['Hydraulic overage on density x area', 'k_o', '-'],
    sprinkler_flow_gpm: ['Sprinkler flow', 'Q_s', 'gpm'],
    sprinkler_k: ['Remote sprinkler K-factor', 'K', 'gpm/psi^0.5'],
    sprinkler_coverage_ft2: ['Remote sprinkler coverage', 'A_s', 'ft²'],
    path_length_ft: ['Feed path length', 'L', 'ft'],
    path_equivalent_length_ft: ['Equivalent length of fittings', 'L_eq', 'ft'],
    path_diameter_in: ['Feed pipe inside diameter', 'd', 'in'],
    path_c_factor: ['Hazen-Williams C', 'C', '-'],
    path_elevation_ft: ['Remote sprinkler above the base of riser', 'dz', 'ft'],
    density_gpm_ft2: ['Design density', 'D', 'gpm/ft²'],
    hose_allowance_gpm: ['Hose allowance', 'Q_h', 'gpm'],
    total_flow_gpm: ['Total demand', 'Q', 'gpm'],
    duration_min: ['Duration', 'T', 'min'],
    tank_volume_gal: ['Tank volume', 'V', 'gal'],
    tank_volume_m3: ['Tank volume', 'V', 'm³'],
    total_flow_m3_h: ['Total demand', 'Q', 'm³/h'],
    end_sprinkler_flow_gpm: ['Remote sprinkler flow', 'q', 'gpm'],
    end_sprinkler_pressure_psi: ['Remote sprinkler pressure', 'p_end', 'psi'],
    friction_loss_psi: ['Friction loss over the feed path', 'p_f', 'psi'],
    elevation_psi: ['Elevation pressure', 'p_z', 'psi'],
    base_of_riser_pressure_psi: ['Base-of-riser pressure', 'p_base', 'psi'],
  },
  plot: () => ({
    checked: i => `fire water demand of a ${i.hazard_class} ${i.system_type || 'wet'} sprinkler system`,
    still: 'a sprinkler-by-sprinkler hydraulic calculation, storage protection, pump curves and the supply test curve',
    limit: { none: 'No limit is an input: the tool returns the demand, not a check against a supply.' },
    sweep: { none: 'The example sits at the NFPA 13 design point with no overage; the demand is a table lookup and a product, not a curve.' },
  }),
  answer: (i, r, n) => `${r.criteria === 'ufc_3_600_01' ? 'UFC 3-600-01' : 'NFPA 13-2019'} gives ${n(r.density_gpm_ft2)} gpm/ft² `
    + `over ${n(r.design_area_ft2)} ft², ${n(r.total_flow_gpm)} gpm with hose for ${n(r.duration_min)} min: `
    + `a tank of ${n(r.tank_volume_gal)} gal (${n(r.tank_volume_m3)} m³).`,
};
