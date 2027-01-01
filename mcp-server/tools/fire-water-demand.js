'use strict';

// Fire-water demand of one design fire area, ring main, pump head and redundancy (screening).
// Port of digitalmodel.process_piping.floater_screen.fire_water_demand (digitalmodel #7720), demand,
// two-path ring main and the single-loop ring main with segments (ring_main_network):
//   zone flow      Q_i = A_i r_i 60 / 1000          [m3/h], r_i in L/min/m2 from the caller's cited basis
//   demand         Q = sum Q_i + n_h q_h
//   ring main      Q_a + Q_b = Q with h_a(Q_a) = h_b(Q_b), by bisection on Q_a (Darcy-Weisbach, line_pressure_drop)
//   ring segments  segment i joins node i to node i+1 (the last back to supply node 0) and carries Q0 - S_i,
//                  S_i the offtake at nodes 1..i; Q0 by bisection so that the signed head losses sum to zero,
//                  or, with closed sectioning valves, two branches fed from node 0 by continuity
//   pump           p = p_remote + rho g (h + dz) / 1000   [kPa], h and dz to the governing offtake node
//   redundancy     system i counts when f Q <= Q_i and H <= H_i (1e-9 relative, common.limits.within_limit);
//                  the largest pairwise-independent set of those (foam_system.pump_redundancy) must hold N
// The engine's ring_main_mesh (pipes) mode and the fittings and service inputs are not ported; they are
// refused as unknown fields.
const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { atMost } = require('../limits');
const CASE_FOLD = require('../data/case-fold-15');
const { fsum } = require('../numeric');
const linePressureDrop = require('./line-pressure-drop');

const GRAVITY_M_S2 = 9.80665; // standard gravity (CGPM 1901), as in digitalmodel

const REFERENCES = [
  'Deluge demand = sum(area x application rate); rates from the caller\'s cited basis',
  'Ring main split by equal Darcy-Weisbach head loss on the two paths (line_pressure_drop)',
];

// Identical titles let tools/list reuse the rate, hydrant and pump citation fields.
// The catalogue keeps the field-specific descriptions below.
const basisSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['standard', 'edition', 'clause'],
  title: 'Citation',
  properties: {
    standard: { type: 'string', minLength: 1, maxLength: 200, title: '[-]', description: 'Standard or design basis [-]' },
    edition: { type: 'string', minLength: 1, maxLength: 100, title: '[-]', description: 'Edition or revision [-]' },
    clause: { type: 'string', minLength: 1, maxLength: 200, title: '[-]', description: 'Clause or table [-]' },
    note: { type: 'string', maxLength: 500, description: '[-]' },
  },
};

const MAX_SYSTEMS = 16; // foam_system.pump_redundancy.MAX_SYSTEMS: exhaustive independent-set search

const RING_BALANCE_REL_TOL = 1e-9; // floater_screen.RING_BALANCE_REL_TOL, relative to the summed |head loss|

