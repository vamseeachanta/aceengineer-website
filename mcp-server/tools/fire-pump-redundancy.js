'use strict';

// Port of digitalmodel.foam_system.pump_redundancy.screen_pump_redundancy (#7720).
const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { atMost } = require('../limits');
const CASE_FOLD = require('../data/case-fold-15');

const GRAVITY_M_S2 = 9.80665; // Same pressure-to-head conversion as fire_water_demand.

const basisSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['standard', 'edition', 'clause'],
  properties: {
    standard: { type: 'string', minLength: 1, maxLength: 200, title: '[-]', description: 'Standard or design basis [-]' },
    edition: { type: 'string', minLength: 1, maxLength: 100, title: '[-]', description: 'Edition or revision [-]' },
    clause: { type: 'string', minLength: 1, maxLength: 200, title: '[-]', description: 'Clause or table [-]' },
    note: { type: 'string', maxLength: 500, description: '[-]' },
  },
};

const MAX_SYSTEMS = 16; // foam_system.pump_redundancy.MAX_SYSTEMS: exhaustive independent-set search

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'demand_m3_h', 'pump_discharge_pressure_kpa', 'density_kg_m3', 'pump_systems',
    'required_independent_systems', 'capacity_fraction', 'redundancy_basis',
  ],
  properties: {
    demand_m3_h: { type: 'number', exclusiveMinimum: 0, title: '[m3/h]', description: 'Total fire-water demand [m3/h]' },
    pump_discharge_pressure_kpa: {
      type: 'number', exclusiveMinimum: 0, title: '[kPa]', description: 'Pressure required at the pump discharge [kPa]',
    },
    density_kg_m3: {
      type: 'number', minimum: 100, maximum: 2500, title: '[kg/m3]', description: 'Ring-main water density [kg/m3]',
    },
    pump_systems: {
      type: 'array',
      minItems: 1,
      maxItems: MAX_SYSTEMS,
      title: 'Same mode keys', description: 'Each system on its own, with the same common_mode categories',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'flow_m3_h', 'head_m', 'common_mode', 'basis'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100, description: '[-]' },
          flow_m3_h: { type: 'number', exclusiveMinimum: 0, maximum: 100000, title: 'At head [m3/h]', description: 'Delivered at head_m [m3/h]' },
          head_m: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[m]' },
          common_mode: {
            type: 'object',
            minProperties: 1,
            maxProperties: 10,
            additionalProperties: { type: 'string', minLength: 1, maxLength: 100 },
            title: 'Sources [-]', description: 'Category (power, driver, fire_area) to source [-]',
          },
          basis: basisSchema,
        },
      },
    },
    required_independent_systems: {
      type: 'integer', minimum: 1, maximum: MAX_SYSTEMS, title: '[-]', description: 'Minimum independent systems [-]',
    },
    capacity_fraction: {
      type: 'number', exclusiveMinimum: 0, maximum: 10, title: 'Per system [-]', description: 'Demand fraction per system [-]',
    },
    redundancy_basis: basisSchema,
  },
};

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

const citationLabel = b => `${b.standard} (${b.edition}) ${b.clause}${b.note ? ` — ${b.note}` : ''}`;
const complete = b => ['standard', 'edition', 'clause'].every(k => pyStrip(b[k]));

