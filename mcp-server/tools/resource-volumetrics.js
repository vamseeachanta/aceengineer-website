'use strict';

// Oil in place and recoverable oil by volumetrics, with P90, P50 and P10 from independent draws.
// Port of worldenergydata.reservoir.resource_estimation (compute_ooip, compute_eur, run_resource_estimation and
// summarize_resources), with the same order of arithmetic and the same random stream:
//   OOIP = 7758 A h phi (1 - Sw) / Bo   [STB]   (AAPG Wiki, Reserves estimation, Volumetric estimation)
//   EUR  = OOIP RF                      [STB]
// The engine samples with CPython's random.Random (Mersenne Twister MT19937). pythonRandom below is the same
// generator, seeded as CPython seeds an integer, so a seed gives the engine's draws. Each input is sampled for
// all iterations before the next, in the engine's order. Percentiles: statistics.quantiles(n=10,
// method='inclusive'); P90 is the 10th percentile of the cumulative distribution, the volume equalled or exceeded
// with 90 % probability (worldenergydata docs/reference/petroleum-domain/reserves-classification.md). Tied or constant
// draws are equalled or exceeded with a higher probability than the label; a constant volume with probability 1.

const { RefusedInput } = require('./common');

const VOLUMETRIC_SOURCE = 'AAPG Wiki, Reserves estimation, Volumetric estimation';
const BARRELS_PER_ACRE_FT = 7758;
const DEFAULT_ITERATIONS = 10000;
const DEFAULT_SEED = 42;
const ORDER = ['area_acres', 'net_pay_ft', 'porosity', 'water_saturation', 'oil_fvf_rb_per_stb', 'recovery_factor'];