const pathLoss = {
  type: 'number', minimum: 0, maximum: 1000, title: 'Default 0 [dimensionless]', description: 'Sum of fitting K values, default 0 [dimensionless]',
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['deluge_zones', 'rate_basis'],
  properties: {
    deluge_zones: {
      type: 'array',
      minItems: 1,
      maxItems: 20,
      title: 'One fire area, all at once',
      description: 'Zones discharging at the same time in the design fire area',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['area_m2', 'application_rate_lpm_m2'],
        properties: {
          name: { type: 'string', maxLength: 100, description: '[-]' },
          area_m2: { type: 'number', exclusiveMinimum: 0, maximum: 100000, title: '[m2]', description: 'Protected area [m2]' },
          application_rate_lpm_m2: {
            type: 'number', exclusiveMinimum: 0, maximum: 1000, title: '[L/min/m2]', description: 'From rate_basis [L/min/m2]',
          },
        },
      },
    },
    rate_basis: { ...basisSchema, description: 'Cited source of the application rates' },
    hydrant_count: { type: 'integer', minimum: 0, maximum: 100, title: 'Default 0 [-]', description: 'Hydrants or monitors at once, default 0 [-]' },
    hydrant_flow_m3_h: {
      type: 'number', minimum: 0, maximum: 10000,
      title: 'Each [m3/h], default 0. Cite hydrant_basis if >0',
      description: 'Flow per hydrant, default 0 [m3/h]',
    },
    hydrant_basis: { ...basisSchema, description: 'Cited source of the hydrant flow; required when it is positive' },
    ring_main: {
      type: 'object',
      additionalProperties: false,
      required: ['inner_diameter_m', 'roughness_m', 'density_kg_m3', 'kinematic_viscosity_m2_s'],
      title: 'Paths or segments',
      description: 'One bore: path_a_length_m and path_b_length_m, or segments with offtakes_m3_h',
      properties: {
        inner_diameter_m: { type: 'number', minimum: 0.005, maximum: 5, description: '[m]' },
        roughness_m: { type: 'number', minimum: 0, maximum: 0.01, description: '[m]' },
        density_kg_m3: { type: 'number', minimum: 100, maximum: 2500, description: '[kg/m3]' },
        kinematic_viscosity_m2_s: { type: 'number', minimum: 1e-8, maximum: 0.01, description: '[m2/s]' },
        path_a_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[m]' },
        path_b_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[m]' },
        minor_loss_k_a: pathLoss,
        minor_loss_k_b: pathLoss,
        elevation_change_m: { type: 'number', minimum: -10000, maximum: 10000, title: 'Rise, default 0 [m]', description: 'Rise to the remote node, default 0 [m]' },
        velocity_limit_m_s: { type: 'number', exclusiveMinimum: 0, maximum: 50, title: '[m/s]', description: 'Upper bound for both paths [m/s]' },
        segments: {
          type: 'array',
          minItems: 2,
          maxItems: 50,
          title: 'i to i+1',
          description: 'Segment i joins node i to i+1, the last back to supply node 0',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['length_m'],
            properties: {
              length_m: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[m]' },
              closed: { type: 'boolean', title: 'Default false [-]', description: 'Valve shut, default false [-]' },
              minor_loss_k: pathLoss,
              velocity_limit_m_s: { type: 'number', exclusiveMinimum: 0, maximum: 50, title: '[m/s]', description: 'Upper bound [m/s]' },
            },
          },
        },
        offtakes_m3_h: {
          type: 'object',
          additionalProperties: { type: 'number', description: 'Offtake flow [m3/h]' },
          title: 'Node sum = demand [m3/h]',
          description: 'Node (1 to n-1) to offtake flow; they total the demand [m3/h]',
        },
        node_elevations_m: {
          type: 'object',
          additionalProperties: { type: 'number', description: 'Node elevation [m]' },
          title: 'Default 0 [m]',
          description: 'Node (0 to n-1) to elevation, default 0 [m]',
        },
      },
    },
    remote_pressure_required_kpa: {
      type: 'number', exclusiveMinimum: 0, maximum: 10000,
      title: '[kPa]', description: 'Pressure needed at the remote node [kPa]',
    },
    pump_systems: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_SYSTEMS,
      title: 'Same common_mode keys', description: 'Each system on its own, with the same common_mode categories',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'flow_m3_h', 'head_m', 'common_mode', 'basis'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100, description: '[-]' },
          flow_m3_h: { type: 'number', exclusiveMinimum: 0, maximum: 100000, title: 'At head_m [m3/h]', description: 'Delivered at head_m [m3/h]' },
          head_m: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[m]' },
          common_mode: {
            type: 'object',
            minProperties: 1,
            maxProperties: 10,
            additionalProperties: { type: 'string', minLength: 1, maxLength: 100 },
            title: 'Category → source [-]', description: 'Category (power, driver, fire_area) to source [-]',
          },
          basis: basisSchema,
        },
      },
    },
    redundancy: {
      type: 'object',
      additionalProperties: false,
      required: ['required_independent_systems', 'capacity_fraction', 'standard', 'edition', 'clause'],
      title: 'Demand fraction per system', description: 'Cited count N and fraction f of the demand per system',
      properties: {
        required_independent_systems: { type: 'integer', minimum: 1, maximum: MAX_SYSTEMS, description: '[-]' },
        capacity_fraction: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: '[-]' },
        ...basisSchema.properties,
      },
    },
  },
};

const unitChecks = [
  {
    field: 'remote_pressure_required_kpa', unit: 'kPa', low: 50, high: 3000,
    basis: 'fire-water nozzles and hydrants need from about 1 bar to a few tens of bar at the node',
    hint: 'A pressure in bar must be multiplied by 100; one in MPa by 1000.',
  },
];

