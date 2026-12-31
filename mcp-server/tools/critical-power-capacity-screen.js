'use strict';

// Critical power capacity and redundancy screen for data-center power paths: N, N+k, 2N and block redundant.
// Port of digitalmodel.power.datacenter.critical_power_capacity.critical_power_capacity_screen (#8074, part of
// digitalmodel#8057), with the same order of arithmetic. Capacity view only; no failure-rate data are held.

const TOL = 1e-9;
const TOPOLOGIES = ['N', 'N+1', 'N+2', 'N+3', '2N', 'block_redundant'];
const MAX_PATHS = 32;


const REFERENCES = [
  'Uptime Institute Tier Standard: Topology, concepts of concurrent maintainability '
    + 'and fault tolerance (cited by concept; no text reproduced)',
  'NEC (NFPA 70), 2020 edition, 215.2(A)(1) and 215.3: continuous load at 125 % '
    + '(a user derating factor of 0.8); Article 645 (information technology equipment) '
    + 'and Article 708 (critical operations power systems) cited by article only',
  'Billinton and Allan, Reliability Evaluation of Power Systems, 2nd ed. (1996), '
    + 'Chapter 2: capacity outage probability table and loss-of-load probability',
  'Forced-outage and failure-rate data: user supplied (IEEE 493 values not held '
    + 'here: not established)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['design_it_load_kw', 'topology', 'path_ratings_kw'],
  properties: {
    design_it_load_kw: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, title: 'IT load [kW]', description: 'Critical IT load the topology shall carry [kW]' },
    topology: {
      enum: TOPOLOGIES,
      title: 'N/N+k shared bus, 2N independent A/B, reserve block last', description: 'N or N+k: modules on one shared output bus; 2N: two independent paths A and B; '
        + 'block_redundant: active blocks plus one reserve block, given last',
    },
    path_ratings_kw: {
      type: 'array', minItems: 1, maxItems: MAX_PATHS,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 1e6 },
      title: 'Per module/path/block, 2 paths for 2N [kW]', description: 'Rating of each module, each path (2N: exactly two) or each block with the reserve last [kW]',
    },
    derating_factors: {
      type: 'array', maxItems: 8,
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'factor'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 40, title: 'Cause', description: 'For example ambient, altitude, continuous_load' },
          factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, title: 'All ratings [-]', description: 'Factor in (0, 1] on every rating [-]' },
        },
      },
      title: 'Multiply factors. NEC 215.2(A)(1) continuous load 0.8', description: 'Derating factors applied to every rating; their product is used. 0.8 applies the NEC 215.2(A)(1) 125 % continuous-load rule',
    },
    maintenance_mode: { type: 'boolean', title: 'Worst unit out before failure, default false', description: 'Take the worst unit out for planned work first, then check a further failure; default false' },
  },
};

function kindOf(topology) {
  if (topology === '2N') return ['2N', 0];
  if (topology === 'block_redundant') return ['block', 0];
  return ['parallel', topology === 'N' ? 0 : Number(topology.slice(2))];
}

function crossCheck(a) {
  const n = a.path_ratings_kw.length;
  if (a.topology === '2N' && n !== 2) return 'path_ratings_kw: 2N takes exactly two path ratings (A and B)';
  if (a.topology === 'block_redundant' && n < 2) {
    return 'path_ratings_kw: block_redundant takes at least one active block and the reserve block';
  }
  if (a.maintenance_mode && n < 2) return 'maintenance_mode: needs at least two paths, modules or blocks';
  if (kindOf(a.topology)[1] >= n) return 'topology: N+k must leave at least one module after k losses';
  const names = (a.derating_factors ?? []).map(d => d.name);
  if (new Set(names).size !== names.length) return 'derating_factors: each name once';
  return null;
}

