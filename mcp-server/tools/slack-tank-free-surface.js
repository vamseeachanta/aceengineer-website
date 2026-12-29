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
// Large-angle mode (heel_deg, engine #9292 with the flag fix of #9293): each of the n compartments of a slack tank
// is a closed box of breadth B / n, height H, filled to h. The heeled surface z = c + y tan(phi) keeps the upright
// area (B / n) h; c is found by the engine's own bisection (200 halvings of the same bracket). The engine finds the
// shifted centroid by clipping a box mesh (tank_capacity.free_surface_moment_at_heel); a box clipped by a plane is a
// prism, so the tool clips the rectangular section exactly and takes its centroid (shoelace). The moment is
// n rho l (B / n) h times the centroid shift projected on the heeled horizontal, e_t = (-cos phi, sin phi) in the
// engine's frame. The top is touched when c + (B / 2n) tan(phi) > H; the bottom uncovered when c - (B / 2n) tan(phi) < 0.
// Empty and pressed-full tanks have no free surface (loss 0). The status of the answer is gm_effective_positive,
// the engine's own field; it is not a stability verdict.

const MAX_TANKS = 20;
const FILL_STATES = ['slack', 'empty', 'pressed_full'];
const T_TO_KG = 1000.0;

const LIMITS = [
  'Small heel angles only; wall-sided rectangular tanks; static liquid (no sloshing).',
  'The whole free surface must be exposed. If the liquid touches the tank top or uncovers the bottom when heeled, '
    + 'the simple formula is not right: give heel_deg with each tank\'s height_m and fill_height_m for the '
    + 'heel-dependent moment with the actual filling.',
  '2008 IS Code (IMO Res. MSC.267(85)) Part B, 3.1 "Effect of free surfaces of liquids in tanks" (resolution annex '
    + 'pp. 38-39; Part A, 2.1.2 applies it to every loading condition): 3.1.1 corrects GM and the GZ curve; 3.1.2 '
    + 'takes a tank filled to 98 % or more as nominally full (cargo tanks are still corrected at 98 %); 3.1.8 bases '
    + 'the GM correction on the transverse inertia at 0 deg heel, as this tool does. The tool does not choose the '
    + 'tanks to include (3.1.3 to 3.1.6) or apply the small-tank exemption of 3.1.12; the fill state is the caller\'s.',
  'The loss of GM is not a stability verdict; check the GZ curve against the applicable criteria.',
];

// Shared field objects: tools/list shows each once.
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
    height_m: { type: 'number', exclusiveMinimum: 0, maximum: 200, title: 'With heel_deg [m]', description: 'tank height, with heel_deg [m]' },
    fill_height_m: { type: 'number', exclusiveMinimum: 0, maximum: 200, title: 'Upright depth with heel_deg [m]', description: 'liquid depth upright, with heel_deg [m]' },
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
    heel_deg: { type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 90, description: 'large-angle mode [deg]' },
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
  for (const [index, t] of a.tanks.entries()) {
    const name = t.name ? String(t.name) : `tank ${index + 1}`;
    if (t.fill_state === 'slack' && a.heel_deg !== undefined) {
      for (const key of ['height_m', 'fill_height_m']) {
        if (t[key] === undefined) return `${key}: ${name}: ${key} is required with heel_deg (no default)`;
      }
    }
    if (t.fill_height_m === undefined) continue;
    if (t.fill_state === 'empty') return `fill_height_m: ${name}: a positive liquid depth conflicts with an empty tank`;
    if (t.fill_state === 'pressed_full' && t.fill_height_m !== t.height_m) {
      return `fill_height_m: ${name}: a pressed-full tank requires height_m equal to the supplied depth`;
    }
    if (t.fill_state === 'slack' && t.height_m !== undefined && t.fill_height_m >= t.height_m) {
      return `fill_height_m: ${name}: fill_height_m must be below height_m for a slack tank`;
    }
  }
  return null;
}

/** rho L B^3 / 12 in kg m (tank_gauging.free_surface.rectangular_free_surface_moment_kg_m); zero unless slack. */
function moment(length, breadth, densityKg, fillState) {
  if (fillState !== 'slack') return 0.0;
  return densityKg * length * breadth ** 3 / 12;
}