function lineHead(flow, length, k, ring) {
  const args = {
    flow_m3_h: flow,
    length_m: length,
    minor_loss_k: k,
    inner_diameter_m: ring.inner_diameter_m,
    roughness_m: ring.roughness_m,
    density_kg_m3: ring.density_kg_m3,
    kinematic_viscosity_m2_s: ring.kinematic_viscosity_m2_s,
  };
  return linePressureDrop.compute(args).result;
}

function velocityCheck(speed, limit) {
  if (speed === 0 || limit === undefined) {
    return { status: 'not established', gap: speed === 0 ? 'no flow' : 'velocity limit by service not supplied' };
  }
  return {
    status: speed > limit ? 'exceeds' : 'within',
    basis: 'caller upper bound',
    limit_m_s: limit,
    margin_m_s: limit - speed,
    utilisation: speed / limit,
  };
}

function isClose(a, b, rel) {
  return Math.abs(a - b) <= rel * Math.max(Math.abs(a), Math.abs(b));
}

/** Two-path ring split for equal head loss, in the engine's bisection order (floater_screen._ring_split). */
function ringSplit(ring, demand) {
  const ka = ring.minor_loss_k_a === undefined ? 0 : ring.minor_loss_k_a;
  const kb = ring.minor_loss_k_b === undefined ? 0 : ring.minor_loss_k_b;
  let lo = 0;
  let hi = demand;
  let qa;
  let a;
  let b;
  let converged = false;
  for (let i = 0; i < 200; i += 1) {
    qa = 0.5 * (lo + hi);
    a = lineHead(qa, ring.path_a_length_m, ka, ring);
    b = lineHead(demand - qa, ring.path_b_length_m, kb, ring);
    if (isClose(a.head_loss_m, b.head_loss_m, 1e-12)) { converged = true; break; }
    if (a.head_loss_m > b.head_loss_m) hi = qa; else lo = qa;
    if (0.5 * (lo + hi) === qa) throw new RefusedInput('ring_main path head balance unresolved');
  }
  if (!converged) throw new RefusedInput('ring_main path head balance did not converge');
  const limit = ring.velocity_limit_m_s;
  const checkA = velocityCheck(a.velocity_m_s, limit);
  const checkB = velocityCheck(b.velocity_m_s, limit);
  return {
    status: 'computed',
    basis: 'one supply node and one remote offtake; both paths open',
    path_a_flow_m3_h: qa,
    path_b_flow_m3_h: demand - qa,
    path_a_velocity_m_s: a.velocity_m_s,
    path_b_velocity_m_s: b.velocity_m_s,
    path_a_velocity_check: checkA,
    path_b_velocity_check: checkB,
    minor_loss_k_a: ka,
    minor_loss_k_b: kb,
    head_loss_m: 0.5 * (a.head_loss_m + b.head_loss_m),
    elevation_change_m: ring.elevation_change_m === undefined ? 0 : ring.elevation_change_m,
    // From the final balanced paths only, not from the bisection trials (as floater_screen._ring_split, #9386).
    warnings: [['a', checkA], ['b', checkB]]
      .filter(([, c]) => c.status === 'exceeds')
      .map(([label]) => `path ${label}: velocity exceeds the selected upper bound`)
      .concat([['a', a], ['b', b]]
        .filter(([, row]) => row.regime === 'transitional')
        .map(([label]) => `path ${label}: transitional flow, turbulent correlation used`)),
  };
}

function nodeIndex(name, key, n) {
  // JSON object keys are text: a node number is digits, as the engine's int(key) after str.strip().isdigit().
  if (!/^\s*[0-9]+\s*$/.test(key)) throw new RefusedInput(`${name} key ${JSON.stringify(key)} is not a node number`);
  const node = Number(key.trim());
  if (!(node < n)) throw new RefusedInput(`${name} names node ${node}; the ring has nodes 0 to ${n - 1}`);
  return node;
}

function mapValue(name, value, allowNegative) {
  const ok = typeof value === 'number' && Number.isFinite(value) && (allowNegative || value >= 0)
    && Math.abs(value) <= (allowNegative ? 10000 : 100000);
  if (!ok) {
    throw new RefusedInput(`${name} must be a ${allowNegative ? 'number from -10000 to 10000 [m]' : 'number from 0 to 100000 [m3/h]'}`);
  }
  return value;
}

