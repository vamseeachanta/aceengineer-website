'use strict';

// Generation capacity reliability: capacity outage probability table, loss-of-load probability and an N+k check.
// Port of digitalmodel.power.generation_screens.generation_capacity_reliability (#8071, part of digitalmodel#8065),
// with the same order of arithmetic. Forced outage rates are user inputs; no IEEE 493 values are held.

const HOURS_PER_YEAR = 8760.0;
const MAX_UNITS = 24;
// Distinct outage states (rows of the table); identical units give n + 1, distinct ones up to 2^n.
const MAX_ROWS = 512;

const REFERENCES = [
  'Billinton and Allan, Reliability Evaluation of Power Systems, 2nd ed. (1996), '
    + 'chapter 2: two-state unit model and capacity outage probability table',
  'Forced outage rates: user supplied (IEEE 493 values not held here: not established)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['unit_ratings_mw', 'forced_outage_rates', 'load_mw'],
  properties: {
    unit_ratings_mw: {
      type: 'array', minItems: 1, maxItems: MAX_UNITS,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 10000 },
      description: 'Rating of each generating unit [MW]',
    },
    forced_outage_rates: {
      type: 'array', minItems: 1, maxItems: MAX_UNITS,
      items: { type: 'number', minimum: 0, maximum: 1 },
      description: 'Forced outage rate of each unit, in the order of unit_ratings_mw, from your data source [-]',
    },
    load_mw: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: 'Constant load to be served [MW]' },
    n_plus_k: {
      type: 'integer', minimum: 0, maximum: MAX_UNITS - 1,
      description: 'Number of the largest units out in the deterministic check, default 1 [-]',
    },
  },
};

// digitalmodel rounds the summed outage to 9 decimals as the table key: round(out + c, 9).
const key = x => Number(x.toFixed(9));

function rowCount(ratings) {
  let states = new Set([0]);
  for (const c of ratings) {
    const next = new Set(states);
    for (const out of states) next.add(key(out + c));
    states = next;
    if (states.size > MAX_ROWS) return states.size;
  }
  return states.size;
}

function crossCheck(a) {
  const n = a.unit_ratings_mw.length;
  if (a.forced_outage_rates.length !== n) return `forced_outage_rates: give one forced outage rate per unit (${n})`;
  if ((a.n_plus_k ?? 1) >= n) return `n_plus_k: must be smaller than the number of units (${n})`;
  if (rowCount(a.unit_ratings_mw) > MAX_ROWS) {
    return `unit_ratings_mw: the capacity outage table would have more than ${MAX_ROWS} rows; group identical units`;
  }
  return null;
}

// digitalmodel capacity_outage_table: recursive addition of one unit at a time, insertion order kept.
function outageTable(ratings, fors) {
  let table = new Map([[0, 1.0]]);
  ratings.forEach((c, i) => {
    const q = fors[i];
    const next = new Map();
    for (const [out, prob] of table) {
      next.set(out, (next.get(out) ?? 0.0) + prob * (1.0 - q));
      const k = key(out + c);
      next.set(k, (next.get(k) ?? 0.0) + prob * q);
    }
    table = next;
  });
  const installed = ratings.reduce((s, c) => s + c, 0);
  const rows = [];
  let cum = 0.0;
  for (const out of [...table.keys()].sort((x, y) => y - x)) {
    cum += table.get(out);
    rows.push({ capacity_out_mw: out, capacity_available_mw: installed - out, probability: table.get(out), cumulative_probability: cum });
  }
  return rows.reverse();
}

// One tolerance for every capacity-against-load comparison, as _MW_TOL in digitalmodel (#8118).
const MW_TOL = 1e-9;

