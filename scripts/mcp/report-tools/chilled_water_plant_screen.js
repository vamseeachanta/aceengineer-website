'use strict';

const { validate } = require('../../../mcp-server/validate');
const { RefusedInput } = require('../../../mcp-server/tools/common');
const { inputSchema, crossCheck } = require('../../../mcp-server/tools/chilled-water-plant-screen');

// This tool takes IT and other heat together in it_load_kw. Cooling redundancy uses the shared label.
const loadLabel = 'Total loop heat load';

module.exports = {
  // Each group prefixes its rows and supplies any units that depend on the equipment.
  groups: {
    chillers: { installed_capacity: 'kW', spare_capacity: 'kW', spare_capacity_one_unit_out: 'kW' },
    pumps: { installed_capacity: 'm³/s', spare_capacity: 'm³/s', spare_capacity_one_unit_out: 'm³/s' },
    main: {},
    branch: {},
  },
  labels: {
    'chilled_water_plant_screen.inputs.it_load_kw': [loadLabel, 'Q', 'kW'],
    supply_c: ['Chilled-water supply temperature', 'T_s', '°C'],
    return_c: ['Chilled-water return temperature', 'T_r', '°C'],
    chiller_capacity_kw: ['Capacity of one chiller', 'Q_ch', 'kW'],
    redundancy: ['Plant redundancy'],
    'chilled_water_plant_screen.redundancy': ['Redundancy'],
    'chilled_water_plant_screen.required': ['Units required'],
    pump_capacity_m3_s: ['Flow of one pump', 'Q_p', 'm³/s'],
    velocity_limit_m_s: ['Velocity limit by service', 'V_lim', 'm/s'],
    candidate_bores_m: ['Candidate internal bores', 'D', 'm'],
    main: ['Main pipe'],
    'chilled_water_plant_screen.branch': ['Branch pipe'],
    'chilled_water_plant_screen.inputs.branch': ['Branch pipe'],
    roughness_m: ['Absolute roughness', 'ε', 'm'],
    friction_factor: ['Darcy friction factor', 'f', '—'],
    minor_loss_k: ['Sum of fitting loss coefficients', 'ΣK', '—'],
    branch_flow_fraction: ['Share of the plant flow in the branch', 'x_b', '1'],
    fixed_head_m: ['Chiller, coil and valve head', 'H_fix', 'm'],
    pump_efficiency: ['Pump efficiency', 'η', '1'],
    water: ['Water properties at the mean temperature', 'water', '—'],
    temperature_c: ['Mean water temperature', 'T_m', '°C'],
    cp_j_kgk: ['Specific heat capacity', 'c_p', 'J/(kg K)'],
    dynamic_viscosity_pa_s: ['Dynamic viscosity', 'μ', 'Pa s'],
    flow: ['Chilled-water flow', 'flow', '—'],
    delta_t_k: ['Supply to return temperature rise', 'ΔT', 'K'],
    mass_flow_kg_s: ['Mass flow', 'ṁ', 'kg/s'],
    volume_flow_l_s: ['Volume flow', 'Q_v', 'L/s'],
    volume_flow_gpm: ['Volume flow', 'Q_gpm', 'US gpm'],
    chillers: ['Chillers'],
    pumps: ['Pumps'],
    installed: ['Units installed'],
    installed_capacity: ['Installed capacity', 'C_inst', '—'],
    spare_capacity: ['Spare capacity above the duty', 'C_spare', '—'],
    spare_capacity_one_unit_out: ['Spare capacity with one unit out', 'C_spare,1', '—'],
    velocity_m_s: ['Mean velocity', 'V', 'm/s'],
    'chilled_water_plant_screen.flow_m3_s': ['Pipe flow', 'Q', 'm³/s'],
    reynolds: ['Reynolds number', 'Re', '—'],
    friction_head_m: ['Friction head loss', 'h_f', 'm'],
    minor_head_m: ['Fitting head loss', 'h_m', 'm'],
    head_loss_m: ['Head loss', 'h', 'm'],
    pump_head_m: ['Pump head', 'H', 'm'],
    pump_power: ['Pump power', 'pump power', '—'],
    hydraulic_power_w: ['Hydraulic power', 'P_h', 'W'],
    shaft_power_w: ['Pump shaft power', 'P_s', 'W'],
  },
  plot: ({ q }) => ({
    // Saved inputs must satisfy the same schema and cross-field checks as a plant call.
    checked(i) {
      const invalid = validate(inputSchema, i) || crossCheck(i);
      if (invalid) throw new RefusedInput(invalid);
      return `Chilled-water plant and loop sizing for ${q(i, 'it_load_kw')} of ${loadLabel.toLowerCase()}`;
    },
    still: 'the velocity limit basis, equipment pressure drops, glycol properties and the redundancy the site requires',
    limit: { none: 'The velocity limit only selects the bore; no head or power limit is an input.' },
    sweep: { input: 'it_load_kw', xName: loadLabel, span: [0.5, 1.5], y: 'pump_head_m' },
  }),
  answer: (i, r, n) => (r.pump_head_m === null
    ? `Chilled-water flow is ${n(r.flow.volume_flow_l_s)} L/s; a pipe could not be sized, so pump head and power are not established.`
    : `Chilled-water flow is ${n(r.flow.volume_flow_l_s)} L/s on ${r.chillers.installed} chillers (${r.chillers.redundancy}); `
      + `pump head ${n(r.pump_head_m)} m, shaft power ${n(r.pump_power.shaft_power_w)} W.`),
};