/** Single-loop ring main with several offtakes, in the engine's order (floater_screen.ring_main_network). */
function ringNetwork(ring) {
  const { segments } = ring;
  const n = segments.length;
  const offtakes = ring.offtakes_m3_h;
  if (offtakes === undefined || offtakes === null || typeof offtakes !== 'object' || Array.isArray(offtakes)
      || !Object.keys(offtakes).length) {
    throw new RefusedInput('offtakes_m3_h must be a non-empty mapping of node to flow');
  }
  const take = new Array(n).fill(0);
  for (const [key, value] of Object.entries(offtakes)) {
    const node = nodeIndex('offtakes_m3_h', key, n);
    if (node === 0) throw new RefusedInput('offtakes_m3_h names the supply node 0; offtakes are at nodes 1+');
    take[node] += mapValue(`offtakes_m3_h[${node}]`, value, false);
  }
  const total = take.reduce((a, b) => a + b, 0);
  if (!(total > 0)) throw new RefusedInput('offtakes_m3_h must carry a positive total flow');
  const z = new Array(n).fill(0);
  const elevations = ring.node_elevations_m === undefined ? {} : ring.node_elevations_m;
  if (elevations === null || typeof elevations !== 'object' || Array.isArray(elevations)) {
    throw new RefusedInput('node_elevations_m must be a mapping of node to elevation');
  }
  const seen = new Set();
  for (const [key, value] of Object.entries(elevations)) {
    const node = nodeIndex('node_elevations_m', key, n);
    const elevation = mapValue(`node_elevations_m[${node}]`, value, true);
    if (seen.has(node) && z[node] !== elevation) throw new RefusedInput(`conflicting node_elevations_m for node ${node}`);
    seen.add(node);
    z[node] = elevation;
  }
  const s = [];
  for (let i = 0; i < n; i += 1) s.push(take.slice(1, i + 1).reduce((a, b) => a + b, 0));
  const k = segments.map(seg => (seg.minor_loss_k === undefined ? 0 : seg.minor_loss_k));
  const head = (i, q) => (q === 0 ? null : lineHead(Math.abs(q), segments[i].length_m, k[i], ring));
  const signed = (i, q) => {
    const h = head(i, q);
    return h === null ? 0 : Math.sign(q) * h.head_loss_m;
  };
  const closed = segments.map((seg, i) => (seg.closed ? i : -1)).filter(i => i >= 0);
  let first;
  let last;
  let q0;
  let basis;
  const isolated = new Set();
  if (closed.length) {
    first = closed[0];
    last = closed[closed.length - 1];
    for (let node = first + 1; node <= last; node += 1) isolated.add(node);
    const cut = [...isolated].filter(node => take[node] > 0);
    if (cut.length) {
      throw new RefusedInput(`offtake at node ${cut[0]} is isolated by closed sectioning valves in segments ${first} and ${last}`);
    }
    q0 = s[first];
    basis = `closed valves in segments [${closed.join(', ')}]: two branches fed from node 0`;
  } else {
    let lo = 0;
    let hi = total;
    for (let it = 0; it < 200; it += 1) {
      const mid = 0.5 * (lo + hi);
      const residual = fsum(segments.map((_, i) => signed(i, mid - s[i])));
      if (residual === 0) { lo = mid; hi = mid; break; } // keep an exact root, as the engine
      if (residual > 0) hi = mid; else lo = mid;
      if (hi - lo <= 1e-14 * total) break;
    }
    q0 = 0.5 * (lo + hi);
    basis = 'single loop, all segments open: signed head losses sum to zero';
  }
  const flows = segments.map((_, i) => (closed.length && first <= i && i <= last ? 0 : q0 - s[i]));
  const signedH = [];
  const rows = flows.map((q, i) => {
    const h = head(i, q);
    signedH.push(h === null ? 0 : Math.sign(q) * h.head_loss_m);
    return {
      segment: i,
      from_node: i,
      to_node: (i + 1) % n,
      status: segments[i].closed ? 'closed' : (h === null ? 'no flow' : 'open'),
      flow_m3_h: q,
      velocity_m_s: h === null ? 0 : h.velocity_m_s,
      regime: h === null ? 'none' : h.regime,
      head_loss_m: h === null ? 0 : h.head_loss_m,
    };
  });
  const residual = closed.length ? 0 : fsum(signedH);
  const balanceTol = RING_BALANCE_REL_TOL * signedH.reduce((a, b) => a + Math.abs(b), 0);
  if (Math.abs(residual) > balanceTol) throw new RefusedInput(`ring_main_network head balance unresolved, residual ${residual} m`);
  rows.forEach((row, i) => {
    // A segment whose head loss is within the balance tolerance carries a flow the bisection cannot tell from zero.
    const stagnant = !closed.length && Math.abs(row.head_loss_m) <= balanceTol;
    row.minor_loss_k = k[i];
    row.minor_loss_basis = segments[i].minor_loss_k === undefined ? 'assumed zero fitting loss' : 'caller K';
    row.velocity_check = velocityCheck(stagnant ? 0 : row.velocity_m_s, segments[i].velocity_limit_m_s);
  });
  const drops = [0, ...new Array(n - 1).fill(null)];
  const cwEnd = closed.length ? first : n - 1;
  for (let node = 1; node <= cwEnd; node += 1) drops[node] = drops[node - 1] + signedH[node - 1];
  if (closed.length) {
    let back = 0;
    for (let node = n - 1; node > last; node -= 1) {
      back -= signedH[node];
      drops[node] = back;
    }
  }
  const nodes = drops.map((drop, node) => ({
    node,
    status: isolated.has(node) ? 'isolated' : (node === 0 ? 'supply' : 'supplied'),
    offtake_m3_h: take[node],
    elevation_m: z[node],
    head_below_supply_m: drop === null ? null : drop + z[node] - z[0],
  }));
  let governing = null;
  for (let node = 1; node < n; node += 1) {
    if (take[node] > 0 && (governing === null || nodes[node].head_below_supply_m > nodes[governing].head_below_supply_m)) {
      governing = node;
    }
  }
  return {
    status: 'computed',
    basis,
    total_offtake_m3_h: total,
    segments: rows,
    nodes,
    loop_head_residual_m: residual,
    governing_node: governing,
    head_loss_m: nodes[governing].head_below_supply_m - (z[governing] - z[0]),
    elevation_change_m: z[governing] - z[0],
    warnings: rows.filter(r => r.regime === 'transitional')
      .map(r => `segment ${r.segment}: transitional flow, turbulent correlation used`)
      .concat(rows.filter(r => r.velocity_check.status === 'exceeds')
        .map(r => `segment ${r.segment}: velocity exceeds the selected upper bound`)),
  };
}

