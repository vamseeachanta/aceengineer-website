'use strict';

// Cooling redundancy and availability screen for a data-center cooling plant: N, N+1, N+2, 2N and k-out-of-n.
// Port of digitalmodel.thermal.cooling_redundancy.cooling_redundancy_screen (#8048, part of digitalmodel#8044),
// with the same order of arithmetic. Failure-rate data are user inputs, or one of five TM 5-698-5 rows
// copied from digitalmodel.thermal.cooling_reliability_data (#8307).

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

// digitalmodel.thermal.cooling_reliability_data.TM_5_698_5: US Army TM 5-698-5 (22 July 2006), appendix B,
// PREP database version 4.2; printed MTBF [h] and MTTR [h] (repair downtime, no logistics delay).
const TM5_SOURCE = 'TM 5-698-5 (22 July 2006), appendix B';
const TM5 = {
  'H10-000': ['chiller, all types', 'B-4', 74109.90, 12.62],
  'H10-200': ['chiller, centrifugal', 'B-4', 190872.1, 14.52],
  'H14-000': ['cooling tower, all types', 'B-5', 272229.7, 80.89],
  'H26-000': ['pump, all types', 'B-9', 1387387.0, 7.09],
  'H26-100': ['pump, centrifugal', 'B-9', 1507638.0, 6.75],
};

function failureData(item) {
  const [name, page, mtbf, mttr] = TM5[item];
  return { item, name, mtbf_h: mtbf, mttr_h: mttr, locator: `${TM5_SOURCE}, page ${page}, Item ${item}` };
}

const positive = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });

const subsystemSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'unit_capacity_kw', 'configuration'],
  properties: {
    name: { type: 'string', maxLength: 40, description: 'Subsystem, for example chillers, pumps, CDUs, towers' },
    unit_capacity_kw: positive(100000, 'Cooling capacity of one unit [kW]'),
    configuration: {
      enum: [...CONFIGURATIONS, 'k_of_n'],
      description: 'N, N+1, N+2, 2N (two trains of N), or k_of_n with n_units and k_units',
    },
    n_units: { type: 'integer', minimum: 1, maximum: MAX_UNITS, description: 'Units installed, k_of_n only [-]' },
    k_units: { type: 'integer', minimum: 1, maximum: MAX_UNITS, description: 'Units that carry the load, k_of_n only; default N [-]' },
    mtbf_h: positive(1e7, 'Unit mean time between failures, from your reliability source [h]'),
    mttr_h: positive(1e5, 'Unit mean time to restore [h]'),
    failure_data_item: { enum: Object.keys(TM5), description: 'TM 5-698-5 appendix B item for MTBF and MTTR, instead of mtbf_h and mttr_h' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['it_load_kw', 'subsystems'],
  properties: {
    it_load_kw: positive(1e6, 'Cooling load the plant shall carry [kW]'),
    subsystems: { type: 'array', minItems: 1, maxItems: 8, items: subsystemSchema, description: 'Subsystems in series in the cooling path; without MTBF and MTTR availability is not established' },
    header: { enum: ['single', 'looped'], description: 'Distribution header, default single' },
    header_mtbf_h: positive(1e7, 'Header mean time between failures [h]'),
    header_mttr_h: positive(1e5, 'Header mean time to restore [h]'),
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
    if (s.failure_data_item !== undefined && (s.mtbf_h !== undefined || s.mttr_h !== undefined)) {
      return `${at}: give failure_data_item or mtbf_h and mttr_h, not both`;
    }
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
  return null;
}

// Exact for n <= 50, as math.comb.
function comb(n, r) {
  let c = 1;
  for (let j = 0; j < r; j += 1) c = (c * (n - j)) / (j + 1);
  return c;
}

const unitAvailability = (mtbf, mttr) => mtbf / (mtbf + mttr);

function koonAvailability(n, k, a) {
  let s = 0;
  for (let i = k; i <= n; i += 1) s += comb(n, i) * a ** i * (1.0 - a) ** (n - i);
  return s;
}

function koonFailureFrequency(n, k, mtbf, mttr) {
  const a = unitAvailability(mtbf, mttr);
  return comb(n, k) * a ** k * (1.0 - a) ** (n - k) * k / mtbf;
}

function label(configuration, n, k) {
  return configuration === 'k_of_n' ? `${k ?? 'N'}-of-${n}` : configuration;
}

function evaluate(load, cap, configuration, mtbf, mttr, nIn, kIn) {
  const [n, k, trains] = units(load, cap, configuration, nIn, kIn);
  const haveData = mtbf !== undefined && mttr !== undefined;
  const aUnit = haveData ? unitAvailability(mtbf, mttr) : null;
  let freq = null;
  let avail;
  let maintainable;
  if (trains === 2) {
    avail = haveData ? 1.0 - (1.0 - aUnit ** k) ** 2 : null;
    maintainable = true;
  } else {
    avail = haveData ? koonAvailability(n, k, aUnit) : null;
    if (haveData) freq = koonFailureFrequency(n, k, mtbf, mttr) * HOURS_PER_YEAR;
    maintainable = n - 1 >= k;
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
    downtime_h_per_yr: avail === null ? null : (1.0 - avail) * HOURS_PER_YEAR,
    failures_per_yr: freq,
    concurrently_maintainable: maintainable,
  };
}

function compute(a) {
  const load = a.it_load_kw;
  const header = a.header ?? 'single';
  const warnings = [];
  const spof = [];
  const subsystems = [];
  let plantA = 1.0;
  let tm5Used = false;
  for (const s of a.subsystems) {
    const data = s.failure_data_item === undefined ? null : failureData(s.failure_data_item);
    const mtbf = data ? data.mtbf_h : s.mtbf_h;
    const mttr = data ? data.mttr_h : s.mttr_h;
    const row = evaluate(load, s.unit_capacity_kw, s.configuration, mtbf, mttr, s.n_units, s.k_units);
    row.name = s.name;
    row.comparison = CONFIGURATIONS.map(c => evaluate(load, s.unit_capacity_kw, c, mtbf, mttr));
    if (data) {
      row.failure_data = data;
      tm5Used = true;
      warnings.push(`${s.name}: ${data.item}: TM 5-698-5 category average over surveyed commercial, industrial and `
        + 'utility sites, not data-center plant data; MTTR excludes logistics delay, so availability is inherent');
    }
    if (row.availability === null) {
      warnings.push(`${s.name}: availability not established; MTBF and MTTR not given `
        + '(failure-rate data are not held here)');
      plantA = null;
    } else if (plantA !== null) {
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
    headerA = header === 'single' ? aH : 1.0 - (1.0 - aH) ** 2;
    if (header === 'looped') warnings.push('looped header modelled as two independent paths (screening assumption)');
    if (plantA !== null) plantA *= headerA;
  } else {
    warnings.push('header availability not established (no header MTBF and MTTR); header omitted from the product');
  }
  const maintainable = subsystems.every(r => r.concurrently_maintainable) && header === 'looped';
  if (header === 'looped') warnings.push('looped header assumed to have isolation valves for each segment; valves not checked');
  warnings.push('common-cause failures, controls, power supply and shared repair crews are not '
    + 'modelled; the true availability is lower');

  return {
    result: {
      it_load_kw: load,
      header,
      subsystems,
      header_availability: headerA,
      availability: plantA,
      downtime_h_per_yr: plantA === null ? null : (1.0 - plantA) * HOURS_PER_YEAR,
      single_points_of_failure: spof,
      concurrently_maintainable: maintainable,
    },
    method: 'Unit steady-state availability A = MTBF / (MTBF + MTTR), exponential failure and repair, each unit with its own '
      + 'repair. k-out-of-n subsystem: A_s = sum over i = k..n of C(n, i) A^i (1 - A)^(n - i). 2N: two independent trains of '
      + 'N units, A_s = 1 - (1 - A^N)^2. N = ceil(load / unit capacity). Repairable koon failure frequency '
      + 'w = C(n, k) A^k (1 - A)^(n - k) k / MTBF per hour, times 8760 h per year (frequency balance, derived in digitalmodel; '
      + 'no published locator held). Subsystems and the header are in series: plant availability is the product. A subsystem '
      + 'is concurrently maintainable when n - 1 >= k (2N always); the plant also needs a looped header.',
    references: tm5Used ? [...REFERENCES, 'US Army TM 5-698-5 (22 July 2006), appendix B, PREP database version 4.2: '
      + 'failure_data_item rows (pages B-4, B-5, B-9)'] : [...REFERENCES],
    citations: [{
      code_id: 'Rausand System Reliability Theory Ch. 4', publisher: 'NTNU RAMS Group', revision: 'slides v0.1',
      section: 'slide 12 (k-out-of-n); slides 29 and 32 (koon MTTF)',
      note: 'Method locators as ported by digitalmodel thermal.cooling_redundancy (#8048); no failure-rate values.',
    }, ...(tm5Used ? [{
      code_id: 'US Army TM 5-698-5', publisher: 'US Army (approved for public release)', revision: '22 July 2006',
      section: 'appendix B, PREP database version 4.2, pages B-4, B-5 and B-9',
      note: 'Printed MTBF and MTTR of the failure_data_item rows, as held by digitalmodel thermal.cooling_reliability_data (#8307).',
    }] : [])],
    assumptions: [
      'Identical, independent units in each subsystem, each with its own repair crew.',
      'Exponential failure and repair times; steady state.',
      `Header: ${header}${header === 'looped' ? ', modelled as two independent paths with isolation valves per segment' : ''}.`,
    ],
    validity_range: [
      'Screening of redundancy configurations; not a reliability block diagram of a specific plant.',
      `Up to 8 subsystems in series and ${MAX_UNITS} units in each, across the N to 2N comparison.`,
      'MTBF and MTTR come from the caller with their source, or from a TM 5-698-5 item; without them availability is not established.',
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
  title: 'Data-center cooling redundancy and availability screen',
  description: 'Cooling plant availability and maintainability for N, N+1, N+2, 2N and k-of-n units, from your MTBF and MTTR.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.cooling_redundancy.cooling_redundancy_screen'],
  source: 'mcp-server/tools/cooling-redundancy-screen.js',
  links: {},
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
