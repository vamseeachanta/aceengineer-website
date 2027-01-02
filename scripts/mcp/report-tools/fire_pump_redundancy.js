'use strict';

module.exports = {
  labels: {
    pump_systems: ['Fire-water pump systems'],
    'fire_pump_redundancy.name': ['Pump system'],
    head_m: ['Pump head at the stated flow', 'H', 'm'],
    common_mode: ['Common-mode sources'],
    required_independent_systems: ['Independent systems required', 'N', '—'],
    capacity_fraction: ['Demand fraction per system', 'f', '—'],
    redundancy_basis: ['Basis for pump redundancy'],
    pump_redundancy: ['Pump redundancy check'],
    required_flow_m3_h: ['Flow required per system', 'f Q', 'm³/h'],
    required_head_m: ['Required discharge head', 'H_req', 'm'],
    independent_set: ['Largest independent set'],
    meets_requirement: ['Requirement met'],
    shortfall: ['Independent systems still needed', 'ΔN', '—'],
    common_mode_pairs: ['Pairs sharing a source'],
    criteria: ['Criteria supplied by the caller'],
  },
  plot: ({ q }) => ({
    nestedVerdict: r => r.pump_redundancy.meets_requirement,
    checked: i => `Independent fire pump systems for ${q(i, 'demand_m3_h')} at ${q(i, 'pump_discharge_pressure_kpa')}`,
    still: 'the cited pump curves, physical separation, start reliability and any shared sources omitted',
    limit: [{
      name: 'Independent systems available', value: (i, r) => r.pump_redundancy.independent_set.length,
      limitName: 'systems required', limit: i => i.required_independent_systems, unit: 'systems', minimum: true,
    }],
    sweep: { none: 'Each pump record gives only one flow and head point.' },
  }),
  answer: (i, { pump_redundancy: check }, n) => {
    const verdict = check.meets_requirement
      ? 'The requirement is met.'
      : `The requirement is unmet. The shortfall is ${check.shortfall}.`;
    return `${verdict} At ${n(check.required_flow_m3_h)} m³/h and ${n(check.required_head_m)} m head per system, `
      + `the independent count is ${check.independent_set.length} against a minimum of ${i.required_independent_systems}.`;
  },
};
