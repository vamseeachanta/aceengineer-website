'use strict';

// GM lost to slack tanks of a ship or barge, and what pressing up, emptying or one more lengthwise bulkhead gives
// back (screening). Port of digitalmodel.naval_architecture.free_surface_screen.slack_tank_free_surface_screen
// (digitalmodel #9269; engine in #9274 and #9282), with the same order of arithmetic and the same warnings:
//   moment of one slack tank   i = rho L B^3 / 12                          [t m], rho in t/m3 (USNA EN400 §4.8.3.1)
//   n equal compartments       i_n = n (rho L (B/n)^3 / 12) = i / n^2
//   GM loss                    FSC = i_n / displacement                   [m]   (EN400 §4.8.3)
//   one more bulkhead          bisects ONE compartment: (n - 1) i(B/n) + 2 i(B/2n), loss x (n - 3/4) / n^3
//   effective GM               GM_eff = GM_solid - sum FSC
// The engine works in kg and kg m; the tool keeps the same factor of 1000 so that the products match.
// Empty and pressed-full tanks have no free surface (loss 0). The status of the answer is gm_effective_positive,
// the engine's own field; it is not a stability verdict.
const { listSchema } = require('./common');

const MAX_TANKS = 20;
const FILL_STATES = ['slack', 'empty', 'pressed_full'];
const T_TO_KG = 1000.0;

const LIMITS = [
  'Small heel angles only; wall-sided rectangular tanks; static liquid (no sloshing).',
  'The whole free surface must be exposed. If the liquid touches the tank top or uncovers the bottom when heeled, '
    + 'the simple formula is not right: use the heel-dependent moment with the actual filling.',
  '2008 IS Code (IMO Res. MSC.267(85)) Part B, 3.3 free surface effects: paragraph assumed, not opened or checked.',
  'The loss of GM is not a stability verdict; check the GZ curve against the applicable criteria.',
];

// Shared field objects: tools/list shows each once (listSchema).
const dim = { type: 'number', exclusiveMinimum: 0, maximum: 500, description: '[m]' };
const rho = { type: 'number', exclusiveMinimum: 0, maximum: 3, description: '[t/m3]' };
const height = { type: 'number', minimum: 0, maximum: 200, description: '[m]' };

const tankSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'breadth_m', 'liquid_density_t_m3', 'fill_state'],
  properties: {
    name: { type: 'string', maxLength: 40 },
    length_m: dim,
    breadth_m: dim,
    liquid_density_t_m3: rho,
    fill_state: { type: 'string', enum: FILL_STATES },
    compartments: { type: 'integer', minimum: 1, maximum: 20, default: 1, description: '[-]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['tanks'],
  properties: {
    tanks: { type: 'array', minItems: 1, maxItems: MAX_TANKS, items: tankSchema },
    displacement_t: { type: 'number', exclusiveMinimum: 0, maximum: 10000000, description: '[t]' },
    displaced_volume_m3: { type: 'number', exclusiveMinimum: 0, maximum: 10000000, description: '[m3]' },
    water_density_t_m3: rho,
    solid_gm_m: { type: 'number', minimum: -50, maximum: 200, description: '[m]' },
    km_m: height,
    kg_m: height,
  },
};

// The engine's alternatives: displacement_t, or displaced_volume_m3 with water_density_t_m3; solid_gm_m, or km_m
// with kg_m. No default for a value the caller does not give.
function crossCheck(a) {
  const hasDisp = a.displacement_t !== undefined;
  const hasVol = a.displaced_volume_m3 !== undefined;
  if (hasDisp === hasVol) return 'displacement_t: give exactly one of displacement_t or displaced_volume_m3 (with water_density_t_m3)';
  if (hasDisp && a.water_density_t_m3 !== undefined) return 'water_density_t_m3: used only with displaced_volume_m3';
  if (hasVol && a.water_density_t_m3 === undefined) return 'water_density_t_m3: displaced_volume_m3 needs water_density_t_m3 (no default)';
  const hasGm = a.solid_gm_m !== undefined;
  if (hasGm && (a.km_m !== undefined || a.kg_m !== undefined)) return 'solid_gm_m: give solid_gm_m or km_m with kg_m, not both';
  if (!hasGm && (a.km_m === undefined || a.kg_m === undefined)) return 'solid_gm_m: give solid_gm_m, or both km_m and kg_m (no default)';
  return null;
}

/** rho L B^3 / 12 in kg m (tank_gauging.free_surface.rectangular_free_surface_moment_kg_m); zero unless slack. */
function moment(length, breadth, densityKg, fillState) {
  if (fillState !== 'slack') return 0.0;
  return densityKg * length * breadth ** 3 / 12;
}

function compute(a) {
  const deltaT = a.displacement_t !== undefined ? a.displacement_t : a.displaced_volume_m3 * a.water_density_t_m3;
  const gmSolid = a.solid_gm_m !== undefined ? a.solid_gm_m : a.km_m - a.kg_m;
  const deltaKg = deltaT * T_TO_KG;

  const tanks = a.tanks.map((raw, index) => {
    const name = raw.name ? String(raw.name) : `tank ${index + 1}`;
    const n = raw.compartments === undefined ? 1 : raw.compartments;
    const L = raw.length_m;
    const B = raw.breadth_m;
    const rhoKg = raw.liquid_density_t_m3 * T_TO_KG;
    const state = raw.fill_state;
    const loss = (n * moment(L, B / n, rhoKg, state)) / deltaKg;
    let splitMoment = (n - 1) * moment(L, B / n, rhoKg, state);
    splitMoment += 2 * moment(L, B / (2 * n), rhoKg, state);
    const split = splitMoment / deltaKg;
    return {
      name,
      length_m: L,
      breadth_m: B,
      liquid_density_t_m3: raw.liquid_density_t_m3,
      fill_state: state,
      compartments: n,
      gm_loss_m: loss,
      options: {
        pressed_full: { gm_loss_m: 0.0, gm_regained_m: loss },
        emptied: { gm_loss_m: 0.0, gm_regained_m: loss },
        one_more_lengthwise_bulkhead: {
          compartments: n + 1,
          arrangement: 'the new bulkhead bisects one existing compartment',
          gm_loss_m: split,
          gm_regained_m: loss - split,
        },
      },
    };
  });

  const total = tanks.reduce((s, t) => s + t.gm_loss_m, 0.0);
  const effective = gmSolid - total;
  // Largest loss first; equal losses keep the order given (Python's sorted is stable, as is Array.prototype.sort).
  const ranking = [...tanks].sort((x, y) => y.gm_loss_m - x.gm_loss_m).map(t => t.name);

  const warnings = [];
  if (effective <= 0.0) {
    warnings.push(`Effective GM is zero or negative (${effective.toFixed(3)} m): the ship is not stable upright with `
      + 'these slack tanks; it will loll or capsize.');
  }
  if (gmSolid <= 0.0) warnings.push('Solid GM is zero or negative before any free-surface loss.');

  return {
    result: {
      displacement_t: deltaT,
      solid_gm_m: gmSolid,
      total_gm_loss_m: total,
      effective_gm_m: effective,
      gm_effective_positive: effective > 0.0,
      tanks,
      ranking,
    },
    method: 'GM loss = sum(rho_liquid * l * b**3 / 12 / n**2) / displacement (USNA EN400, Summer 2020, '
      + '§4.8.3-4.8.3.1). A tank split into n equal lengthwise compartments is n tanks of breadth b / n. Pressing a '
      + 'tank up or emptying it removes its loss; one more lengthwise bulkhead bisects one existing compartment.',
    references: [
      'USNA EN400 Principles of Ship Performance (Summer 2020), §4.8.3-4.8.3.1, printed pages 4-29 to 4-30: '
        + 'free-surface moment of a rectangular tank and the GM loss',
      'digitalmodel naval_architecture.free_surface_screen.slack_tank_free_surface_screen (digitalmodel #9269, '
        + '#9274 and #9282), reusing tank_gauging.free_surface',
    ],
    assumptions: [
      'Densities in t/m3 and displacement in t; relative densities give the same numbers.',
      'Every tank, the displacement and the solid GM (or KM and KG) are the caller\'s; nothing is defaulted.',
    ],
    validity_range: [LIMITS[0], LIMITS[1], LIMITS[2], LIMITS[3]],
    warnings,
  };
}

// The first hand check of digitalmodel #9269: 20 m x 16 m tank, liquid 0.85, water 1.025, 20,000 m3, GM 1.00 m.
const EXAMPLE = {
  tanks: [{ name: 'tank 1', length_m: 20, breadth_m: 16, liquid_density_t_m3: 0.85, fill_state: 'slack' }],
  displaced_volume_m3: 20000,
  water_density_t_m3: 1.025,
  solid_gm_m: 1.0,
};

module.exports = {
  name: 'slack_tank_free_surface',
  title: 'Slack-tank free-surface GM loss',
  description: 'GM lost to slack tanks, effective GM, and what pressing up, emptying or a bulkhead gives back; small angles.',
  inputSchema,
  listSchema: listSchema(inputSchema, { d: dim, r: rho, h: height }),
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.naval_architecture.free_surface_screen.slack_tank_free_surface_screen'],
  source: 'mcp-server/tools/slack-tank-free-surface.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'slack tank free surface', intro: 'find the GM lost to slack tanks and what a remedy gives back' },
    page: {
      summary: 'Loss of metacentric height (GM) to the free surface of each slack tank of a ship or barge, the total '
        + 'and the effective GM, the tanks ranked by loss, and the GM each tank regains when pressed up, emptied or '
        + 'split by one more lengthwise bulkhead. Small heel angles and wall-sided rectangular tanks only.',
      basis: 'USNA EN400 (Summer 2020) §4.8.3-4.8.3.1, as implemented by digitalmodel',
      example: 'A ship of 20,000 m3 displaced volume in water of 1.025 t/m3 has a solid GM of 1.00 m and one slack tank '
        + '20 m long and 16 m wide holding liquid of 0.85 t/m3. How much GM does it lose, and what does a centreline '
        + 'bulkhead give back?',
    },
  },
};
