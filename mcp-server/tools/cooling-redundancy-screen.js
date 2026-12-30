'use strict';

// Cooling redundancy and availability screen for a data-center cooling plant: N, N+1, N+2, 2N and k-out-of-n.
// Port of digitalmodel.thermal.cooling_redundancy.cooling_redundancy_screen (#8048, part of digitalmodel#8044),
// with direct binomial sums for up and down states. Failure-rate data are user inputs; no database values are held.

const HOURS_PER_YEAR = 8760.0;
const CONFIGURATIONS = ['N', 'N+1', 'N+2', '2N'];
// Units installed in one subsystem. C(50, 25) = 1.26e14 stays an exact double, as math.comb is exact in Python.
const MAX_UNITS = 50;

const REFERENCES = [
  'Rausand, System Reliability Theory, Chapter 4 slides (NTNU RAMS Group, v0.1): '
    + 'slide 12 k-out-of-n binomial; slides 29 and 32 koon MTTF',
  'Steady-state unit availability A = MTBF / (MTBF + MTTR), exponential failure '
    + 'and repair, independent repair per unit',
  'Failure-rate data: user supplied (IEEE 493 values not held here: not established)',
];

const positive = (max, title, description) => ({ title, type: 'number', exclusiveMinimum: 0, maximum: max, description });

const subsystemSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'unit_capacity_kw', 'configuration'],
  properties: {
    name: { type: 'string', maxLength: 40, title: 'Subsystem', description: 'Subsystem, for example chillers, pumps, CDUs, towers' },
    unit_capacity_kw: positive(100000, '[kW]', 'Cooling capacity of one unit [kW]'),
    configuration: {
      enum: [...CONFIGURATIONS, 'k_of_n'],
      title: '2N = two trains. k_of_n uses n_units, k_units', description: 'N, N+1, N+2, 2N (two trains of N), or k_of_n with n_units and k_units',
    },
    n_units: { type: 'integer', minimum: 1, maximum: MAX_UNITS, title: 'Installed, k_of_n [-]', description: 'Units installed, k_of_n only [-]' },
    k_units: { type: 'integer', minimum: 1, maximum: MAX_UNITS, title: 'Required, k_of_n, default N [-]', description: 'Units that carry the load, k_of_n only; default N [-]' },
    mtbf_h: positive(1e7, 'MTBF [h]', 'Unit mean time between failures, from your reliability source [h]'),
    mttr_h: positive(1e5, 'MTTR [h]', 'Unit mean time to restore [h]'),
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['it_load_kw', 'subsystems'],
  properties: {
    it_load_kw: positive(1e6, '[kW]', 'Cooling load the plant shall carry [kW]'),
    subsystems: { type: 'array', minItems: 1, maxItems: 8, items: subsystemSchema, title: 'Series. Availability not established without MTBF and MTTR', description: 'Subsystems in series in the cooling path; without MTBF and MTTR availability is not established' },
    header: { enum: ['single', 'looped'], title: 'Default single', description: 'Distribution header, default single' },
    header_basis: { enum: ['per_path'], title: 'Required for looped header MTBF and MTTR', description: 'Required for looped header MTBF and MTTR. Whole-loop data are unsupported.' },
    header_mtbf_h: positive(1e7, 'MTBF per path if looped [h]', 'Header mean time between failures, per path if looped [h]'),
    header_mttr_h: positive(1e5, 'MTTR per path if looped [h]', 'Header mean time to restore, per path if looped [h]'),
  },
};

// cooling_redundancy.units_for_configuration: N = ceil(load / unit capacity).
function unitsRequired(load, cap) {
  return Math.ceil(load / cap - 1e-12);
}

function units(load, cap, configuration, n, k) {
  const nReq = unitsRequired(load, cap);
  if (configuration === 'k_of_n') return [n, k ?? nReq, 1];
  if (configuration === 'N') return [nReq, nReq, 1];
  if (configuration === '2N') return [2 * nReq, nReq, 2];
  return [nReq + Number(configuration.slice(2)), nReq, 1];
}

function crossCheck(a) {
  for (const [i, s] of a.subsystems.entries()) {
    const at = `subsystems.${i}`;
    if ((s.mtbf_h === undefined) !== (s.mttr_h === undefined)) return `${at}: give both mtbf_h and mttr_h, or neither`;
    if (s.configuration === 'k_of_n') {
      if (s.n_units === undefined) return `${at}.n_units: field required for configuration k_of_n`;
      const nReq = unitsRequired(a.it_load_kw, s.unit_capacity_kw);
      const k = s.k_units ?? nReq;
      if (k > s.n_units) return `${at}.k_units: must be at most n_units (${s.n_units})`;
      if (k < nReq) return `${at}.k_units: ${k} units cannot carry the load; at least ${nReq} needed`;
    } else if (s.n_units !== undefined || s.k_units !== undefined) {
      return `${at}: n_units and k_units apply to configuration k_of_n only`;
    }
    const [n] = units(a.it_load_kw, s.unit_capacity_kw, s.configuration, s.n_units, s.k_units);
    for (const c of CONFIGURATIONS) {
      const [m] = units(a.it_load_kw, s.unit_capacity_kw, c);
      if (Math.max(n, m) > MAX_UNITS) {
        return `${at}.unit_capacity_kw: the comparison needs ${Math.max(n, m)} units, above ${MAX_UNITS}; use a larger unit`;
      }
    }
  }
  if ((a.header_mtbf_h === undefined) !== (a.header_mttr_h === undefined)) {
    return 'header_mtbf_h: give both header_mtbf_h and header_mttr_h, or neither';
  }
  if (a.header === 'looped' && a.header_mtbf_h !== undefined) {
    if (a.header_basis !== 'per_path') return 'Set header_basis to per_path for one path only. Whole-header data would count redundancy twice.';
  } else if (a.header_basis !== undefined) {
    return 'header_basis applies only to a looped header with MTBF and MTTR';
  }
  return null;
}

