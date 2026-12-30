'use strict';

// Property spec for host_concept_screen; the format is in _helpers.js.
const { uniform, pick, notBelow } = require('./_helpers');

const byHost = result => Object.fromEntries(result.concepts.map(r => [r.host, r]));

module.exports = {
  cases: r => ({
    water_depth_m: uniform(r, 150, 3000),
    reservoir_size_mmbbl: uniform(r, 10, 1000),
    production_capacity_bopd: uniform(r, 10000, 250000),
    well_count: pick(r, [2, 6, 12, 24]),
    fluid_type: pick(r, ['oil', 'gas', 'condensate']),
    distance_to_infra_km: uniform(r, 0, 200),
  }),
  dirs: {},
  paths: [
    // Production capacity enters only the engine's CAPEX axis, which the tool leaves out: doubling it changes nothing.
    args => ({
      args: { ...args, production_capacity_bopd: args.production_capacity_bopd * 2 },
      check: (a, b) => JSON.stringify(a) === JSON.stringify(b),
    }),
    // More wells never shorten a concept's schedule or lower its rig-days or intervention index.
    args => ({
      args: { ...args, well_count: args.well_count + 1 },
      check: (a, b) => {
        const before = byHost(a);
        return b.concepts.every(r => notBelow(r.schedule_weeks, before[r.host].schedule_weeks)
          && notBelow(r.rig_days, before[r.host].rig_days)
          && notBelow(r.intervention_index, before[r.host].intervention_index));
      },
    }),
  ],
};