function compute(a) {
  const ratings = a.unit_ratings_mw;
  const fors = a.forced_outage_rates;
  const load = a.load_mw;
  const k = a.n_plus_k ?? 1;
  const table = outageTable(ratings, fors);
  const installed = ratings.reduce((s, c) => s + c, 0);
  let lolp = 0;
  for (const row of table) if (row.capacity_available_mw < load - MW_TOL) lolp += row.probability;
  const expected = ratings.reduce((s, c, i) => s + c * (1.0 - fors[i]), 0);
  const largest = [...ratings].sort((x, y) => y - x).slice(0, k).reduce((s, c) => s + c, 0);
  const after = installed - largest;
  const warnings = [];
  if (installed < load - MW_TOL) warnings.push(`installed capacity ${installed.toFixed(3)} MW is below the load ${load.toFixed(3)} MW`);
  warnings.push('independent two-state units: common-cause outages, fuel supply, derated states '
    + 'and planned maintenance are not modelled; each raises the true LOLP');

  return {
    result: {
      installed_capacity_mw: installed,
      load_mw: load,
      capacity_outage_table: table,
      loss_of_load_probability: lolp,
      probability_load_served: 1.0 - lolp,
      loss_of_load_expectation_h_per_yr_constant_load: lolp * HOURS_PER_YEAR,
      expected_available_capacity_mw: expected,
      expected_capacity_availability: expected / installed,
      n_plus_k: { k, capacity_after_outage_mw: after, margin_mw: after - load, passes: after >= load - MW_TOL },
    },
    method: 'Each unit is in service, or on forced outage with probability equal to its forced outage rate, independently '
      + 'of the others. The exact capacity outage probability table is built by adding one unit at a time: P\'(X) = '
      + 'P(X) (1 - q) + P(X - C) q (Billinton and Allan 1996, chapter 2). Loss-of-load probability at a constant load is the '
      + 'probability that available capacity is below the load; times 8760 h it is the loss-of-load expectation for that '
      + 'load all year. Expected available capacity is the sum of C (1 - q). The N+k check removes the k largest units.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'Billinton and Allan, Reliability Evaluation of Power Systems', publisher: 'Plenum Press', revision: '2nd ed. (1996)',
      section: 'chapter 2 (generating capacity, basic probability methods)',
      note: 'Method locator as ported by digitalmodel power.generation_screens (#8071); no forced outage rate values.',
    }],
    assumptions: [
      'Two-state units (in service or on forced outage), independent of one another.',
      'Constant load all year for the loss-of-load expectation; a load duration curve gives a lower value.',
    ],
    validity_range: [
      'Screening of generating capacity adequacy; not a utility-grade adequacy study.',
      `Up to ${MAX_UNITS} units and ${MAX_ROWS} distinct outage states.`,
      'Forced outage rates come from the caller with their source (IEEE 493 values are not held: not established).',
    ],
    warnings,
  };
}

// Synthetic hand-check plant: two 50 MW units at a forced outage rate of 0.02 serving 60 MW.
const EXAMPLE = { unit_ratings_mw: [50, 50], forced_outage_rates: [0.02, 0.02], load_mw: 60, n_plus_k: 1 };

module.exports = {
  name: 'generation_capacity_reliability',
  title: 'Generation capacity reliability (capacity outage table, LOLP, N+k)',
  description: 'Capacity outage probability table, loss-of-load probability and an N+k check for on-site generating units, from your forced outage rates (no default rates held: not established without your source).',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.generation_screens.generation_capacity_reliability'],
  source: 'mcp-server/tools/generation-capacity-reliability.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'generation capacity reliability and loss-of-load probability', intro: 'check generating units against a load with forced outages' },
    page: {
      summary: 'Exact capacity outage probability table, loss-of-load probability and expectation at a constant load, expected '
        + 'available capacity and a deterministic N+k check for a set of generating units, from the forced outage rates the '
        + 'caller supplies.',
      basis: 'two-state unit capacity outage probability table (Billinton and Allan, Reliability Evaluation of Power Systems, chapter 2), as ported by digitalmodel',
      example: 'An on-site plant has two 50 MW generating units, each with a forced outage rate of 0.02, and serves a constant '
        + '60 MW load. What is the loss-of-load probability, and does the plant pass an N+1 check?',
    },
  },
};
