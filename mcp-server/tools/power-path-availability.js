'use strict';

// Loss-of-load probability and availability of paralleled power units from a capacity-outage probability table.
// Port of digitalmodel.power.datacenter.critical_power_capacity.power_path_availability (#8074 and #8646,
// part of digitalmodel#8057), with the same order of arithmetic. A unit with q = 1 is always out: it counts
// in the outage table but not towards N or the N + k reserve (digitalmodel #8646). Failure data are the caller's; none are held.

const TOL = 1e-9;
const HOURS_PER_YEAR = 8760.0;
const MAX_UNITS = 24;
const MAX_ROWS = 1000;

const REFERENCES = [
  'Billinton and Allan, Reliability Evaluation of Power Systems, 2nd ed. (1996), '
    + 'Chapter 2: capacity outage probability table and loss-of-load probability',
  'Forced-outage and failure-rate data: user supplied (IEEE 493 values not held '
    + 'here: not established)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['unit_ratings_kw', 'forced_outage_rates', 'load_kw'],
  properties: {
    unit_ratings_kw: {
      type: 'array', minItems: 1, maxItems: MAX_UNITS,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 1e6 },
      description: 'Rating of each paralleled unit (UPS module, generator, feed) [kW]',
    },
    forced_outage_rates: {
      type: 'array', minItems: 1, maxItems: MAX_UNITS,
      items: { type: 'number', minimum: 0, maximum: 1 },
      description: 'Forced outage rate (unavailability) of each unit, in the order of the ratings, from the caller\'s own source [dimensionless]',
    },
    load_kw: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, description: 'Load the available units shall carry [kW]' },
    n_plus_k: { type: 'integer', minimum: 0, maximum: 8, description: 'Redundancy k to check the installed count against N + k [dimensionless]' },
  },
};

// Python round(x, 9): the decimal nearest x, an exact tie to the even digit.
function round9(x) {
  const s = x.toFixed(40);
  const dot = s.indexOf('.');
  if (/^50*$/.test(s.slice(dot + 10))) {
    const lo = Number(s.slice(0, dot + 10));
    const last = Number(s[dot + 9]);
    return last % 2 === 0 ? lo : Number((lo + Math.sign(x) * 1e-9).toFixed(9));
  }
  return Number(x.toFixed(9));
}

// Python 3.12 sum() of floats: Neumaier compensated summation.
function fsum12(xs) {
  let f = 0.0;
  let c = 0.0;
  for (const x of xs) {
    const t = f + x;
    if (Math.abs(f) >= Math.abs(x)) c += (f - t) + x;
    else c += (x - t) + f;
    f = t;
  }
  return c && Number.isFinite(c) ? f + c : f;
}

function outageKeys(ratings) {
  let keys = new Set([0.0]);
  for (const c of ratings) {
    const next = new Set();
    for (const out of keys) {
      next.add(out);
      next.add(round9(out + c));
    }
    keys = next;
    if (keys.size > MAX_ROWS) return null;
  }
  return keys;
}

function crossCheck(a) {
  if (a.unit_ratings_kw.length !== a.forced_outage_rates.length) {
    return `forced_outage_rates: give one forced outage rate per unit rating (${a.forced_outage_rates.length} rates `
      + `for ${a.unit_ratings_kw.length} ratings); list them in the order of unit_ratings_kw`;
  }
  if (outageKeys(a.unit_ratings_kw) === null) {
    return `unit_ratings_kw: these ${a.unit_ratings_kw.length} ratings give more than ${MAX_ROWS} distinct capacity `
      + 'outages; group identical units under one rating value or give fewer units';
  }
  return null;
}

function outageTable(ratings, rates) {
  let table = new Map([[0.0, 1.0]]);
  ratings.forEach((c, i) => {
    const q = rates[i];
    const next = new Map();
    for (const [out, p] of table) {
      next.set(out, (next.get(out) ?? 0.0) + p * (1.0 - q));
      const key = round9(out + c);
      next.set(key, (next.get(key) ?? 0.0) + p * q);
    }
    table = next;
  });
  const rows = [];
  let cumulative = 1.0;
  for (const out of [...table.keys()].sort((x, y) => x - y)) {
    rows.push({ capacity_out_kw: out, probability: table.get(out), cumulative_probability: cumulative });
    cumulative -= table.get(out);
  }
  return rows;
}