const PATH_KEYS = ['path_a_length_m', 'path_b_length_m', 'minor_loss_k_a', 'minor_loss_k_b', 'elevation_change_m', 'velocity_limit_m_s'];
const NETWORK_KEYS = ['segments', 'offtakes_m3_h', 'node_elevations_m'];

function ringMain(ring, demand) {
  const has = key => ring[key] !== undefined;
  if (has('segments')) {
    if (PATH_KEYS.some(has)) {
      throw new RefusedInput(`ring_main: give either segments (with offtakes_m3_h) or the two path lengths, not ${PATH_KEYS.filter(has).join(', ')} with segments`);
    }
    const out = ringNetwork(ring);
    if (!isClose(out.total_offtake_m3_h, demand, 1e-9)) {
      throw new RefusedInput(`ring_main offtakes total ${out.total_offtake_m3_h} m3/h but the demand is ${demand} m3/h; they must agree`);
    }
    return out;
  }
  if (NETWORK_KEYS.some(has)) throw new RefusedInput('ring_main: offtakes_m3_h and node_elevations_m need segments');
  if (!has('path_a_length_m') || !has('path_b_length_m')) {
    throw new RefusedInput('ring_main: give either segments (with offtakes_m3_h) or both path_a_length_m and path_b_length_m');
  }
  return ringSplit(ring, demand);
}

