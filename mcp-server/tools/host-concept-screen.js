'use strict';

// Ranks offshore host concepts (TLP, Spar, Semi, FPSO, subsea tieback, dry-tree unit) for one prospect.
// Port of digitalmodel.field_development.concept_screening.screen_concepts with the CAPEX weight fixed at 0, and
// of the suitability helpers of digitalmodel.field_development.concept_selection (_depth_score, _reservoir_score,
// _distance_score, _fluid_score, _composite_score). The engine's CAPEX axis rests on unsourced screening
// assumptions (capex_estimator.estimate_capex says so), so it is neither scored nor returned (aceengineer-website#818).

const { RefusedInput } = require('./common');
const { pyRound } = require('../numeric');

const HOSTS = ['TLP', 'Spar', 'Semi', 'FPSO', 'Subsea_Tieback', 'Dry_Tree_Unit']; // HostType order, the engine's default candidates

// concept_selection: hard and optimal depth bands [m].
const DEPTH_LIMITS = {
  TLP: [300, 1800], Spar: [1200, 3000], Semi: [600, 2500], FPSO: [600, 3000], Subsea_Tieback: [100, 3000], Dry_Tree_Unit: [900, 2600],
};
const OPTIMAL_DEPTH = {
  TLP: [500, 1600], Spar: [1500, 2500], Semi: [1000, 2200], FPSO: [800, 2500], Subsea_Tieback: [100, 2000], Dry_Tree_Unit: [1100, 2400],
};
const FLUID_SCORE = {
  gas: { FPSO: 95, Semi: 85, Spar: 75, TLP: 65, Subsea_Tieback: 70, Dry_Tree_Unit: 75 },
  oil: { TLP: 90, Semi: 85, Spar: 85, FPSO: 80, Subsea_Tieback: 80, Dry_Tree_Unit: 88 },
};

// concept_screening data/concept_params.yml (basis generic_gom_2024), schedule, rig-days and intervention axes.
const PARAMS = {
  basis: 'generic_gom_2024',
  base_phase_weeks: 260,
  per_well_weeks: 9,
  schedule_mult: { TLP: 1.0, Spar: 1.05, Semi: 1.1, FPSO: 1.2, Subsea_Tieback: 0.55, Dry_Tree_Unit: 1.15 },
  per_well_rig_days: 95,
  rig_factor: { TLP: 1.0, Spar: 1.02, Semi: 1.05, FPSO: 1.1, Subsea_Tieback: 1.15, Dry_Tree_Unit: 0.98 },
  access_factor: { TLP: 1.0, Spar: 1.05, Semi: 1.45, FPSO: 1.5, Subsea_Tieback: 1.7, Dry_Tree_Unit: 1.0 },
  default_workover_per_well_decade: 1.5,
};
const DEFAULT_WEIGHTS = { schedule: 0.25, rig_days: 0.15, intervention: 0.25 };
const AXES_BLEND = 0.85;
const SUITABILITY_BLEND = 0.15;
const NO_SEPARATING_AXIS = 'none: the first two score the same on every weighted axis';
const NO_FEASIBLE = 'n/a (no feasible concept)';
const SINGLE = 'n/a (single candidate)';

const weight = { type: 'number', minimum: 0, maximum: 100, description: '[dimensionless]' };
const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['water_depth_m', 'reservoir_size_mmbbl', 'production_capacity_bopd', 'well_count', 'fluid_type'],
  properties: {
    water_depth_m: { type: 'number', exclusiveMinimum: 0, maximum: 4000, description: '[m]' },
    reservoir_size_mmbbl: { type: 'number', exclusiveMinimum: 0, maximum: 20000, description: 'recoverable [MMbbl]' },
    production_capacity_bopd: { type: 'number', exclusiveMinimum: 0, maximum: 2e6, description: '[bbl/day]' },
    well_count: { type: 'integer', minimum: 1, maximum: 200, description: '[wells]' },
    fluid_type: { type: 'string', enum: ['oil', 'gas', 'condensate'] },
    distance_to_infra_km: { type: 'number', minimum: 0, maximum: 1000, description: 'omit when none [km]' },
    workover_frequency_per_well_decade: { type: 'number', minimum: 0, maximum: 20, description: 'default 1.5 [1/well/decade]' },
    per_well_rig_days: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'default 95 [day]' },
    weights: {
      type: 'object',
      additionalProperties: false,
      properties: { schedule: weight, rig_days: weight, intervention: weight },
    },
    candidates: { type: 'array', minItems: 1, maxItems: 6, items: { type: 'string', enum: HOSTS } },
  },
};

