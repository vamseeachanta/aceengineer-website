'use strict';

// Critical power capacity and redundancy screen for data-center power paths: N, N+k, 2N and block redundant.
// Port of digitalmodel.power.datacenter.critical_power_capacity.critical_power_capacity_screen (#8074, part of
// digitalmodel#8057), with the same order of arithmetic except where noted (#610 follow-up): sums are exact (fsum),
// the worst unit is the true maximum before any tolerance, and a block-redundant state's usable capacity is the load
// it carries under equal shares. Capacity view only; no failure-rate data are held.

const { fsum, ulp } = require('../numeric');

// Shortfall tolerance [kW]: 1e-9 kW, widened to 4 ulp of the load above about 2.1e6 kW, where 1e-9 kW is less than
// the rounding of the load itself.
const TOL = 1e-9;
const tolFor = load => Math.max(TOL, 4 * ulp(load));
const TOPOLOGIES = ['N', 'N+1', 'N+2', 'N+3', '2N', 'block_redundant'];
const MAX_PATHS = 32;


const REFERENCES = [
  'Uptime Institute Tier Standard: Topology, concepts of concurrent maintainability '
    + 'and fault tolerance (cited by concept; no text reproduced)',
  'NEC (NFPA 70), 2020 edition, 215.2(A)(1) and 215.3: continuous load at 125 % '
    + '(a user derating factor of 0.8); Article 645 (information technology equipment) '
    + 'and Article 708 (critical operations power systems) cited by article only',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['design_it_load_kw', 'topology', 'path_ratings_kw'],
  properties: {
    design_it_load_kw: { type: 'number', exclusiveMinimum: 0, maximum: 1e7, description: 'Critical IT load the topology shall carry [kW]' },
    topology: {
      enum: TOPOLOGIES,
      description: 'N or N+k: modules on one shared output bus; 2N: two independent paths A and B; '
        + 'block_redundant: active blocks plus one reserve block, given last',
    },
    path_ratings_kw: {
      type: 'array', minItems: 1, maxItems: MAX_PATHS,
      items: { type: 'number', exclusiveMinimum: 0, maximum: 1e6 },
      description: 'Rating of each module, each path (2N: exactly two) or each block with the reserve last [kW]',
    },
    derating_factors: {
      type: 'array', maxItems: 8,
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'factor'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 40, description: 'For example ambient, altitude, continuous_load' },
          factor: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Factor in (0, 1] on every rating [-]' },
        },
      },
      description: 'Derating factors applied to every rating; their product is used. 0.8 applies the NEC 215.2(A)(1) 125 % continuous-load rule',
    },
    maintenance_mode: { type: 'boolean', description: 'Take the worst unit out for planned work first, then check a further failure; default false' },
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
  const names = (a.derating_factors ?? []).map(d => d.name);
  if (new Set(names).size !== names.length) return 'derating_factors: each name once';
  // The validator enforces minLength 1; a name of spaces only names nothing either.
  if (names.some(x => !x.trim())) return 'derating_factors: each name needs a visible character, for example ambient';
  return null;
}

// Python f"{x:.1f}": round half to even on the exact binary value; toFixed rounds an exact tie up.
function fmt1(x) {
  if (Number.isInteger(x * 4) && !Number.isInteger(x * 2)) {
    const lo = Math.floor(x * 10);
    return ((lo % 2 === 0 ? lo : lo + 1) / 10).toFixed(1);
  }
  return x.toFixed(1);
}

// Exact sums, so that units that meet a demand exactly are not reported short by rounding (#610 follow-up, point 2).
const sum = xs => fsum(xs);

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

function remaining(kind, usable, out) {
  if (kind === 'block') return usableCapacity(kind, usable, out);
  const live = usable.filter((_, i) => !out.has(i));
  if (kind === '2N') return live.length === 2 ? Math.min(...live) : (live.length ? live[0] : 0.0);
  return sum(live);
}

// Usable capacity of the state: the largest load it carries with no shortfall under the topology's sharing rule
// (2N: the smaller path, which can carry the whole load alone). Block redundant: each active block takes
// load / n_active and the reserve takes the shares of the lost blocks, so the smallest block per share sets the
// capacity, not the sum of the ratings (#610 follow-up, point 3).
function usableCapacity(kind, usable, out) {
  if (kind === 'parallel') return sum(usable.filter((_, i) => !out.has(i)));
  if (kind === '2N') return remaining(kind, usable, out);
  const reserve = usable.length - 1;
  let perShare = Infinity;
  let lost = 0;
  for (let i = 0; i < reserve; i += 1) {
    if (out.has(i)) lost += 1;
    else perShare = Math.min(perShare, usable[i]);
  }
  if (lost) perShare = out.has(reserve) ? 0.0 : Math.min(perShare, usable[reserve] / lost);
  return reserve * perShare;
}