// Python str.split() and str.strip() whitespace, so source names match as in the engine.
const PY_SPACE = '[\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const PY_STRIP = new RegExp(`^${PY_SPACE}+|${PY_SPACE}+$`, 'g');
const PY_SPACES = new RegExp(`${PY_SPACE}+`, 'g');
const pyStrip = text => text.replace(PY_STRIP, '');
// pump_redundancy._mode_key takes a validated, nonblank source identifier.
// Python 3.12 removes whitespace and applies default full folding per code point.
const modeKey = text => Array.from(text.replace(PY_SPACES, ''), c => CASE_FOLD[c] ?? c).join('');

function* combinations(items, size, start = 0, chosen = []) {
  if (chosen.length === size) { yield chosen; return; }
  for (let i = start; i <= items.length - (size - chosen.length); i += 1) {
    yield* combinations(items, size, i + 1, [...chosen, items[i]]);
  }
}

// screen_pump_redundancy takes schema-validated systems and criteria, the calculated
// demand (m3/h), a positive calculated head (m) and the citation formatter.
function pumpRedundancy(args, demand, head, citeLabel) {
  if (head === null) {
    throw new RefusedInput('pump check needs ring_main and remote_pressure_required_kpa to set the pump head');
  }
  const criteria = args.redundancy;
  if (criteria === undefined) throw new RefusedInput('redundancy must be given with pump_systems');
  if (!['standard', 'edition', 'clause'].every(k => pyStrip(criteria[k]))) {
    throw new RefusedInput('redundancy needs non-empty standard, edition and clause');
  }
  if (!(head > 0)) throw new RefusedInput('head must be finite and > 0');
  const toLpm = q => q * 1000.0 / 60.0; // m3/h to L/min, as the engine's Pint conversion
  const systems = (args.pump_systems || []).map((p, i) => {
    if (!pyStrip(p.name)) throw new RefusedInput('name must be a non-empty string');
    const modes = Object.create(null);
    for (const [k, v] of Object.entries(p.common_mode)) {
      const category = pyStrip(k);
      if (!category) throw new RefusedInput(`${p.name}: common_mode category must be a non-empty string`);
      if (Object.hasOwn(modes, category)) throw new RefusedInput(`${p.name}: duplicate common_mode category '${category}'`);
      modes[category] = modeKey(v);
      if (!modes[category]) throw new RefusedInput(`${p.name}: common_mode['${k}'] must be a non-empty string`);
    }
    if (!['standard', 'edition', 'clause'].every(k => pyStrip(p.basis[k]))) {
      throw new RefusedInput(`pump_systems[${i}].basis needs non-empty standard, edition and clause`);
    }
    return { name: p.name, flow_lpm: toLpm(p.flow_m3_h), head_m: p.head_m, modes };
  });
  if (!systems.length) throw new RefusedInput('at least one pump system is required');
  if (new Set(systems.map(s => s.name)).size !== systems.length) {
    throw new RefusedInput('pump system names must be unique');
  }
  const categories = Object.keys(systems[0].modes).sort();
  for (const s of systems.slice(1)) {
    const own = Object.keys(s.modes).sort();
    if (own.length !== categories.length || own.some((k, i) => k !== categories[i])) {
      throw new RefusedInput(`${s.name} declares common-mode categories [${own.join(', ')}]; expected `
        + `[${categories.join(', ')}] as for ${systems[0].name}`);
    }
  }
  const required = criteria.capacity_fraction * toLpm(demand);
  const qualifying = systems.filter(s => atMost(required, s.flow_lpm) && atMost(head, s.head_m));
  const pairs = [];
  for (const [a, b] of combinations(qualifying, 2)) {
    const common = categories.filter(k => a.modes[k] === b.modes[k]);
    if (common.length) pairs.push([a.name, b.name, common]);
  }
  let best = [];
  for (let size = qualifying.length; size > 0 && !best.length; size -= 1) {
    for (const group of combinations(qualifying, size)) {
      if ([...combinations(group, 2)].every(([a, b]) => categories.every(k => a.modes[k] !== b.modes[k]))) {
        best = group;
        break;
      }
    }
  }
  const n = criteria.required_independent_systems;
  return {
    required_flow_m3_h: required * 60.0 / 1000.0,
    required_head_m: head,
    independent_set: best.map(s => s.name),
    meets_requirement: atMost(n, best.length),
    shortfall: Math.max(0, n - best.length),
    common_mode_pairs: pairs,
    criteria: citeLabel(criteria),
  };
}

function finiteLeaves(value) {
  if (typeof value === 'number') return Number.isFinite(value);
  if (value && typeof value === 'object') return Object.values(value).every(finiteLeaves);
  return true;
}