// Fields the report reads from a saved reply, each refused when missing. A small positive duration can round to zero.
const score = { type: 'number', minimum: 0, maximum: 100, description: '[dimensionless]' };
const resultSchema = {
  type: 'object',
  required: ['selected_host', 'governing_axis', 'lead_over_second', 'weights_used', 'concepts'],
  properties: {
    selected_host: { enum: [...HOSTS, null] },
    governing_axis: { enum: ['schedule', 'rig_days', 'intervention', NO_SEPARATING_AXIS, NO_FEASIBLE, SINGLE] },
    lead_over_second: { ...score, type: ['number', 'null'] },
    weights_used: { ...inputSchema.properties.weights, required: Object.keys(DEFAULT_WEIGHTS) },
    concepts: {
      ...inputSchema.properties.candidates,
      items: {
        type: 'object',
        required: ['host', 'gated', 'rank', 'composite', 'weighted_axis_score', 'suitability', 'suitability_axes',
          'schedule_weeks', 'rig_days', 'intervention_index', 'normalised', 'reason'],
        properties: {
          host: inputSchema.properties.candidates.items,
          gated: { type: 'boolean' },
          rank: { type: 'integer', minimum: 1, maximum: 6 },
          composite: score,
          weighted_axis_score: score,
          suitability: score,
          suitability_axes: {
            type: 'object',
            required: ['depth_score', 'reservoir_score', 'distance_score', 'fluid_score'],
            properties: { depth_score: score, reservoir_score: score, distance_score: score, fluid_score: score },
          },
          schedule_weeks: { type: 'number', minimum: 0, description: '[weeks]' },
          rig_days: { type: 'number', minimum: 0, description: '[days]' },
          intervention_index: { type: 'number', minimum: 0, description: '[dimensionless]' },
          normalised: {
            type: 'object',
            required: ['schedule_score', 'rig_days_score', 'intervention_score'],
            properties: { schedule_score: score, rig_days_score: score, intervention_score: score },
          },
          reason: { type: ['string', 'null'], maxLength: 200 },
        },
      },
    },
  },
};

const plain = value => Number(value.toPrecision(6)).toLocaleString('en-US', { maximumFractionDigits: 6 });

function crossCheck(args) {
  if (args.candidates && new Set(args.candidates).size !== args.candidates.length) {
    return 'candidates: name each host once';
  }
  const w = { ...DEFAULT_WEIGHTS, ...(args.weights || {}) };
  if (w.schedule + w.rig_days + w.intervention === 0) {
    return 'weights: at least one of schedule, rig_days and intervention must be above 0';
  }
  return null;
}

// concept_selection._depth_score
function depthScore(host, depth) {
  const [lo, hi] = DEPTH_LIMITS[host];
  if (depth < lo || depth > hi) return 0;
  const [optLo, optHi] = OPTIMAL_DEPTH[host];
  if (optLo <= depth && depth <= optHi) return 100;
  if (depth < optLo) return 60 + 40 * (depth - lo) / Math.max(optLo - lo, 1);
  return 60 + 40 * (hi - depth) / Math.max(hi - optHi, 1);
}

// concept_selection._reservoir_score
function reservoirScore(host, mmbbl) {
  if (host === 'Subsea_Tieback') {
    if (mmbbl <= 50) return 100;
    if (mmbbl <= 150) return 100 - 50 * ((mmbbl - 50) / (150 - 50));
    return Math.max(5, 50 - (mmbbl - 150) / 10);
  }
  if (mmbbl < 50) return 30;
  if (mmbbl < 200) return 60 + 40 * (mmbbl - 50) / (200 - 50);
  return 100;
}