/** CPython random.Random(seed) for an integer seed 0 to 2^32 - 1 (Modules/_randommodule.c, init_by_array). */
function pythonRandom(seed) {
  if (!(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff)) {
    throw new RangeError(`pythonRandom: seed must be a whole number from 0 to 4294967295, received ${seed}`);
  }
  const N = 624;
  const mt = new Uint32Array(N);
  let index = N;
  mt[0] = 19650218;
  for (let i = 1; i < N; i++) {
    const s = mt[i - 1] ^ (mt[i - 1] >>> 30);
    mt[i] = (Math.imul(1812433253, s) + i) >>> 0;
  }
  const key = [seed >>> 0];
  let i = 1;
  let j = 0;
  for (let k = Math.max(N, key.length); k; k--) {
    const s = mt[i - 1] ^ (mt[i - 1] >>> 30);
    mt[i] = ((mt[i] ^ Math.imul(s, 1664525)) + key[j] + j) >>> 0;
    i++; j++;
    if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
    if (j >= key.length) j = 0;
  }
  for (let k = N - 1; k; k--) {
    const s = mt[i - 1] ^ (mt[i - 1] >>> 30);
    mt[i] = ((mt[i] ^ Math.imul(s, 1566083941)) - i) >>> 0;
    i++;
    if (i >= N) { mt[0] = mt[N - 1]; i = 1; }
  }
  mt[0] = 0x80000000;

  function int32() {
    if (index >= N) {
      for (let kk = 0; kk < N; kk++) {
        const y = (mt[kk] & 0x80000000) | (mt[(kk + 1) % N] & 0x7fffffff);
        mt[kk] = mt[(kk + 397) % N] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      index = 0;
    }
    let y = mt[index++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }
  // random_random: 53 bits from two 32-bit outputs.
  const random = () => ((int32() >>> 5) * 67108864 + (int32() >>> 6)) / 9007199254740992;
  return {
    random,
    uniform: (a, b) => a + (b - a) * random(),
    // Lib/random.py triangular(low, high, mode).
    triangular(low, high, mode) {
      let u = random();
      if (high - low === 0) return low;
      let c = (mode - low) / (high - low);
      if (u > c) {
        u = 1.0 - u;
        c = 1.0 - c;
        [low, high] = [high, low];
      }
      return low + (high - low) * Math.sqrt(u * c);
    },
  };
}

const range = (description, minimum, maximum, exclusive) => ({
  type: 'array',
  minItems: 1,
  maxItems: 3,
  description,
  items: { type: 'number', ...(exclusive ? { exclusiveMinimum: minimum } : { minimum }), maximum },
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ORDER,
  properties: {
    area_acres: range('[acres]', 0, 1e7),
    net_pay_ft: range('[ft]', 0, 1e4),
    porosity: range('[-]', 0, 1),
    water_saturation: range('[-]', 0, 1),
    oil_fvf_rb_per_stb: range('Bo [rb/STB]', 0, 10, true),
    recovery_factor: range('[-]', 0, 1),
    draws: { type: 'integer', minimum: 100, maximum: 20000, default: DEFAULT_ITERATIONS, description: '[-]' },
    seed: { type: 'integer', minimum: 0, maximum: 4294967295, default: DEFAULT_SEED, description: '[-]' },
  },
};

// The schema check (validate.js) counts a value within 1e-9 relative of a limit as at the limit, which admits the
// integers 4294967296 to 4294967299 as seeds; pythonRandom takes one 32-bit key word, so seed >>> 0 would wrap them
// to another stream. It also admits a water saturation of 1.0000000005, where 1 - Sw < 0 gives a negative oil
// volume; the engine's compute_ooip refuses any fraction outside [0, 1]. Every input is therefore held to its schema
// bounds exactly here, after validate.js has refused non-numbers, NaN, infinities and wrong lengths.
const EXACT_INTEGERS = ['draws', 'seed'];

function outsideRange(name, v) {
  const { minimum, exclusiveMinimum, maximum } = inputSchema.properties[name].items;
  if (exclusiveMinimum !== undefined ? v > exclusiveMinimum && v <= maximum : v >= minimum && v <= maximum) return null;
  const rule = exclusiveMinimum !== undefined
    ? `greater than ${exclusiveMinimum} and at most ${maximum}` : `from ${minimum} to ${maximum}`;
  return `${name}: each value must be ${rule}, received ${v}. Enter values ${rule}.`;
}

function crossCheck(a) {
  for (const name of EXACT_INTEGERS) {
    const v = a[name];
    const { minimum, maximum } = inputSchema.properties[name];
    if (v === undefined || (Number.isSafeInteger(v) && v >= minimum && v <= maximum)) continue;
    const rule = v < minimum ? `at least ${minimum}` : v > maximum ? `at most ${maximum}` : 'a whole number';
    return `${name}: must be ${rule}, received ${v}. Enter a whole number from ${minimum} to ${maximum}.`;
  }
  for (const name of ORDER) {
    const v = a[name];
    for (const x of v) {
      const refusal = outsideRange(name, x);
      if (refusal) return refusal;
    }
    if (v.length === 2 && v[0] > v[1]) return `${name}: low must not exceed high`;
    if (v.length === 3 && !(v[0] <= v[1] && v[1] <= v[2])) return `${name}: low, most likely and high must be in order`;
  }
  return null;
}

const DISTRIBUTION = { 1: 'constant', 2: 'uniform', 3: 'triangular' };

function draw(rng, values, n) {
  if (values.length === 1) return new Array(n).fill(values[0]);
  const out = new Array(n);
  if (values.length === 2) for (let i = 0; i < n; i++) out[i] = rng.uniform(values[0], values[1]);
  else for (let i = 0; i < n; i++) out[i] = rng.triangular(values[0], values[2], values[1]);
  return out;
}

/** Mean with compensated summation; statistics.mean rounds the exact sum once. */
function mean(values) {
  let sum = 0;
  let c = 0;
  for (const v of values) {
    const t = sum + v;
    c += Math.abs(sum) >= Math.abs(v) ? (sum - t) + v : (v - t) + sum;
    sum = t;
  }
  return (sum + c) / values.length;
}

/** summarize_resources: inclusive deciles (statistics.quantiles), exceedance P90/P50/P10, and the mean. */
function summarize(samples) {
  const data = [...samples].sort((x, y) => x - y);
  const m = data.length - 1;
  const decile = i => {
    const j = Math.floor((i * m) / 10);
    const delta = (i * m) % 10;
    return (data[j] * (10 - delta) + data[j + 1] * delta) / 10;
  };
  const p = data.length === 1 ? [data[0], data[0], data[0]] : [decile(1), decile(5), decile(9)];
  return { p90_stb: p[0], p50_stb: p[1], p10_stb: p[2], mean_stb: mean(data) };
}

function compute(a) {
  const n = a.draws === undefined ? DEFAULT_ITERATIONS : a.draws;
  const seed = a.seed === undefined ? DEFAULT_SEED : a.seed;
  const rng = pythonRandom(seed);
  const d = Object.fromEntries(ORDER.map(name => [name, draw(rng, a[name], n)]));
  const ooip = new Array(n);
  const eur = new Array(n);
  for (let i = 0; i < n; i++) {
    ooip[i] = BARRELS_PER_ACRE_FT * d.area_acres[i] * d.net_pay_ft[i] * d.porosity[i]
      * (1 - d.water_saturation[i]) / d.oil_fvf_rb_per_stb[i];
    eur[i] = ooip[i] * d.recovery_factor[i];
    if (!Number.isFinite(eur[i])) throw new RefusedInput('area_acres: the volume is not finite; check the units of the inputs');
  }
  const inputs = Object.fromEntries(ORDER.map(name => [name, { distribution_form: DISTRIBUTION[a[name].length], given_values: a[name] }]));
  const warnings = [];
  for (const [label, draws] of [['Oil in place', ooip], ['Recoverable oil', eur]]) {
    if (draws.every(v => v === draws[0])) {
      warnings.push(`${label} is ${draws[0]} STB in every draw, so the volume is deterministic: P90, P50 and P10 are `
        + 'the same value, equalled with probability 1 and exceeded with probability 0, not the 90, 50 and 10 % '
        + 'of their labels.');
    }
  }
  return {
    result: {
      oil_in_place_stb: summarize(ooip),
      recoverable_stb: summarize(eur),
      input_distributions: inputs,
      draws: n,
      seed,
      percentile_convention: 'equalled or exceeded: P90 <= P50 <= P10',
      reserves_classification: 'NOT_EVALUATED',
    },
    method: `OOIP = 7758 A h phi (1 - Sw) / Bo [STB], recoverable = OOIP x RF (${VOLUMETRIC_SOURCE}). `
      + 'Monte Carlo: each input sampled independently, constant (one value), uniform '
      + '(low, high) or triangular (low, most likely, high), CPython Mersenne Twister with a fixed seed. Percentiles are '
      + 'statistics.quantiles(n=10, method=inclusive) of the samples.',
    references: [
      `${VOLUMETRIC_SOURCE}: 7758 bbl per acre-ft`,
      'SPE PRMS (2018) probabilistic ranges as documented in worldenergydata '
        + 'docs/reference/petroleum-domain/reserves-classification.md',
    ],
    assumptions: [
      'P90 is the volume equalled or exceeded with 90 % probability (the 10th percentile of the samples), P10 the '
        + 'volume equalled or exceeded with 10 % probability. Where draws are tied or constant, a percentile is equalled '
        + 'or exceeded with a higher probability than its label, up to 1 for a constant volume. Each percentile is of its own distribution; P90 oil in place and P90 '
        + 'recoverable oil need not come from the same draw.',
      'Inputs are independent: no correlation between, for example, porosity and water saturation.',
      'A is the area in acres, h the net pay in ft; porosity, water saturation and recovery factor are fractions; '
        + 'Bo in reservoir barrels per stock-tank barrel.',
      `The same seed and number of draws give the same answer in every run (here seed ${seed}, ${n} draws).`,
    ],
    validity_range: [
      'Oil only: no gas in place, solution gas or condensate.',
      'A volumetric screening estimate; not a reserves or resources classification (PRMS maturity, discovery and '
        + 'commerciality are not evaluated). Not investment advice.',
      'No risk (chance of discovery) weighting is applied.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  area_acres: [800, 1000, 1500],
  net_pay_ft: [30, 50, 70],
  porosity: [0.15, 0.2, 0.25],
  water_saturation: [0.3],
  oil_fvf_rb_per_stb: [1.2],
  recovery_factor: [0.2, 0.4],
};

module.exports = {
  name: 'resource_volumetrics',
  title: 'Oil in place and recoverable volume, P90 P50 P10',
  description: 'Volumetric OOIP 7758 A h phi (1-Sw)/Bo and recoverable oil, Monte Carlo P90/P50/P10 (equalled or exceeded), fixed seed. Not reserves.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks: [],
  pythonRandom,
  portedFrom: [
    'worldenergydata.reservoir.resource_estimation.run_resource_estimation',
    'worldenergydata.reservoir.resource_estimation.summarize_resources',
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/resource-volumetrics.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Single values: 7758 x 1000 acres x 50 ft x 0.2 x 0.7 / 1.2 = 45,255,000 STB in place and 13,576,500 STB '
        + 'at RF 0.3, by hand. Ranges: parity with worldenergydata run_resource_estimation on main (same random stream, '
        + 'same percentiles). No published worked example with a printed P90, P50 and P10 is pinned.',
    },
    known_limits: [
      'Inputs are sampled independently; correlated inputs (porosity and water saturation) narrow or widen the real range.',
      'Oil only, no risk weighting; the result is not a PRMS reserves or resources category.',
      'Percentiles from 100 to 20,000 draws carry sampling error; more draws narrow it.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'resource volumetrics', intro: 'estimate oil in place and recoverable oil with P90, P50 and P10' },
    page: {
      summary: 'Oil in place and recoverable oil of a reservoir by the volumetric equation, as single values or as P90, '
        + 'P50 and P10 from uniform or triangular ranges of area, net pay, porosity, water saturation, formation volume '
        + 'factor and recovery factor. Fixed seed; independent inputs; not a reserves classification.',
      basis: `${VOLUMETRIC_SOURCE}, as implemented by worldenergydata`,
      example: 'A prospect covers 800 to 1,500 acres (most likely 1,000) with 30 to 70 ft of net pay (most likely 50) and '
        + 'porosity 0.15 to 0.25 (most likely 0.2). Water saturation is 0.3, Bo 1.2 rb/STB and the recovery factor 0.2 '
        + 'to 0.4. What are the P90, P50 and P10 oil in place and recoverable oil?',
    },
  },
};