// Direct callers supply the same JSON object as MCP after text conversion.
// Validate before arithmetic even when the server's dispatch checks are bypassed.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const zones = args.deluge_zones.map((zone, i) => ({
    name: zone.name === undefined ? `zone ${i + 1}` : zone.name,
    area_m2: zone.area_m2,
    application_rate_lpm_m2: zone.application_rate_lpm_m2,
    flow_m3_h: zone.area_m2 * zone.application_rate_lpm_m2 * 60.0 / 1000.0,
  }));
  const deluge = zones.reduce((sum, z) => sum + z.flow_m3_h, 0);
  const count = args.hydrant_count === undefined ? 0 : args.hydrant_count;
  const perHydrant = args.hydrant_flow_m3_h === undefined ? 0 : args.hydrant_flow_m3_h;
  if (count > 0 && !(perHydrant > 0)) {
    throw new RefusedInput('hydrant_flow_m3_h must be positive when hydrant_count is positive');
  }
  if (perHydrant > 0 && args.hydrant_basis === undefined) {
    throw new RefusedInput('hydrant_basis needs non-empty standard, edition and clause');
  }
  for (const [name, basis] of [['rate_basis', args.rate_basis], ['hydrant_basis', args.hydrant_basis]]) {
    if (basis !== undefined && !['standard', 'edition', 'clause'].every(k => basis[k].trim())) {
      throw new RefusedInput(`${name} needs non-empty standard, edition and clause`);
    }
  }
  const hydrant = count * perHydrant;
  const demand = deluge + hydrant;
  const label = b => `${b.standard} ${b.edition}, ${b.clause}${b.note ? ` (${b.note})` : ''}`;
  // foam_system.sizing.Citation.label, compared with the engine's criteria text.
  const pyLabel = b => `${b.standard} (${b.edition}) ${b.clause}${b.note ? ` \u2014 ${b.note}` : ''}`;
  const references = [label(args.rate_basis)];
  if (perHydrant > 0) references.push(label(args.hydrant_basis));
  let ring = { status: 'not established', gap: 'ring_main not supplied' };
  let pressure = null;
  let head = null;
  const warnings = [];
  if (args.ring_main !== undefined) {
    ring = ringMain(args.ring_main, demand);
    warnings.push(...ring.warnings);
    if (args.remote_pressure_required_kpa !== undefined) {
      const rho = args.ring_main.density_kg_m3;
      pressure = args.remote_pressure_required_kpa
        + rho * GRAVITY_M_S2 * (ring.head_loss_m + ring.elevation_change_m) / 1000.0;
      head = pressure * 1000.0 / (rho * GRAVITY_M_S2);
    }
  }
  if (ring.status !== 'computed') warnings.push('ring main and pump head not established: ring_main not supplied');
  else if (pressure === null) warnings.push('pump head not established: remote_pressure_required_kpa not supplied');
  const checks = ring.status !== 'computed' ? []
    : (ring.segments ? ring.segments.map(r => r.velocity_check) : [ring.path_a_velocity_check]);
  if (checks.some(c => c.gap === 'velocity limit by service not supplied')) {
    warnings.push('velocity check not established: velocity limit by service not supplied; no public table held');
  }
  delete ring.warnings;
  const pumps = args.pump_systems !== undefined || args.redundancy !== undefined
    ? pumpRedundancy(args, demand, head, pyLabel) : undefined;
  if (pumps) {
    references.push(...args.pump_systems.map(p => `${p.name}: ${label(p.basis)}`));
  }
  const result = {
    zones,
    deluge_flow_m3_h: deluge,
    hydrant_flow_m3_h: hydrant,
    demand_m3_h: demand,
    ring_main: ring,
    pump_discharge_pressure_kpa: pressure,
    pump_head_m: head,
    ...(pumps ? { pump_redundancy: pumps } : {}),
  };
  if (!finiteLeaves(result)) throw new RefusedInput('The fire-water demand falls outside the numeric range of this screen');
  return {
    result,
    method: 'Each zone flow is area x application rate x 60 / 1000 (m3/h); the demand adds hydrant_count x '
      + 'hydrant_flow_m3_h. With a ring main, the demand splits between two open paths of the same bore so that '
      + 'their Darcy-Weisbach head losses (Colebrook-White f, line_pressure_drop) are equal, found by bisection. '
      + 'A ring main of segments (node 0 the supply) carries Q0 - S_i in segment i, S_i the offtake at nodes 1 to i; '
      + 'with all segments open Q0 is found by bisection so that the signed head losses around the loop sum to zero, '
      + 'and closed sectioning valves split the ring into two branches fed from node 0. The governing node is the '
      + 'offtake with the largest friction loss plus rise below the supply. '
      + 'The pump discharge pressure is the remote pressure plus rho g (head loss + rise), with g = 9.80665 m/s2. '
      + 'With pump_systems, a system counts when it gives f x demand at that pump head; the largest set of counted '
      + 'systems that differ in every declared common-mode category must hold at least N (exhaustive search). '
      + 'Source identifiers ignore whitespace and use full Unicode case folding.',
    references: [...references, ...REFERENCES],
    assumptions: [
      'The application rates and the hydrant flow are the caller\'s, from the cited basis; no rate table is held.',
      'All listed zones and hydrants run at once: the design fire area is the caller\'s.',
      'Steady, incompressible flow; one bore throughout; one supply node (node 0 with segments).',
    ],
    validity_range: [
      'Ring mains with cross-connections or further supplies, fitting tables and service velocity limits are not '
        + 'ported; digitalmodel fire_water_demand and ring_main_mesh hold them.',
      'Pump check: up to 16 systems; independence only from the declared common-mode categories. Physical '
        + 'separation, start logic, fuel endurance and pumps in parallel inside one system are not calculated.',
      'With segments: 2 to 50 segments in a single loop; an offtake between two closed valves is refused.',
      'Up to 20 zones; tool limits on the pipe are those of line_pressure_drop.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  deluge_zones: [
    { name: 'process deck', area_m2: 400, application_rate_lpm_m2: 10 },
    { name: 'wellhead', area_m2: 150, application_rate_lpm_m2: 20 },
  ],
  rate_basis: { standard: 'user basis', edition: 'project', clause: 'rate table' },
  ring_main: {
    inner_diameter_m: 0.3, roughness_m: 0.000045, density_kg_m3: 1025, kinematic_viscosity_m2_s: 0.00000119,
    path_a_length_m: 120, path_b_length_m: 360, elevation_change_m: 15,
  },
  remote_pressure_required_kpa: 700,
};

