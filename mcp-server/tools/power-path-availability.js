'use strict';

// Loss-of-load probability and availability of paralleled power units from a capacity-outage probability table.
// Port of digitalmodel.power.datacenter.critical_power_capacity.power_path_availability (#8074 and #8646,
// part of digitalmodel#8057). A unit with q = 1 is always out: it counts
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
      title: 'Per unit [kW]', description: 'Rating of each paralleled unit (UPS module, generator, feed) [kW]',
    },
    forced_outage_rates: {
      type: 'array', minItems: 1, maxItems: MAX_UNITS,
      items: { type: 'number', minimum: 0, maximum: 1 },
      title: 'In rating order [dimensionless]', description: 'Forced outage rate (unavailability) of each unit, in the order of the ratings, from the caller\'s own source [dimensionless]',
    },
    load_kw: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, title: '[kW]', description: 'Load the available units shall carry [kW]' },
    n_plus_k: { type: 'integer', minimum: 0, maximum: 8, title: 'k [dimensionless]', description: 'Redundancy k to check the installed count against N + k [dimensionless]' },
  },
};

// Scale the validated load, tolerance and positive ratings together so every
// capacity comparison uses integer arithmetic, including the N+k check.
function capacities(a) {
  const parts = [a.load_kw, TOL, ...a.unit_ratings_kw].map(value => {
    const [mantissa, exponent] = value.toExponential().split('e');
    const digits = mantissa.replace('.', '');
    return { digits, places: digits.length - 1 - Number(exponent) };
  });
  const scale = Math.max(...parts.map(p => p.places));
  const [load, tolerance, ...ratings] = parts.map(p => BigInt(p.digits) * 10n ** BigInt(scale - p.places));
  return { ratings, threshold: load - tolerance, kw: value => Number(`${value}e-${scale}`) };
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
  let keys = new Set([0n]);
  for (const c of ratings) {
    const next = new Set();
    for (const out of keys) {
      next.add(out);
      next.add(out + c);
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
  if (a.forced_outage_rates.some(q => q < 0 || q > 1)) {
    return 'forced_outage_rates: supply each probability in [0, 1]';
  }
  const { ratings, kw } = capacities(a);
  const keys = outageKeys(ratings);
  if (keys === null) {
    return `unit_ratings_kw: these ${a.unit_ratings_kw.length} ratings give more than ${MAX_ROWS} distinct capacity `
      + 'outages. Use a solver that retains all independent unit outage states';
  }
  // digitalmodel _rows refuses distinct outages that become one output capacity: two rows of the same kW would
  // split that capacity's cumulative probability.
  const shown = [...keys].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0)).map(kw);
  const same = shown.findIndex((value, i) => i > 0 && value === shown[i - 1]);
  if (same > 0) {
    return `unit_ratings_kw: these ratings give outages that differ by less than the output precision (two outages `
      + `both shown as ${shown[same]} kW); round the ratings to fewer significant digits`;
  }
  return null;
}

// Paired scaled ratings and probabilities from crossCheck, with the kW
// conversion and reserve on the same scale. Emit the values checked for collisions.
function outageTable(ratings, rates, kw, reserve) {
  let table = new Map([[0n, 1.0]]);
  ratings.forEach((c, i) => {
    const q = rates[i];
    const next = new Map();
    for (const [out, p] of table) {
      next.set(out, (next.get(out) ?? 0.0) + p * (1.0 - q));
      const key = out + c;
      next.set(key, (next.get(key) ?? 0.0) + p * q);
    }
    table = next;
  });
  const rows = [];
  const losses = [];
  let cumulative = 0;
  for (const out of [...table.keys()].sort((x, y) => Number(y - x))) {
    const probability = table.get(out);
    if (out > reserve) losses.push(probability);
    cumulative = out === 0n ? 1 : Math.min(1, cumulative + probability);
    rows.push({ capacity_out_kw: kw(out), probability, cumulative_probability: cumulative });
  }
  return { table: rows.reverse(), lolp: Math.min(1, fsum12(losses)) };
}

function compute(a) {
  const load = a.load_kw;
  const { ratings, threshold, kw } = capacities(a);
  const installed = ratings.reduce((sum, c) => sum + c, 0n);
  const { table, lolp } = outageTable(ratings, a.forced_outage_rates, kw, installed - threshold);
  let running = 0n;
  let nReq = null;
  const serviceable = ratings.filter((_, i) => a.forced_outage_rates[i] < 1);
  const sorted = [...serviceable].sort((x, y) => Number(x - y));
  for (let i = 0; i < sorted.length; i += 1) {
    running += sorted[i];
    if (running >= threshold) {
      nReq = i + 1;
      break;
    }
  }
  const result = {
    load_kw: load,
    installed_kw: kw(installed),
    units_installed: a.unit_ratings_kw.length,
    units_required_n: nReq,
    capacity_outage_table: table,
    loss_of_load_probability: lolp,
    availability: 1.0 - lolp,
    loss_of_load_h_per_yr: lolp * HOURS_PER_YEAR,
  };
  const warnings = [
    'The model assumes independent two-state units and omits shared repair crews and switching. '
      + 'Dependencies can raise or lower availability, and common-cause failures can defeat redundancy.',
  ];
  if (a.n_plus_k !== undefined) result.meets_n_plus_k = nReq !== null && serviceable.length >= nReq + a.n_plus_k;
  if (serviceable.length < a.unit_ratings_kw.length) warnings.push('Units with outage probability 1 cannot supply load or reserve.');
  if (lolp > 0 && result.availability === 1) warnings.push('Availability rounds to 1 despite nonzero loss probability.');
  if (nReq === null) {
    warnings.push(installed < threshold
      ? 'installed capacity does not carry the load with every unit running'
      : 'The serviceable units together cannot carry the load.');
  }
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
  listTitle: 'Power availability',
  title: 'Power path availability and loss-of-load probability',
  description: 'Capacity-outage probability table, loss-of-load probability, availability and N+k check of parallel power units from your forced outage rates.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.datacenter.critical_power_capacity.power_path_availability'],
  source: 'mcp-server/tools/power-path-availability.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel power.datacenter.critical_power_capacity.power_path_availability at ac1e2864 (9 parity cases, equal on every parity value), '
        + 'and a hand check of the tool example: three 600 kW units at q = 0.02 carrying 1000 kW lose the load with two or more out, '
        + 'LOLP = 3 x 0.02^2 x 0.98 + 0.02^3 = 0.001176 + 0.000008 = 0.001184, availability 0.998816, 0.001184 x 8760 = 10.372 h/yr, '
        + 'N = 2 and 3 installed meets N+1, the LOLP pinned in the digitalmodel MCP contract table.',
    },
    known_limits: [
      'No published capacity-outage table example is compared: the check is of the arithmetic, not of a textbook case (digitalmodel#8057).',
      'Independent two-state units only: common-cause failure, derated states, repair crews, switching and transfer are not modelled, '
        + 'so the result can be off in either direction; shared failures tend to raise the loss-of-load probability above it.',
      'Forced outage rates are the caller\'s: no failure data are held, and IEEE 493 values are not established here.',
      'Loss-of-load hours are LOLP x 8760 h for a constant load; load duration, outage frequency and outage duration are not returned.',
    ],
  },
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
