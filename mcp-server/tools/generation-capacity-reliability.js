'use strict';

// Generation capacity reliability: capacity outage probability table, loss-of-load probability and an N+k check.
// Port of digitalmodel.power.generation_screens.generation_capacity_reliability (#8071, part of digitalmodel#8065),
// with full-precision outage sums. Forced outage rates are user inputs; no IEEE 493 values are held.

const { fsum } = require('../numeric');
const { RefusedInput } = require('./common');

const HOURS_PER_YEAR = 8760.0;
const MAX_UNITS = 24;
// Distinct outage states (rows of the table); identical units give n + 1, distinct ones up to 2^n.
const MAX_ROWS = 512;
const TOO_MANY_ROWS = `unit_ratings_mw: the capacity outage table would have more than ${MAX_ROWS} rows. Use a solver that supports the full table`;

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
      title: 'Per unit [MW]', description: 'Rating of each generating unit [MW]',
    },
    forced_outage_rates: {
      type: 'array', minItems: 1, maxItems: MAX_UNITS,
      items: { type: 'number', minimum: 0, maximum: 1 },
      title: 'In rating order [-]', description: 'Forced outage rate of each unit, in the order of unit_ratings_mw, from your data source [-]',
    },
    load_mw: { type: 'number', exclusiveMinimum: 0, maximum: 100000, title: 'Constant [MW]', description: 'Constant load to be served [MW]' },
    n_plus_k: {
      type: 'integer', minimum: 0, maximum: MAX_UNITS - 1,
      title: 'Largest units out, default 1 [-]', description: 'Number of the largest units out in the deterministic check, default 1 [-]',
    },
  },
};

function crossCheck(a) {
  const n = a.unit_ratings_mw.length;
  if (a.forced_outage_rates.length !== n) return `forced_outage_rates: give one forced outage rate per unit (${n})`;
  if ((a.n_plus_k ?? 1) >= n) return `n_plus_k: must be smaller than the number of units (${n})`;
  // The schema allows rounding at inclusive limits, but 1 - q must never be negative.
  const invalid = a.forced_outage_rates.findIndex(q => q < 0 || q > 1);
  if (invalid !== -1) return `forced_outage_rates.${invalid}: enter a probability from 0 to 1 inclusive`;
  if (!outageStates(a.unit_ratings_mw, a.forced_outage_rates)) return TOO_MANY_ROWS;
  return null;
}

// Round only the lookup key. Keep the original ratings for compensated sums at every step.
function outageStates(ratings, fors) {
  let states = [{ units: [], out: 0, probability: 1 }];
  for (const [i, c] of ratings.entries()) {
    const q = fors[i];
    const next = new Map();
    function add(units, out, probability) {
      const key = out.toFixed(9);
      const row = next.get(key);
      if (row) row.probability += probability;
      else next.set(key, { units, out, probability });
    }
    for (const { units, out, probability } of states) {
      add(units, out, probability * (1 - q));
      const offline = [...units, c];
      add(offline, fsum(offline), probability * q);
    }
    if (next.size > MAX_ROWS) return null;
    states = [...next.values()];
  }
  return states;
}

function outageTable(ratings, fors, installed) {
  const states = outageStates(ratings, fors);
  if (!states) throw new RefusedInput(TOO_MANY_ROWS);
  const rows = [];
  let cum = 0.0;
  for (const { out, probability } of states.sort((x, y) => y.out - x.out)) {
    cum += probability;
    rows.push({ capacity_out_mw: out, capacity_available_mw: installed - out, probability, cumulative_probability: cum });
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
  const installed = fsum(ratings);
  const table = outageTable(ratings, fors, installed);
  let lolp = 0;
  for (const row of table) if (row.capacity_available_mw < load - MW_TOL) lolp += row.probability;
  const expected = ratings.reduce((s, c, i) => s + c * (1.0 - fors[i]), 0);
  const after = fsum([...ratings].sort((x, y) => y - x).slice(k));
  const warnings = [];
  if (installed < load - MW_TOL) warnings.push(`installed capacity ${installed.toFixed(3)} MW is below the load ${load.toFixed(3)} MW`);
  warnings.push('The model omits common-cause outages, fuel supply limits, derated states and planned maintenance. '
    + 'Outage dependence can increase or decrease LOLP depending on the load and outage model.');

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
      'Load is constant all year. Holding the annual peak all year gives an upper bound on LOLE. '
        + 'A load duration curve reduces LOLE only if demand crosses a capacity threshold with positive probability.',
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
  listTitle: 'Generation reliability',
  title: 'Generation capacity reliability (capacity outage table, LOLP, N+k)',
  description: 'Capacity outage probability table, loss-of-load probability and an N+k check for on-site generating units, from your forced outage rates; not established without them.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.generation_screens.generation_capacity_reliability'],
  source: 'mcp-server/tools/generation-capacity-reliability.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The capacity outage table of the golden review basis, written by hand in the tool test '
        + 'and worked again in this batch for the tool example (two 50 MW units, forced outage rate 0.02, 60 MW load): P(0 out) = 0.98^2 '
        + '= 0.9604, P(50 MW out) = 2 x 0.02 x 0.98 = 0.0392, P(100 MW out) = 0.0004; LOLP at 60 MW = 0.0396, x 8760 h = 346.896 h per '
        + 'year at constant load; N+1 leaves 50 MW, margin -10 MW. The tool equals digitalmodel power.generation_screens on 190 values '
        + 'of 6 parity cases. No published LOLP example (for example a Billinton and Allan table) is pinned.',
    },
    known_limits: [
      'Two-state independent units: common-cause outages, derated states, fuel supply limits and planned maintenance are omitted; outage dependence can move LOLP either way.',
      'Load held constant all year: holding the annual peak gives an upper bound on LOLE; a load duration curve is not taken.',
      'Forced outage rates come from the caller; IEEE 493 values are not held, so the result is only as good as the rates given.',
      'Screening of generating capacity adequacy, not a utility-grade adequacy study.',
    ],
  },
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