// Exact for n <= 50, as math.comb.
function comb(n, r) {
  let c = 1;
  for (let j = 0; j < r; j += 1) c = (c * (n - j)) / (j + 1);
  return c;
}

const unitAvailability = (mtbf, mttr) => mtbf / (mtbf + mttr);

function binomialTail(n, k, p, q) {
  let s = 0;
  for (let i = k; i <= n; i += 1) s += comb(n, i) * p ** i * q ** (n - i);
  return s;
}

function label(configuration, n, k) {
  return configuration === 'k_of_n' ? `${k ?? 'N'}-of-${n}` : configuration;
}

function evaluate(load, cap, configuration, mtbf, mttr, nIn, kIn) {
  const [n, k, trains] = units(load, cap, configuration, nIn, kIn);
  const haveData = mtbf !== undefined && mttr !== undefined;
  const aUnit = haveData ? unitAvailability(mtbf, mttr) : null;
  let freq = null;
  let avail = null;
  let down = null;
  if (haveData) {
    // Sum the outage states directly. Availability can round to one even with nonzero downtime.
    const q = mttr / (mtbf + mttr);
    if (trains === 2) {
      const trainUp = aUnit ** k;
      avail = trainUp * (2 - trainUp);
      down = binomialTail(k, 1, q, aUnit) ** 2;
    } else {
      down = binomialTail(n, n - k + 1, q, aUnit);
      avail = down < 0.5 ? 1 - down : binomialTail(n, k, aUnit, q);
      freq = comb(n, k) * aUnit ** k * q ** (n - k) * k / mtbf * HOURS_PER_YEAR;
    }
  }
  const installed = n * cap;
  return {
    configuration: label(configuration, nIn, kIn),
    units_installed: n,
    units_required: k,
    trains,
    installed_capacity_kw: installed,
    spare_capacity_kw: trains === 1 ? installed - load : installed / 2 - load,
    unit_availability: aUnit,
    availability: avail,
    downtime_h_per_yr: down === null ? null : down * HOURS_PER_YEAR,
    failures_per_yr: freq,
    concurrently_maintainable: trains === 2 || n - 1 >= k,
  };
}

