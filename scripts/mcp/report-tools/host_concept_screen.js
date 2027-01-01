'use strict';

const { depthText } = require('../../../mcp-server/tools/host-concept-screen');

const words = text => String(text).replaceAll('_', ' ');

const rigDayWeight = ['Rig-day weight', 'w_rig'];
// line_sizing owns the plain key schedule (a pipe schedule), so the weight is labelled under its parents.
const scheduleWeight = ['Schedule weight', 'w_t'];

// Report entries for host_concept_screen (format in README.md).
module.exports = {
  labels: {
    water_depth_m: ['Water depth', 'h', 'm'],
    reservoir_size_mmbbl: ['Recoverable volume', 'N_r', 'MMbbl'],
    production_capacity_bopd: ['Production capacity', 'Q', 'bbl/d'],
    well_count: ['Well count', 'n', 'wells'],
    fluid_type: ['Fluid', '—', '—'],
    distance_to_infra_km: ['Distance to infrastructure', 'L', 'km'],
    workover_frequency_per_well_decade: ['Workovers per well per decade', 'f_wo', '1/well/decade'],
    per_well_rig_days: ['Rig-days per well', 'd_w', 'days'],
    selected_host: ['First-ranked concept', '—', '—'],
    governing_axis: ['Axis separating the first two', '—', '—'],
    lead_over_second: ['Composite lead over the second', 'ΔC'],
    weights: ['Axis weights', 'w', '—'],
    weights_used: ['Axis weights used', 'w', '—'],
    candidates: ['Candidate concepts', '—', '—'],
    composite: ['Composite score', 'C'],
    weighted_axis_score: ['Weighted axis score', 'W'],
    suitability: ['Suitability score', 'S'],
    schedule_weeks: ['Concept to first oil', 't_FO', 'weeks'],
    rig_days: ['Development rig-days', 'D_rig', 'days'],
    intervention_index: ['Intervention index', 'I'],
    concepts: ['Concepts, first-ranked first', '—', '—'],
    host: ['Host concept', '—', '—'],
    gated: ['Gated out', '—', '—'],
    suitability_axes: ['Suitability by axis', '—', '—'],
    depth_score: ['Depth score', 'S_h'],
    reservoir_score: ['Recoverable volume score', 'S_N'],
    distance_score: ['Distance score', 'S_L'],
    fluid_score: ['Fluid score', 'S_f'],
    normalised: ['Normalised axis scores', '—', '—'],
    schedule_score: ['Schedule score', 'N_t'],
    rig_days_score: ['Rig-day score', 'N_rig'],
    intervention_score: ['Intervention score', 'N_I'],
    'weights.schedule': scheduleWeight,
    'weights_used.schedule': scheduleWeight,
    'weights.rig_days': rigDayWeight,
    'weights_used.rig_days': rigDayWeight,
    intervention: ['Intervention weight', 'w_I'],
  },
  plot: ({ q }) => ({
    checked: i => `Host concept ranking for ${q(i, 'water_depth_m')} and ${q(i, 'reservoir_size_mmbbl')} recoverable`,
    still: 'the CAPEX and operating cost, the metocean, flow assurance, the reservoir plan and the operator\'s own concept-selection basis',
    limit: { none: 'No limit is an input: the scores rank the candidates against each other.' },
    sweep: { none: 'No sweep is drawn: the result is an order of concepts, not one quantity that varies with an input.' },
  }),
  answer: (i, r, n) => {
    const depth = depthText(i.water_depth_m, v => n(v));
    if (!r.selected_host) return `No concept passes the depth and infrastructure gates at ${depth} m.`;
    const first = `${words(r.selected_host)} ranks first for ${depth} m and ${n(i.reservoir_size_mmbbl)} MMbbl`;
    let second;
    if (r.governing_axis.startsWith('n/a')) second = 'only one concept passes the gates, so there is no second to compare';
    else if (r.governing_axis.startsWith('none')) second = 'the first two score the same on every weighted axis';
    else second = `the axis that most separates the first two is ${words(r.governing_axis)}`;
    return `${first}; ${second}. CAPEX is not scored.`;
  },
};