function compute(args) {
  // Check direct calls as well as dispatch before any capacity comparison.
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid);
  const { demand_m3_h, pump_discharge_pressure_kpa, density_kg_m3, redundancy_basis } = args;
  if (!complete(redundancy_basis)) throw new RefusedInput('redundancy_basis needs non-empty standard, edition and clause');
  const head = pump_discharge_pressure_kpa * 1000 / (density_kg_m3 * GRAVITY_M_S2);
  const toLpm = q => q * 1000.0 / 60.0; // m3/h to L/min, as the engine's Pint conversion
  const systems = args.pump_systems.map((p, i) => {
    if (!pyStrip(p.name)) throw new RefusedInput('name must be a non-empty string');
    const modes = Object.create(null);
    for (const [k, v] of Object.entries(p.common_mode)) {
      const category = pyStrip(k);
      if (!category) throw new RefusedInput(`${p.name}: common_mode category must be a non-empty string`);
      if (Object.hasOwn(modes, category)) throw new RefusedInput(`${p.name}: duplicate common_mode category '${category}'`);
      modes[category] = modeKey(v);
      if (!modes[category]) throw new RefusedInput(`${p.name}: common_mode['${k}'] must be a non-empty string`);
    }
    if (!complete(p.basis)) {
      throw new RefusedInput(`pump_systems[${i}].basis needs non-empty standard, edition and clause`);
    }
    return { name: p.name, flow_lpm: toLpm(p.flow_m3_h), head_m: p.head_m, modes };
  });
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
  const required = args.capacity_fraction * toLpm(demand_m3_h);
  if (!(head > 0 && required > 0 && Number.isFinite(head) && Number.isFinite(required * 60))) {
    throw new RefusedInput('The required flow or pump head falls outside the numeric range of this screen');
  }
  const qualifying = systems.filter(s => atMost(required, s.flow_lpm) && atMost(head, s.head_m));
  const pairs = [];
  const conflicts = new Map(qualifying.map(s => [s, new Set()]));
  for (const [a, b] of combinations(qualifying, 2)) {
    const common = categories.filter(k => a.modes[k] === b.modes[k]);
    if (common.length) {
      pairs.push([a.name, b.name, common]);
      conflicts.get(a).add(b);
      conflicts.get(b).add(a);
    }
  }
  // Preserve the engine's input-order tie break between equally large groups.
  let best = [];
  for (let size = qualifying.length; size > 0 && !best.length; size -= 1) {
    for (const group of combinations(qualifying, size)) {
      if (group.every(a => group.every(b => !conflicts.get(a).has(b)))) {
        best = group;
        break;
      }
    }
  }

  const n = args.required_independent_systems;
  const pump_redundancy = {
    required_flow_m3_h: required * 60 / 1000,
    required_head_m: head,
    independent_set: best.map(s => s.name),
    meets_requirement: atMost(n, best.length),
    shortfall: Math.max(0, n - best.length),
    common_mode_pairs: pairs,
    criteria: citationLabel(redundancy_basis),
  };
  return {
    result: { pump_redundancy },
    method: 'Each system must deliver the specified fraction of demand and reach the discharge head '
      + '1000 × pressure in kPa / (density × 9.80665). Search all qualifying groups from largest to smallest. '
      + 'Count the first group in which every pair differs in every declared common-mode category. '
      + 'Ignore whitespace and apply full Unicode case folding to source identifiers.',
    references: [
      'digitalmodel.foam_system.pump_redundancy.screen_pump_redundancy',
      `Assumed project criteria: ${pump_redundancy.criteria}`,
      ...args.pump_systems.map(p => `Assumed pump record for ${p.name}: ${citationLabel(p.basis)}`),
    ],
    assumptions: [
      'Use the flow, pump discharge pressure and ring density from the same fire_water_demand run.',
      'Pump capacities and project criteria are caller-supplied. All supplied clauses are assumed until verified.',
    ],
    validity_range: [
      'Up to 16 systems. Independence covers only the declared common-mode categories.',
      'Check physical separation, start logic, fuel endurance and parallel operation within a system separately.',
    ],
    warnings: [],
  };
}

const curve = { standard: 'vendor pump curve', edition: 'rev A', clause: 'test record' };

module.exports = {
  name: 'fire_pump_redundancy',
  title: 'Fire pump redundancy',
  listDescription: 'Take flow, pressure and density from fire_water_demand.',
  description: 'Check whether enough independent fire pumps can each deliver the specified fraction of demand at '
    + 'the required head. Take demand flow, pump discharge pressure and ring density from fire_water_demand.',
  inputSchema,
  crossCheck: () => null,
  compute,
  portedFrom: ['digitalmodel.foam_system.pump_redundancy.screen_pump_redundancy'],
  source: 'mcp-server/tools/fire-pump-redundancy.js',
  links: {},
  example: {
    demand_m3_h: 420, pump_discharge_pressure_kpa: 854.5043718740756, density_kg_m3: 1025,
    pump_systems: [
      { name: 'P1', flow_m3_h: 450, head_m: 120, common_mode: { power: 'gen 1', driver: 'diesel A' }, basis: curve },
      { name: 'P2', flow_m3_h: 450, head_m: 120, common_mode: { power: 'gen 2', driver: 'diesel B' }, basis: curve },
    ],
    required_independent_systems: 2, capacity_fraction: 1,
    redundancy_basis: { standard: 'project basis', edition: 'rev 1', clause: 'fire pumps' },
  },
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'At 854.504372 kPa and 1025 kg/m3, the required head is 85.009948 m. Two independent systems '
        + 'each rated 450 m3/h at 120 m meet a demand of 420 m3/h each. A shared fire area reduces the count to one.',
    },
    known_limits: [
      'The caller supplies the required count, capacity fraction and cited flows at head. No criteria table is held.',
      'Only declared dependencies are checked. Physical separation and start reliability require separate checks.',
    ],
  },
  catalog: {
    label: { text: 'fire pump redundancy', intro: 'check fire pump redundancy' },
    page: {
      summary: 'Check how many independent fire pump systems can each supply a stated fraction of the demand at '
        + 'the discharge pressure from fire_water_demand. List shared sources and any shortfall.',
      basis: 'Caller-supplied pump records and project criteria, with pairwise independence as in digitalmodel',
      example: 'Check two independent systems rated at 450 m³/h at 120 m each against a requirement for two at '
        + 'full demand. Use 420 m³/h at 854.504372 kPa with water density 1025 kg/m³.',
    },
  },
};