function compute(a) {
  const load = a.load_kw;
  const table = outageTable(a.unit_ratings_kw, a.forced_outage_rates);
  const installed = fsum12(a.unit_ratings_kw);
  let lolp = fsum12(table.filter(r => installed - r.capacity_out_kw < load - TOL).map(r => r.probability));
  lolp = Math.min(Math.max(lolp, 0.0), 1.0);
  let running = 0.0;
  let nReq = null;
  const serviceable = a.unit_ratings_kw.filter((_, i) => a.forced_outage_rates[i] < 1);
  const sorted = [...serviceable].sort((x, y) => x - y);
  for (let i = 0; i < sorted.length; i += 1) {
    running += sorted[i];
    if (running >= load - TOL) {
      nReq = i + 1;
      break;
    }
  }
  const result = {
    load_kw: load,
    installed_kw: installed,
    units_installed: a.unit_ratings_kw.length,
    units_required_n: nReq,
    capacity_outage_table: table,
    loss_of_load_probability: lolp,
    availability: 1.0 - lolp,
    loss_of_load_h_per_yr: lolp * HOURS_PER_YEAR,
  };
  const warnings = [
    'independent two-state units; common-cause failure, repair crews and '
      + 'switching are not modelled, so the true availability is lower',
  ];
  if (a.n_plus_k !== undefined) result.meets_n_plus_k = nReq !== null && serviceable.length >= nReq + a.n_plus_k;
  if (serviceable.length < a.unit_ratings_kw.length) warnings.push('Units with outage probability 1 cannot supply load or reserve.');
  if (lolp > 0 && result.availability === 1) warnings.push('Availability rounds to 1 despite nonzero loss probability.');
  if (nReq === null) warnings.push('installed capacity does not carry the load with every unit running');
  return {
    result,
    method: 'Capacity-outage probability table built by adding one independent two-state unit at a time: each unit is in '
      + 'service with probability 1 - q or out with probability q, and outages of equal capacity are merged. Rows ascend in '
      + 'capacity out with the probability of exactly that outage and the cumulative probability of that outage or more. '
      + 'Loss-of-load probability (LOLP) is the probability that installed capacity minus the outage is below the load; '
      + 'availability is 1 - LOLP and the loss-of-load hours are LOLP x 8760 h. N is the smallest count of units that '
      + 'carries the load whichever units they are (smallest ratings first), counting only units with q < 1; '
      + 'meets_n_plus_k compares the count of those serviceable units with N + k.',
    references: [...REFERENCES],
    citations: [
      {
        code_id: 'Reliability Evaluation of Power Systems (Billinton and Allan)', publisher: 'Plenum Press', revision: '2nd ed., 1996',
        section: 'Chapter 2, capacity outage probability table',
        note: 'Method source as cited by digitalmodel power.datacenter.critical_power_capacity (#8074); no text reproduced.',
      },
    ],
    assumptions: [
      'Each unit is independent and either fully in service or fully out (two-state).',
      'The forced outage rates are the caller\'s; no IEEE 493 or other failure data are held.',
      'The units share the load on one bus; switchgear, transfer switches and controls do not fail.',
    ],
    validity_range: [
      'Steady-state probability screen of paralleled units; not a reliability study, a frequency-and-duration model or a tier certification.',
      `Up to ${MAX_UNITS} units and ${MAX_ROWS} distinct capacity outages; outage rates in [0, 1].`,
    ],
    warnings,
  };
}

// Synthetic hand-check case: three 600 kW units, each out 2 % of the time, carry 1000 kW (N = 2, so N+1).
const EXAMPLE = {
  unit_ratings_kw: [600, 600, 600],
  forced_outage_rates: [0.02, 0.02, 0.02],
  load_kw: 1000,
  n_plus_k: 1,
};

module.exports = {
  name: 'power_path_availability',
  title: 'Power path availability and loss-of-load probability',
  description: 'Capacity-outage probability table, loss-of-load probability, availability and N+k check of parallel power units from your forced outage rates.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.datacenter.critical_power_capacity.power_path_availability'],
  source: 'mcp-server/tools/power-path-availability.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'power path availability and loss-of-load probability', intro: 'find the chance that paralleled UPS modules or generators cannot carry the load' },
    page: {
      summary: 'Capacity-outage probability table of paralleled power units with the caller\'s forced outage rates, '
        + 'the loss-of-load probability, availability, loss-of-load hours per year and whether the installed count meets N+k.',
      basis: 'Capacity outage probability table of independent two-state units (Billinton and Allan, Chapter 2), as ported by digitalmodel',
      example: 'Three 600 kW UPS modules, each with a forced outage rate of 0.02, carry a 1000 kW load. '
        + 'What is the loss-of-load probability, and is the installation N+1?',
    },
  },
};