// Python f"{x:g}" (6 significant digits, trailing zeros dropped), as the engine writes kW in its messages.
// The engine works in exact fractions and formats the nearest double; rounding x to 12 significant digits
// first removes float roundoff of the same decimal. toPrecision rounds an exact tie up; Python rounds it to even.
function fmtG(value) {
  if (value === 0) return '0';
  const x = Number(value.toPrecision(12));
  const digits = x.toExponential(20);
  let [mant, exp] = x.toExponential(5).split('e');
  if (/^-?\d\.\d{5}50*e/.test(digits) && Number(digits.charAt(digits.indexOf('.') + 5)) % 2 === 0) {
    mant = digits.slice(0, digits.indexOf('.') + 6);
    exp = digits.split('e')[1];
  }
  const e = Number(exp);
  const m = mant.replace(/\.?0+$/, '');
  if (e < -4 || e >= 6) return `${m}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  const [whole, frac = ''] = m.replace('-', '').split('.');
  const d = whole + frac;
  const point = e + 1;
  const body = point <= 0 ? `0.${'0'.repeat(-point)}${d}` : (d.length <= point ? d + '0'.repeat(point - d.length) : `${d.slice(0, point)}.${d.slice(point)}`);
  return (m.startsWith('-') ? '-' : '') + body;
}

const sum = xs => xs.reduce((s, x) => s + x, 0);

function shortfall(kind, usable, out, load) {
  const n = usable.length;
  if (kind === 'parallel') return Math.max(0.0, load - sum(usable.filter((_, i) => !out.has(i))));
  if (kind === '2N') {
    const live = usable.filter((_, i) => !out.has(i));
    if (!live.length) return load;
    if (live.length === 1) return Math.max(0.0, load - live[0]);
    return sum(live.map(u => Math.max(0.0, load / 2.0 - u)));
  }
  const reserve = n - 1;
  const share = load / (n - 1);
  let short = 0.0;
  let transferred = 0.0;
  for (let i = 0; i < n - 1; i += 1) {
    if (out.has(i)) transferred += share;
    else short += Math.max(0.0, share - usable[i]);
  }
  if (transferred) {
    const cover = out.has(reserve) ? 0.0 : usable[reserve];
    short += Math.max(0.0, transferred - cover);
  }
  return short;
}

function usableCapacity(kind, usable, out) {
  if (kind === 'block') {
    const reserve = usable.length - 1;
    const limits = usable.slice(0, reserve).filter((_, i) => !out.has(i));
    const lost = reserve - limits.length;
    if (lost) {
      if (out.has(reserve)) return 0;
      limits.push(usable[reserve] / lost); // The reserve carries all lost shares.
    }
    return reserve * Math.min(...limits);
  }
  const live = usable.filter((_, i) => !out.has(i));
  if (kind === '2N') return live.length === 2 ? Math.min(...live) : (live.length ? live[0] : 0.0);
  return sum(live);
}

function pathLoads(kind, usable, out, load) {
  const n = usable.length;
  const live = [];
  for (let i = 0; i < n; i += 1) if (!out.has(i)) live.push(i);
  const loads = new Array(n).fill(0.0);
  if (kind === 'parallel') {
    const total = sum(live.map(i => usable[i]));
    for (const i of live) loads[i] = load * usable[i] / total;
  } else if (kind === '2N') {
    for (const i of live) loads[i] = load / live.length;
  } else {
    const reserve = n - 1;
    const share = load / (n - 1);
    let lost = 0;
    for (let i = 0; i < reserve; i += 1) {
      if (out.has(i)) lost += 1;
      else loads[i] = share;
    }
    if (lost && !out.has(reserve)) loads[reserve] = share * lost;
  }
  return loads;
}

function worst(kind, usable, baseOut, load) {
  let wi = null;
  let ws = -1.0;
  for (let i = 0; i < usable.length; i += 1) {
    if (baseOut.has(i)) continue;
    const s = shortfall(kind, usable, new Set([...baseOut, i]), load);
    if (s > ws + TOL) {
      wi = i;
      ws = s;
    }
  }
  return [wi, Math.max(ws, 0.0)];
}

function compute(a) {
  const load = a.design_it_load_kw;
  const [kind, k] = kindOf(a.topology);
  const derating = a.derating_factors ?? [];
  let factor = 1.0;
  for (const d of derating) factor *= d.factor;
  const usable = a.path_ratings_kw.map(r => r * factor);
  const n = usable.length;
  const label = { parallel: 'module', '2N': 'path', block: 'block' }[kind];
  const names = kind === '2N' ? ['path A', 'path B'] : usable.map((_, i) => `${label} ${i + 1}`);
  if (kind === 'block') names[n - 1] = `block ${n} (reserve)`;

  const warnings = [];
  let out = new Set();
  let maint = null;
  if (a.maintenance_mode) {
    let bestI = null;
    let bestS = -1.0;
    let bestP = -1.0;
    for (let m = 0; m < n; m += 1) {
      const planned = shortfall(kind, usable, new Set([m]), load);
      const s = Math.max(worst(kind, usable, new Set([m]), load)[1], planned);
      // A tie after a second loss must not hide a planned-work deficit (digitalmodel#8646).
      if (s > bestS + TOL || (Math.abs(s - bestS) <= TOL && planned > bestP + TOL)) {
        bestI = m;
        bestS = s;
        bestP = planned;
      }
    }
    maint = bestI;
    out = new Set([bestI]);
    warnings.push(`maintenance mode: ${names[bestI]} is out for planned work; the result describes that state`);
  }

  const normalShort = shortfall(kind, usable, out, load);
  if (normalShort > TOL) {
    warnings.push(`design IT load exceeds usable capacity: ${fmtG(normalShort)} kW not carried `
      + 'with every in-service unit running');
  }
  const [wi, ws] = worst(kind, usable, out, load);
  const spofs = [];
  for (let i = 0; i < n; i += 1) {
    if (out.has(i)) continue;
    const s = shortfall(kind, usable, new Set([...out, i]), load);
    if (s > normalShort + TOL || (s > TOL && n - out.size === 1)) {
      spofs.push(`${names[i]}: its loss leaves ${fmtG(s)} kW of load not carried`);
    }
  }
  if (kind === 'parallel') {
    spofs.push('parallel bus: the common output bus of the paralleled modules is shared by '
      + 'all of them (assumed from the topology; not modelled)');
  }
  if (kind === 'block') {
    spofs.push("transfer switch of each active block: its failure drops that block's load "
      + '(assumed from the topology; not modelled)');
  }
  if (kind === '2N') {
    warnings.push('2N assumes dual-corded loads; single-corded loads need a transfer switch, '
      + 'which is then a single point of failure for those loads');
  }
  const maintainable = ws <= TOL && normalShort <= TOL;
  const faultTolerant = maintainable && (kind === '2N' || kind === 'block');
  if (kind === 'parallel' && k) {
    // Firm capacity: the n - k smallest modules, after the k largest are lost (digitalmodel#8646).
    const firm = sum([...usable].sort((x, y) => x - y).slice(0, n - k));
    if (load - firm > TOL) {
      warnings.push(`declared N+${k} fails: loss of the ${k} largest modules leaves ${fmtG(load - firm)} kW unserved`);
    }
  }
  // The redundancy the topology declares, judged in the design state (every unit in service, maintenance mode or not):
  // N carries the load; N+k carries it after its k largest modules are lost; 2N and block redundant carry it after
  // the worst single loss of a path or block.
  const none = new Set();
  let declaredShort;
  if (kind === 'parallel') {
    const largest = usable.map((u, i) => [u, i]).sort((x, y) => y[0] - x[0]).slice(0, k).map(([, i]) => i);
    declaredShort = shortfall(kind, usable, new Set(largest), load);
  } else {
    declaredShort = Math.max(shortfall(kind, usable, none, load), worst(kind, usable, none, load)[1]);
  }
  declaredShort = Math.max(declaredShort, 0.0);
  const declaredMet = declaredShort <= TOL;
  warnings.push('capacity view only: switchgear, transfer switches, cables, controls, '
    + 'transfer time and ride-through are not checked');

  const loads = pathLoads(kind, usable, out, load);
  let util = -Infinity;
  loads.forEach((pl, i) => { if (pl > 0) util = Math.max(util, pl / usable[i]); });

  return {
    result: {
      design_it_load_kw: load,
      topology: a.topology,
      derating_product: factor,
      usable_kw_per_path: usable,
      usable_kw: usableCapacity(kind, usable, out),
      path_load_kw: loads,
      utilisation: util,
      normal_shortfall_kw: normalShort,
      maintenance_unit: maint === null ? null : names[maint],
      worst_single_failure: {
        unit: wi === null ? null : names[wi],
        remaining_kw: wi === null ? null : usableCapacity(kind, usable, new Set([...out, wi])),
        shortfall_kw: ws,
      },
      concurrently_maintainable: maintainable,
      fault_tolerant: faultTolerant,
      declared_redundancy_shortfall_kw: declaredShort,
      declared_redundancy_met: declaredMet,
      single_points_of_failure: spofs,
    },
    method: 'Usable rating = rating x product of the derating factors. N and N+k: modules on one shared output bus, load '
      + 'shared in proportion to usable rating, usable capacity the sum. 2N: two independent paths, dual-corded load split '
      + 'equally, either path carries the whole load, usable capacity the smaller path. Block redundant: equal shares on the '
      + 'active blocks; the reserve block (last rating) picks up a lost block. Each unit is removed in turn; the shortfall is '
      + 'the load not carried. Concurrently maintainable (capacity view): no shortfall for any single removal; fault tolerant: '
      + 'that and no shared output bus. Declared redundancy (design state, every unit in service): N carries the load, N+k '
      + 'carries it after its k largest modules are lost, 2N and block redundant carry it after the worst single loss; it is '
      + 'met when that leaves no shortfall. Maintenance mode removes the unit that leaves the worst further failure first. '
      + 'Utilisation is the highest load-to-usable ratio of the units in the evaluated state.',
    references: [...REFERENCES],
    citations: [
      {
        code_id: 'NFPA 70 (NEC)', publisher: 'NFPA', revision: '2020', section: '215.2(A)(1), 215.3',
        note: 'Continuous load at 125 %: the basis for a 0.8 derating factor the caller may give; not applied by the tool.',
      },
      {
        code_id: 'Uptime Institute Tier Standard: Topology', publisher: 'Uptime Institute', revision: 'not stated',
        section: 'concurrent maintainability and fault tolerance (concepts)',
        note: 'Cited by concept, as in digitalmodel power.datacenter.critical_power_capacity (#8074); no text reproduced.',
      },
    ],
    assumptions: [
      'N and N+k modules share one output bus; load shares in proportion to usable rating.',
      '2N load is dual-corded and splits equally between the paths.',
      'Block redundant: equal shares on the active blocks; one reserve block, given last, picks up a lost block.',
    ],
    validity_range: [
      'Capacity screen of a power topology; not a single-line diagram, a design or a tier certification.',
      `Up to ${MAX_PATHS} paths, modules or blocks; derating factors in (0, 1].`,
      'Switchgear, transfer switches, cables, controls, transfer time and ride-through are not checked.',
    ],
    warnings,
  };
}

// Synthetic hand-check case: four 500 kW UPS modules (N+1) at 0.95 ambient derating carry 1350 kW.
const EXAMPLE = {
  design_it_load_kw: 1350,
  topology: 'N+1',
  path_ratings_kw: [500, 500, 500, 500],
  derating_factors: [{ name: 'ambient', factor: 0.95 }],
};

module.exports = {
  name: 'critical_power_capacity_screen',
  listTitle: 'Power capacity',
  title: 'Data-center critical power capacity and redundancy screen',
  description: 'Usable kW, worst single failure, concurrent maintainability and single points of failure for N, N+k, 2N and block-redundant power paths.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.datacenter.critical_power_capacity.critical_power_capacity_screen'],
  source: 'mcp-server/tools/critical-power-capacity-screen.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The capacity arithmetic of the golden review basis, written by hand in the tool test '
        + 'and worked again in this batch for the tool example (1350 kW on four 500 kW UPS modules, N+1, 0.95 ambient derating): '
        + '4 x 500 x 0.95 = 1900 kW usable, utilisation 1350 / 1900 = 0.71053; one module lost leaves 1425 kW against 1350 kW, no '
        + 'shortfall; block redundant with a 400 kW reserve limits three equal shares to 1200 kW for one transfer and 600 kW for two. '
        + 'The tool equals digitalmodel power.datacenter.critical_power_capacity in parity. No published tier or capacity worked example is pinned.',
    },
    known_limits: [
      'Capacity view only: switchgear, transfer switches, cables, controls, transfer time and ride-through are not checked, so a topology that passes here can still fail at those parts.',
      'Single points of failure such as the shared parallel bus are named from the topology, not modelled.',
      '2N assumes dual-corded loads splitting equally; single-corded loads need a transfer switch that is not checked.',
      'Derating factors come from the caller; Uptime Tier and NEC values are not held, and the result is not a tier certification.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'data-center critical power capacity and redundancy', intro: 'check usable kW and the worst single failure of N+1, 2N or block-redundant power' },
    page: {
      summary: 'Usable capacity per path, utilisation, the worst single-failure shortfall, concurrent maintainability, '
        + 'fault tolerance (capacity view) and single points of failure of a data-center critical power topology: '
        + 'N, N+k, 2N or block redundant, with derating factors and an optional maintenance state.',
      basis: 'Capacity arithmetic per topology, Uptime Institute Tier concepts cited by concept, NEC 215.2(A)(1) for a continuous-load factor, as ported by digitalmodel',
      example: 'A data hall has a critical IT load of 1350 kW on four 500 kW UPS modules in N+1 on one bus, derated by 0.95 for ambient. '
        + 'What is the usable capacity, and does the hall still carry its load if the worst module fails?',
    },
  },
};