function compute(a) {
  const load = a.it_load_kw;
  const header = a.header ?? 'single';
  const warnings = [];
  const spof = [];
  const subsystems = [];
  let plantA = 1.0;
  let plantDowntime = 0;
  for (const s of a.subsystems) {
    const row = evaluate(load, s.unit_capacity_kw, s.configuration, s.mtbf_h, s.mttr_h, s.n_units, s.k_units);
    row.name = s.name;
    row.comparison = CONFIGURATIONS.map(c => evaluate(load, s.unit_capacity_kw, c, s.mtbf_h, s.mttr_h));
    if (row.availability === null) {
      warnings.push(`${s.name}: availability not established; MTBF and MTTR not given `
        + '(failure-rate data are not held here)');
      plantA = null;
    } else if (plantA !== null) {
      // Count a series outage only when all preceding components are up.
      plantDowntime += plantA * row.downtime_h_per_yr;
      plantA *= row.availability;
    }
    if (row.trains === 1 && row.units_installed === row.units_required) {
      spof.push(`${s.name}: no redundant unit (configuration ${row.configuration})`);
    }
    if (!row.concurrently_maintainable) {
      warnings.push(`${s.name}: a unit cannot be taken out for maintenance without loss of cooling`);
    }
    subsystems.push(row);
  }

  let headerA = null;
  if (header === 'single') spof.push('header: single distribution header (no alternate path)');
  if (a.header_mtbf_h !== undefined) {
    const aH = unitAvailability(a.header_mtbf_h, a.header_mttr_h);
    const qH = a.header_mttr_h / (a.header_mtbf_h + a.header_mttr_h);
    headerA = header === 'single' ? aH : aH * (2 - aH);
    if (header === 'looped') warnings.push('A looped header assumes two independent paths. MTBF and MTTR apply per path. Whole-header data would count redundancy twice.');
    if (plantA !== null) {
      plantDowntime += plantA * (header === 'single' ? qH : qH ** 2) * HOURS_PER_YEAR;
      plantA *= headerA;
    }
  } else {
    warnings.push('header availability not established (no header MTBF and MTTR); header omitted from the product');
  }
  const maintainable = subsystems.every(r => r.concurrently_maintainable) && header === 'looped';
  if (header === 'looped') warnings.push('looped header assumed to have isolation valves for each segment; valves not checked');
  warnings.push('common-cause failures, controls, power supply and shared repair crews are not '
    + 'modelled. Omitted effects can reduce availability. The direction of error depends on the failure model, so actual availability can be higher or lower than this estimate.');

  return {
    result: {
      it_load_kw: load,
      header,
      subsystems,
      header_availability: headerA,
      availability: plantA,
      downtime_h_per_yr: plantA === null ? null : plantDowntime,
      single_points_of_failure: spof,
      concurrently_maintainable: maintainable,
    },
    method: 'Unit steady-state availability A = MTBF / (MTBF + MTTR), exponential failure and repair, each unit with its own '
      + 'repair. k-out-of-n subsystem: A_s = sum over i = k..n of C(n, i) A^i (1 - A)^(n - i). 2N: two independent trains of '
      + 'N units, A_s = 1 - (1 - A^N)^2. N = ceil(load / unit capacity). Repairable koon failure frequency '
      + 'w = C(n, k) A^k (1 - A)^(n - k) k / MTBF per hour, times 8760 h per year (frequency balance, derived in digitalmodel; '
      + 'no published locator held). Subsystems and the header are in series: plant availability is the product. A subsystem '
      + 'is concurrently maintainable when n - 1 >= k (2N always); the plant also needs a looped header.',
    references: [...REFERENCES],
    citations: [{
      code_id: 'Rausand System Reliability Theory Ch. 4', publisher: 'NTNU RAMS Group', revision: 'slides v0.1',
      section: 'slide 12 (k-out-of-n); slides 29 and 32 (koon MTTF)',
      note: 'Method locators as ported by digitalmodel thermal.cooling_redundancy (#8048); no failure-rate values.',
    }],
    assumptions: [
      'Identical, independent units in each subsystem, each with its own repair crew.',
      'Exponential failure and repair times; steady state.',
      `Header: ${header}${header === 'looped' ? ', modelled as two independent paths with isolation valves per segment' : ''}.`,
    ],
    validity_range: [
      'Screening of redundancy configurations; not a reliability block diagram of a specific plant.',
      `Up to 8 subsystems in series and ${MAX_UNITS} units in each, across the N to 2N comparison.`,
      'MTBF and MTTR come from the caller with their source; without them availability is not established.',
    ],
    warnings,
  };
}

// Synthetic hand-check plant: 2 MW on 1 MW chillers (N = 2), A = 990 / (990 + 10) = 0.99 per unit.
const EXAMPLE = {
  it_load_kw: 2000,
  subsystems: [{ name: 'chillers', unit_capacity_kw: 1000, configuration: 'N+1', mtbf_h: 990, mttr_h: 10 }],
  header: 'looped',
};

module.exports = {
  name: 'cooling_redundancy_screen',
  listTitle: 'Cooling redundancy',
  title: 'Data-center cooling redundancy and availability screen',
  description: 'Cooling plant availability and maintainability for N, N+1, N+2, 2N and k-of-n units, from your MTBF and MTTR.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.cooling_redundancy.cooling_redundancy_screen'],
  source: 'mcp-server/tools/cooling-redundancy-screen.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (the tool example: 2 MW on 1 MW chillers, N+1, MTBF 990 h, MTTR 10 h), worked again in this batch: '
        + 'A = 990 / 1000 = 0.99, 2 of 3 up = 0.99^3 + 3 x 0.99^2 x 0.01 = 0.999702, downtime (1 - 0.999702) x 8760 = 2.610 h/yr and '
        + '3 x 0.99^2 x 0.01 x 2 / 990 x 8760 = 0.520 failures/yr, the tool values. The other golden values are digitalmodel '
        + 'thermal.cooling_redundancy.cooling_redundancy_screen (review basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'Units fail and are repaired independently, each with its own repair crew: common-cause failures and shared repair resources are not modelled, so availability is high where they matter.',
      'MTBF and MTTR come from the user: no failure-rate data (IEEE 493 or other) are held, and availability is not established without them.',
      'A looped header is taken as two independent paths, and header availability is not established without its own MTBF and MTTR.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'data-center cooling redundancy and availability', intro: 'compare N, N+1 and 2N cooling plant availability' },
    page: {
      summary: 'Steady-state availability, downtime, failure frequency, spare capacity, single points of failure and '
        + 'concurrent maintainability of a data-center cooling plant, for each subsystem under N, N+1, N+2, 2N and '
        + 'k-out-of-n redundancy, from the MTBF and MTTR the caller supplies.',
      basis: 'k-out-of-n binomial availability (Rausand, System Reliability Theory, Chapter 4), as ported by digitalmodel',
      example: 'A data hall needs 2000 kW of cooling from chillers of 1000 kW each, with an MTBF of 990 h and an MTTR of 10 h, '
        + 'on a looped header. How available is the chiller plant with N+1 chillers, and how does that compare with the other '
        + 'redundancy configurations?',
    },
  },
};