// Sum of the usable ratings of the units in service, whether or not the sharing rule can use them.
function installedCapacity(usable, out) {
  return sum(usable.filter((_, i) => !out.has(i)));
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
    // The true maximum; the tolerance applies only to the verdict (#610 follow-up, point 1). Exact ties keep the first.
    if (s > ws) {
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
    for (let m = 0; m < n; m += 1) {
      const s = Math.max(worst(kind, usable, new Set([m]), load)[1], shortfall(kind, usable, new Set([m]), load));
      if (s > bestS) {
        bestI = m;
        bestS = s;
      }
    }
    maint = bestI;
    out = new Set([bestI]);
    warnings.push(`maintenance mode: ${names[bestI]} is out for planned work; the result describes that state`);
  }

  const tol = tolFor(load);
  const normalShort = shortfall(kind, usable, out, load);
  const usableKw = usableCapacity(kind, usable, out);
  const installedKw = installedCapacity(usable, out);
  if (normalShort > tol) {
    warnings.push(`design IT load exceeds usable capacity (${fmt1(usableKw)} kW): ${fmt1(normalShort)} kW not carried `
      + `with every in-service unit running${maint === null ? '' : `, ${names[maint]} out`}`);
  }
  if (kind === 'block') {
    const loaded = sum(pathLoads(kind, usable, out, load).map((pl, i) => (pl > 0 ? usable[i] : 0.0)));
    if (usableKw < loaded - tol) {
      warnings.push(`block redundant: equal shares let ${fmt1(usableKw)} kW of the ${fmt1(loaded)} kW rating of the `
        + 'loaded blocks be used; the smallest block per share sets the capacity');
    }
  }
  const [wi, ws] = worst(kind, usable, out, load);
  const spofs = [];
  for (let i = 0; i < n; i += 1) {
    if (out.has(i)) continue;
    const s = shortfall(kind, usable, new Set([...out, i]), load);
    if (s > normalShort + tol || (s > tol && n - out.size === 1)) {
      spofs.push(`${names[i]}: its loss leaves ${fmt1(s)} kW of load not carried`);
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
  const maintainable = ws <= tol && normalShort <= tol;
  const faultTolerant = maintainable && (kind === '2N' || kind === 'block');
  if (kind === 'parallel' && k) {
    const nNeeded = Math.ceil(load / Math.max(...usable) - TOL);
    if (n < nNeeded + k) {
      warnings.push(`declared N+${k} but ${n} modules installed against ${nNeeded} needed at the largest usable rating`);
    }
  }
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
      usable_kw: usableKw,
      installed_usable_kw: installedKw,
      path_load_kw: loads,
      utilisation: util,
      normal_shortfall_kw: normalShort,
      maintenance_unit: maint === null ? null : names[maint],
      worst_single_failure: {
        unit: wi === null ? null : names[wi],
        remaining_kw: wi === null ? null : remaining(kind, usable, new Set([...out, wi])),
        shortfall_kw: ws,
      },
      concurrently_maintainable: maintainable,
      fault_tolerant: faultTolerant,
      single_points_of_failure: spofs,
    },
    method: 'Usable rating = rating x product of the derating factors. N and N+k: modules on one shared output bus, load '
      + 'shared in proportion to usable rating, usable capacity the sum. 2N: two independent paths, dual-corded load split '
      + 'equally, either path carries the whole load, usable capacity the smaller path. Block redundant: equal shares on the '
      + 'active blocks; the reserve block (last rating) picks up a lost block; usable capacity is the number of active blocks times '
      + 'the smallest load per share any loaded block can take. Installed capacity is the sum of the in-service usable ratings. Each unit is removed in turn; the shortfall is '
      + 'the load not carried; the worst unit is the largest shortfall, and a shortfall above 1e-9 kW (4 ulp of the load '
      + 'above about 2.1e6 kW) fails a verdict. Concurrently maintainable (capacity view): no shortfall for any single removal; fault tolerant: '
      + 'that and no shared output bus. Maintenance mode removes the unit that leaves the worst further failure first. '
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
  title: 'Data-center critical power capacity and redundancy screen',
  description: 'Usable kW, worst single failure, concurrent maintainability and single points of failure for N, N+k, 2N and block-redundant power paths.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.power.datacenter.critical_power_capacity.critical_power_capacity_screen'],
  source: 'mcp-server/tools/critical-power-capacity-screen.js',
  links: {},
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