// concept_selection._distance_score
function distanceScore(host, km) {
  if (host === 'Subsea_Tieback') {
    if (km === null) return 0;
    if (km <= 15) return 100;
    if (km <= 30) return 100 - 40 * ((km - 15) / (30 - 15));
    if (km <= 60) return 60 - 55 * ((km - 30) / (60 - 30));
    return Math.max(0, 5 - (km - 60) * 0.1);
  }
  if (km === null) return 70;
  if (km < 10) return 60;
  return 80;
}

const fluidScore = (host, fluid) => FLUID_SCORE[fluid === 'oil' ? 'oil' : 'gas'][host];

// concept_selection._composite_score, through concept_screening._suitability
function suitability(host, axes, distance) {
  if (axes.depth === 0) return 0;
  if (host === 'Subsea_Tieback' && distance === null) return 0;
  return 0.40 * axes.depth + 0.30 * axes.reservoir + 0.20 * axes.distance + 0.10 * axes.fluid;
}

// Python 3.12 sum() of floats: Neumaier compensated summation (CPython builtin_sum_impl), as in
// tolerance-stackup-1d.js. Plain left-to-right addition can land on the other side of a rounding tie.
function pySum(values) {
  let total = 0.0;
  let c = 0.0;
  for (const x of values) {
    const t = total + x;
    if (Math.abs(total) >= Math.abs(x)) c += (total - t) + x;
    else c += (x - t) + total;
    total = t;
  }
  return c !== 0 && Number.isFinite(c) ? total + c : total;
}

// common.limits.display_round(value, 2, 0.0) for a value >= 0
function displayRound(value) {
  if (value === 0) return 0;
  for (let n = 2; n <= 12; n++) {
    const shown = pyRound(value, n);
    if (shown > 0) return shown;
  }
  return value;
}

// concept_screening._normalise_lower_is_better
function normalise(value, lo, hi) {
  if (hi <= lo) return 100;
  const frac = (value - lo) / (hi - lo);
  return pyRound(Math.max(0, Math.min(100, 100 * (1 - frac))), 2);
}

const DEPTH_EDGES = [...new Set(Object.values(DEPTH_LIMITS).flat())];

// A depth that rounds to a band edge without being that edge keeps all its digits,
// so that 3000.001 m never reads as 3,000 m. `format` is the caller's number format.
function depthText(depth, format = plain, edges = DEPTH_EDGES) {
  return edges.some(edge => edge !== depth && format(edge) === format(depth)) ? String(depth) : format(depth);
}

function gateReason(host, axes, depth, distance) {
  const [lo, hi] = DEPTH_LIMITS[host];
  const shown = depthText(depth, plain, [lo, hi]);
  if (axes.depth === 0) return `gated: ${shown} m is outside its depth limits of ${plain(lo)} to ${plain(hi)} m`;
  if (host === 'Subsea_Tieback' && distance === null) return 'gated: no receiving infrastructure was given';
  return null;
}