module.exports = {
  name: 'fire_water_demand',
  title: 'Fire-water demand and ring main',
  listDescription: 'Two-path ring main or loop, pump head and redundancy. Rates are inputs.',
  description: 'Deluge and hydrant demand, two-path ring main or loop, pump head and redundancy. Rates are inputs.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.process_piping.floater_screen.fire_water_demand'],
  source: 'mcp-server/tools/fire-water-demand.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand arithmetic: 400 m2 x 10 L/min/m2 + 150 m2 x 20 L/min/m2 = 7,000 L/min = 420 m3/h; equal '
        + 'paths carry 210 m3/h each; the two path head losses agree with the line_pressure_drop tool, and the pump '
        + 'pressure is 700 kPa + rho g (h + 15 m). No published worked example is pinned.',
    },
    known_limits: [
      'Application rates and hydrant flows are the user\'s; no clause-located rate table is held.',
      'Two-path or single-loop ring main only: cross-connections and further supplies are not ported.',
      'The pump check takes N, f and each pump flow at its head from the user; no criteria table is held.',
    ],
  },
  catalog: {
    label: { text: 'fire-water demand', intro: 'find the fire-water demand and pump head' },
    page: {
      summary: 'Fire-water demand of one design fire area from deluge zone areas and cited application rates plus '
        + 'hydrants, the flows of a two-path or single-loop ring main with several offtakes and sectioning valves, '
        + 'and the pump discharge pressure and pump redundancy check.',
      basis: 'area times rate and Darcy-Weisbach with Colebrook-White, as implemented by digitalmodel',
      example: 'A process deck of 400 square metres at 10 litres per minute per square metre and a wellhead area of '
        + '150 square metres at 20 discharge at once into a 0.3 m ring main with paths of 120 m and 360 m, 15 m up '
        + 'to the remote node, which needs 700 kPa. What are the demand and the pump pressure?',
    },
  },
};