/** Mid-breadth height c of the heeled surface, as free_surface_screen._surface_centre_height (same bisection). */
function surfaceCentreHeight(breadth, height, fill, tanHeel) {
  const half = 0.5 * breadth;
  const t = tanHeel;
  const target = breadth * fill;
  const ramp = x => 0.5 * Math.max(x, 0.0) ** 2;
  const area = c => (ramp(c + half * t) - ramp(c - half * t) - ramp(c + half * t - height) + ramp(c - half * t - height)) / t;
  let lo = -half * t;
  let hi = height + half * t;
  for (let i = 0; i < 200; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (area(mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** Centroid (y, z) of the section [-half, half] x [0, height] below z = c + y t (exact polygon clip). */
function clippedCentroid(half, height, c, t) {
  const corners = [[-half, 0], [half, 0], [half, height], [-half, height]];
  const side = p => p[1] - (c + p[0] * t);
  const poly = [];
  for (let i = 0; i < 4; i += 1) {
    const p = corners[i];
    const q = corners[(i + 1) % 4];
    const fp = side(p);
    const fq = side(q);
    if (fp <= 0) poly.push(p);
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const s = fp / (fp - fq);
      poly.push([p[0] + s * (q[0] - p[0]), p[1] + s * (q[1] - p[1])]);
    }
  }
  let area2 = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const cross = p[0] * q[1] - q[0] * p[1];
    area2 += cross;
    sy += (p[0] + q[0]) * cross;
    sz += (p[1] + q[1]) * cross;
  }
  return [sy / (3 * area2), sz / (3 * area2)];
}

/** Heel-dependent moment of one slack tank, as free_surface_screen._at_heel. */
function atHeel(t, heelDeg, displacementT) {
  const n = t.compartments;
  const part = t.breadth_m / n;
  const phi = heelDeg * Math.PI / 180;
  const tanHeel = Math.tan(phi);
  const rise = 0.5 * part * tanHeel;
  const centre = surfaceCentreHeight(part, t.height_m, t.fill_height_m, tanHeel);
  // Liquid moves toward +y in this section; the engine's e_t = (0, -cos phi, sin phi) with its surface mirrored.
  const [gy, gz] = clippedCentroid(0.5 * part, t.height_m, centre, tanHeel);
  const shift = gy * Math.cos(phi) + (gz - 0.5 * t.fill_height_m) * Math.sin(phi);
  const moment = n * (t.liquid_density_t_m3 * (t.length_m * part * t.fill_height_m) * shift);
  return {
    height_m: t.height_m,
    fill_height_m: t.fill_height_m,
    heeling_moment_t_m: moment,
    gz_reduction_m: moment / displacementT,
    touches_top: centre + rise > t.height_m,
    uncovers_bottom: centre - rise < 0.0,
  };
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
    const row = {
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
    // As the engine: height_m and fill_height_m are kept when given, and placed after compartments.
    const out = {};
    for (const [k, v] of Object.entries(row)) {
      if (k === 'gm_loss_m') {
        for (const key of ['height_m', 'fill_height_m']) if (raw[key] !== undefined) out[key] = raw[key];
      }
      out[k] = v;
    }
    if (a.heel_deg !== undefined) out.at_heel = state === 'slack' ? atHeel(out, a.heel_deg, deltaT) : null;
    return out;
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
  const heel = {};
  if (a.heel_deg !== undefined) {
    for (const t of tanks) {
      const at = t.at_heel;
      if (at && (at.touches_top || at.uncovers_bottom)) {
        const where = at.touches_top ? 'touches the tank top' : 'uncovers the bottom';
        warnings.push(`${t.name}: at ${a.heel_deg} deg heel the liquid ${where}; the small-angle loss of GM is not `
          + 'right there, use the heel-dependent moment in at_heel.');
      }
    }
    heel.heel_deg = a.heel_deg;
    heel.total_gz_reduction_m = tanks.reduce((s, t) => (t.at_heel ? s + t.at_heel.gz_reduction_m : s), 0.0);
  }

  return {
    result: {
      displacement_t: deltaT,
      solid_gm_m: gmSolid,
      total_gm_loss_m: total,
      effective_gm_m: effective,
      gm_effective_positive: effective > 0.0,
      tanks,
      ranking,
      ...heel,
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
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.naval_architecture.free_surface_screen.slack_tank_free_surface_screen'],
  source: 'mcp-server/tools/slack-tank-free-surface.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks of digitalmodel#9269: one 20 m x 16 m slack tank, liquid 0.85 t/m3, 20,000 m3 in water of '
        + '1.025 t/m3 loses 0.283 m of GM (effective GM 0.717 m); the loss with one centreline bulkhead is 0.071 m. It also '
        + 'agrees with the free-surface correction of semisub_stability, a Deckhand tool, not an independent code. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Small heel angles and wall-sided rectangular tanks only; static liquid, no sloshing.',
      'When the liquid touches the tank top or uncovers the bottom at heel, the small-angle loss is not right; the direction of the error is not established here.',
      '2008 IS Code (MSC.267(85)) Part B, 3.1 opened and checked (3.1.1, 3.1.2, 3.1.8); the tank selection of 3.1.3 '
        + 'to 3.1.6 and the small-tank exemption of 3.1.12 are not applied.',
    ],
  },
  catalog: {
    label: { text: 'slack tank free surface', intro: 'find the GM lost to slack tanks and what a remedy gives back' },
    page: {
      summary: 'Loss of metacentric height (GM) to the free surface of each slack tank of a ship or barge, the total '
        + 'and the effective GM, the tanks ranked by loss, and the GM each tank regains when pressed up, emptied or '
        + 'split by one more lengthwise bulkhead. Small heel angles and wall-sided rectangular tanks only; with '
        + 'heel_deg and each tank\'s height and filling, also the heeling moment at that angle and whether the '
        + 'liquid touches the tank top or uncovers the bottom.',
      basis: 'USNA EN400 (Summer 2020) §4.8.3-4.8.3.1, as implemented by digitalmodel',
      example: 'A ship of 20,000 m3 displaced volume in water of 1.025 t/m3 has a solid GM of 1.00 m and one slack tank '
        + '20 m long and 16 m wide holding liquid of 0.85 t/m3. How much GM does it lose, and what does a centreline '
        + 'bulkhead give back?',
    },
  },
};