function compute(args) {
  const distance = args.distance_to_infra_km === undefined ? null : args.distance_to_infra_km;
  const wells = args.well_count;
  const workover = args.workover_frequency_per_well_decade === undefined
    ? PARAMS.default_workover_per_well_decade : args.workover_frequency_per_well_decade;
  const perWellRig = args.per_well_rig_days === undefined ? PARAMS.per_well_rig_days : args.per_well_rig_days;
  const weights = { ...DEFAULT_WEIGHTS, ...(args.weights || {}) };
  // The engine's weights in its own order (capex, schedule, rig_days, intervention), capex fixed at 0.
  const totalW = pySum([0, weights.schedule, weights.rig_days, weights.intervention]);
  const hosts = args.candidates ? [...args.candidates] : HOSTS;

  const raw = hosts.map(host => {
    const axes = {
      depth: depthScore(host, args.water_depth_m),
      reservoir: reservoirScore(host, args.reservoir_size_mmbbl),
      distance: distanceScore(host, distance),
      fluid: fluidScore(host, args.fluid_type),
    };
    return {
      host,
      axes,
      suit: suitability(host, axes, distance),
      schedule: pyRound(PARAMS.base_phase_weeks * PARAMS.schedule_mult[host] + wells * PARAMS.per_well_weeks, 1),
      rig: pyRound(wells * perWellRig * PARAMS.rig_factor[host], 1),
      intervention: pyRound(PARAMS.access_factor[host] * workover * wells, 3),
    };
  });
  const span = key => [Math.min(...raw.map(r => r[key])), Math.max(...raw.map(r => r[key]))];
  const [sLo, sHi] = span('schedule');
  const [rLo, rHi] = span('rig');
  const [iLo, iHi] = span('intervention');

  const ranked = raw.map(r => {
    const norm = {
      schedule: normalise(r.schedule, sLo, sHi),
      rig_days: normalise(r.rig, rLo, rHi),
      intervention: normalise(r.intervention, iLo, iHi),
    };
    // sum() over the engine's axis order schedule, rig_days, capex (weight 0), intervention.
    const weighted = pySum([weights.schedule * norm.schedule, weights.rig_days * norm.rig_days, 0,
      weights.intervention * norm.intervention]) / totalW;
    const gated = r.suit <= 0;
    const composite = gated ? 0 : AXES_BLEND * weighted + SUITABILITY_BLEND * r.suit;
    return {
      host: r.host,
      gated,
      composite: pyRound(composite, 2),
      weighted_axis_score: pyRound(weighted, 2),
      suitability: displayRound(r.suit),
      suitability_axes: { depth_score: r.axes.depth, reservoir_score: r.axes.reservoir, distance_score: r.axes.distance, fluid_score: r.axes.fluid },
      schedule_weeks: r.schedule,
      rig_days: r.rig,
      intervention_index: r.intervention,
      normalised: { schedule_score: norm.schedule, rig_days_score: norm.rig_days, intervention_score: norm.intervention },
      reason: gateReason(r.host, r.axes, args.water_depth_m, distance),
    };
  });
  ranked.sort((a, b) => (a.gated - b.gated) || (b.composite - a.composite) || (a.host < b.host ? -1 : a.host > b.host ? 1 : 0));
  ranked.forEach((r, i) => { r.rank = i + 1; });

  // concept_screening._governing_axis over the feasible concepts.
  const feasible = ranked.filter(r => !r.gated);
  let governing;
  if (feasible.length === 0) governing = NO_FEASIBLE;
  else if (feasible.length < 2) governing = SINGLE;
  else {
    const [top, second] = feasible;
    governing = NO_SEPARATING_AXIS; // the engine's capex entry, weight 0, holds when no other axis is above 0
    let best = 0;
    for (const axis of ['schedule', 'rig_days', 'intervention']) {
      const delta = weights[axis] * Math.abs(top.normalised[`${axis}_score`] - second.normalised[`${axis}_score`]);
      if (delta > best) { governing = axis; best = delta; }
    }
  }
  const lead = feasible.length >= 2 ? feasible[0].composite - feasible[1].composite : null;

  const warnings = [];
  const gatedHosts = ranked.filter(r => r.gated);
  if (feasible.length === 0) {
    warnings.push('No candidate passes the depth and infrastructure gates: no concept is ranked.');
  } else if (gatedHosts.length) {
    warnings.push(`Gated out (composite 0): ${gatedHosts.map(r => `${r.host} (${r.reason.replace('gated: ', '')})`).join('; ')}.`);
  }
  if (feasible.length && feasible[0].host === 'Dry_Tree_Unit') {
    warnings.push('Dry_Tree_Unit ranks first, but its schedule, rig-day and access factors are engineering assumptions '
      + 'of the engine with no operating analogue.');
  }
  if (args.water_depth_m > 3000) {
    warnings.push(`${depthText(args.water_depth_m)} m is deeper than every host depth band of the engine (to 3,000 m).`);
  }

  return {
    result: {
      selected_host: feasible.length ? feasible[0].host : null,
      governing_axis: governing,
      lead_over_second: lead,
      weights_used: { schedule: weights.schedule, rig_days: weights.rig_days, intervention: weights.intervention },
      concepts: ranked,
    },
    method: 'Each candidate gets a suitability score S = 0.4 depth + 0.3 reservoir + 0.2 distance + 0.1 fluid (each 0-100, from '
      + 'piecewise-linear bands); S = 0 outside the hard depth band, or for a tieback with no infrastructure, gates the host out. '
      + 'Three decision axes are computed: schedule = 260 x concept factor + 9 x wells (weeks), rig-days = wells x per-well '
      + 'rig-days x concept factor, intervention index = access factor x workovers per well per decade x wells. Each axis is '
      + 'normalised over the candidates, 100 for the lowest and 0 for the highest. The weighted mean W of the three uses the '
      + 'user weights; composite = 0.85 W + 0.15 S. The governing axis is the weighted axis that most separates the first two.',
    references: [
      'digitalmodel field_development concept_selection and concept_screening (W6), parameter file concept_params.yml, basis generic_gom_2024',
    ],
    assumptions: [
      'CAPEX is not scored: the engine\'s CAPEX estimate rests on unsourced screening assumptions, so its axis weight is 0 '
        + 'and no cost is returned. Every cost comparison is the user\'s own.',
      'The depth bands, reservoir and distance thresholds, fluid scores, schedule factors, rig-day factors and access factors '
        + `are the engine's generic Gulf of Mexico defaults (${PARAMS.basis}); no value carries a cited per-value source.`,
      `Workovers per well per decade: ${plain(workover)}${args.workover_frequency_per_well_decade === undefined ? ' (engine default)' : ''}; `
        + `rig-days per well: ${plain(perWellRig)}${args.per_well_rig_days === undefined ? ' (engine default)' : ''}.`,
      distance === null ? 'No receiving infrastructure: the subsea tieback is gated out.'
        : `Distance to infrastructure ${plain(distance)} km.`,
      'Production rate does not change the schedule, rig-day or intervention axes; in the engine it enters only the CAPEX axis, which is left out.',
    ],
    validity_range: [
      'A rule-based screening ranking. No reservoir, flow-assurance, structural or cost study; it selects no concept and '
        + 'approves no design or investment.',
      'The ranking has not been compared with public as-built field choices.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  water_depth_m: 1500,
  reservoir_size_mmbbl: 300,
  production_capacity_bopd: 120000,
  well_count: 8,
  fluid_type: 'oil',
  distance_to_infra_km: 80,
};

module.exports = {
  name: 'host_concept_screen',
  depthText,
  title: 'Host concept screen: rank TLP, spar, semi, FPSO and tieback',
  listDescription: 'Rank host concepts by depth, size, distance and fluid, schedule, rig-days, intervention. No CAPEX.',
  description: 'Ranks offshore host concepts on depth, size, distance and fluid, schedule, rig-days, intervention; no CAPEX.',
  inputSchema,
  resultSchema,
  crossCheck,
  compute,
  portedFrom: [
    'digitalmodel.field_development.concept_screening.screen_concepts',
    'digitalmodel.field_development.concept_selection._composite_score',
  ],
  source: 'mcp-server/tools/host-concept-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand arithmetic of the engine rules for the tool example (1500 m, 300 MMbbl oil, 8 wells, 80 km): TLP '
        + 'schedule 332 weeks, 760 rig-days, intervention index 12, suitability 95, composite 74.31. No published ranking is pinned.',
    },
    known_limits: [
      'Scores rest on generic Gulf of Mexico defaults without a per-value source; the order can change with other defaults.',
      'CAPEX is left out, so a cheaper concept is not favoured; the direction of the error depends on the field.',
      'Not compared with public as-built host choices.',
    ],
  },
  catalog: {
    label: { text: 'host concept screen', intro: 'rank host concepts for a prospect' },
    page: {
      summary: 'Ranks TLP, spar, semi-submersible, FPSO, subsea tieback and dry-tree unit for one prospect from water depth, '
        + 'recoverable volume, distance to infrastructure, fluid, well count and the user\'s axis weights. It returns each '
        + 'concept\'s suitability, schedule, rig-day and intervention scores, the gates, and the axis that separates the first '
        + 'two. CAPEX is not scored. Screening only.',
      basis: 'rule-based scores and generic Gulf of Mexico defaults as implemented by digitalmodel field_development',
      example: 'A prospect lies in 1,500 m of water with 300 million barrels of recoverable oil, 8 wells, a capacity of '
        + '120,000 bbl/day and the nearest infrastructure 80 km away. Rank the host concepts.',
    },
  },
};
