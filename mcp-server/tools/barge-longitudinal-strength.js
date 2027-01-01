'use strict';

// The section and still-water stages of check_barge_strength. The caller supplies
// the allowable, so the rule sizing stage and its section ratios do not apply.
// With `wave_case`, the loads are those of box_barge_wave_bending: weight strips only,
// box buoyancy solved in still water or on a cosine wave of the caller's height.
const { RefusedInput } = require('./common');

const G = 9.81; // kN per tonne-force, digitalmodel hull_girder_screening.G_M_S2
const TOL = 1e-9; // still_water_from_strips, no balancing correction
const SOURCE = 'Barrass and Derrett, Ship Stability for Masters and Mates, 6th ed. (2006), '
  + 'Fig. 51.3, pp. 439–441. https://www.sciencedirect.com/science/book/9780750667845';
const LIMITS = [
  'Still water only. Wave loads are outside this screen.',
  'Check the effective section at the peak moment. A smaller local modulus increases stress.',
];
const WAVE_SOURCE = 'E. V. Lewis (ed.), Principles of Naval Architecture, Vol. I, SNAME (1988), longitudinal strength: '
  + 'the ship poised on a wave of its own length. Method only; the wave height and length are the caller\'s.';
const WAVE_LIMITS = [
  'Static balance of a wall-sided box of constant breadth on a cosine wave of your height and length. '
    + 'Smith correction, dynamic and slamming loads are not included. No rule wave height is built in.',
  LIMITS[1],
];
const CASE_SIGN = { still: 0, hogging: 1, sagging: -1 };
const STATIONS_PER_STRIP = 400; // box_barge_wave_bending default
const STATIONS_PER_WAVE = 20; // box_barge_wave_bending._STATIONS_PER_WAVE

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['length_m', 'barge_breadth_m', 'barge_depth_m', 'section_elements', 'strips', 'allowable_stress_mpa', 'rule_edition'],
  properties: {
    length_m: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Full loaded span, aft to forward [m]' },
    barge_breadth_m: { type: 'number', exclusiveMinimum: 0, maximum: 500, description: 'Full section breadth [m]' },
    barge_depth_m: { type: 'number', exclusiveMinimum: 0, maximum: 100, description: 'Baseline to deck extreme fibre [m]' },
    section_elements: {
      type: 'array', minItems: 1, maxItems: 500,
      description: 'Effective longitudinal plates and stiffeners across the full section',
      items: {
        type: 'object', additionalProperties: false, required: ['name', 'area_m2', 'z_m'],
        properties: {
          name: { type: 'string', pattern: '\\S', maxLength: 80, description: 'Plate or stiffener group [-]' },
          area_m2: { type: 'number', exclusiveMinimum: 0, description: 'Net area [m2]' },
          z_m: { type: 'number', minimum: 0, description: 'Centroid above baseline [m]' },
          i_self_m4: { type: 'number', minimum: 0, description: 'Own second moment about horizontal centroidal axis, default 0 [m4]', title: 'Own I about horizontal centroidal axis, default 0 [m4]' },
        },
      },
    },
    strips: {
      type: 'array', minItems: 1, maxItems: 500,
      description: 'Contiguous uniform loads from zero to length_m. Balance force and moment to 1e-9 relative. With wave_case, weight only.',
      items: {
        type: 'object', additionalProperties: false, required: ['x_end_m', 'weight_t_per_m'],
        properties: {
          x_end_m: { type: 'number', exclusiveMinimum: 0, description: 'Strip end from aft [m]' },
          weight_t_per_m: { type: 'number', minimum: 0, description: 'Total weight per length [t/m]' },
          buoyancy_t_per_m: { type: 'number', minimum: 0, description: 'Buoyancy per length [t/m]' },
        },
      },
    },
    allowable_stress_mpa: { type: 'number', exclusiveMinimum: 0, description: 'Your bending allowable for both fibres [MPa]' },
    rule_edition: { type: 'string', pattern: '\\S', maxLength: 200, description: 'Rule and edition for that allowable [-]' },
    youngs_modulus_gpa: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Optional. Your elastic modulus for the midship deflection; no default [GPa]', title: 'For midship deflection; no default [GPa]' },
    wave_case: { type: 'string', enum: ['still', 'hogging', 'sagging'], description: 'Optional. Solves box buoyancy; hogging is crest amidships [-]', title: 'Solves box buoyancy; hogging is crest amidships [-]' },
    water_density_t_m3: { type: 'number', exclusiveMinimum: 0, maximum: 2, description: 'With wave_case [t/m3]' },
    wave_height_m: { type: 'number', minimum: 0, maximum: 100, description: 'Crest to trough, unless still [m]' },
    wave_length_m: { type: 'number', exclusiveMinimum: 0, maximum: 5000, description: 'Unless still [m]' },
  },
};
const NO_DEFLECTION = 'Without youngs_modulus_gpa, midship deflection is not computed.';

function sectionProperties({ section_elements: elements, barge_depth_m: depth, barge_breadth_m: breadth }) {
  let area = 0;
  let firstMoment = 0;
  for (const row of elements) {
    if (row.z_m > depth) throw new RefusedInput('Check section_elements. Each z_m must lie between zero and barge_depth_m');
    area += row.area_m2;
    firstMoment += row.area_m2 * row.z_m;
  }
  if (area > breadth * depth) throw new RefusedInput('Check section_elements. Total area_m2 exceeds barge_breadth_m times barge_depth_m');
  const z = firstMoment / area;
  if (!(z > 0 && z < depth)) throw new RefusedInput('Check section_elements. The neutral axis must be between baseline and deck');
  const inertia = elements.reduce((sum, row) => sum + ((row.i_self_m4 ?? 0) + row.area_m2 * (row.z_m - z) ** 2), 0);
  if (!(inertia > 0 && Number.isFinite(inertia))) throw new RefusedInput('Check section_elements for finite positive section inertia');
  return {
    area_m2: area, neutral_axis_m: z, inertia_m4: inertia,
    sm_deck_m3: inertia / (depth - z), sm_keel_m3: inertia / z,
  };
}

function stillWater({ strips, length_m: length }) {
  let x = 0;
  let weight = 0;
  let shear = 0;
  let moment = 0;
  let peakShear = 0;
  let peakMoment = 0;
  let shearX = 0;
  let momentX = 0;
  const stations = [[0, 0, 0]]; // x, shear, moment

  // On each uniform strip, shear is linear. Include its interior zero as a
  // station before integrating, as in still_water_from_strips.
  function advance(end, w, q) {
    const dx = end - x;
    const next = shear + q * dx;
    weight += w * dx;
    moment += 0.5 * (shear + next) * dx;
    shear = next;
    x = end;
    stations.push([x, shear, moment]);
    if (Math.abs(shear) > Math.abs(peakShear)) {
      peakShear = shear;
      shearX = x;
    }
    // First station for tied peaks of one sign. Hogging wins an opposite-sign tie.
    if (Math.abs(moment) > Math.abs(peakMoment) || (moment > 0 && moment === -peakMoment)) {
      peakMoment = moment;
      momentX = x;
    }
  }

  const bare = strips.findIndex(s => s.buoyancy_t_per_m === undefined);
  if (bare >= 0) {
    throw new RefusedInput(`strips.${bare}.buoyancy_t_per_m: field required without wave_case. Give wave_case to solve the box buoyancy`);
  }
  for (const { x_end_m: end, weight_t_per_m: w, buoyancy_t_per_m: b } of strips) {
    if (end <= x) throw new RefusedInput('Enter strips with strictly increasing x_end_m from aft');
    const q = w - b;
    const next = shear + q * (end - x);
    if ((shear < 0 && next > 0) || (shear > 0 && next < 0)) advance(x - shear / q, w, q);
    advance(end, w, q);
  }
  if (x !== length) throw new RefusedInput(`The last x_end_m is ${x} m. Supply strips ending at length_m`);
  if (![weight, weight * length, shear, moment].every(Number.isFinite)) {
    throw new RefusedInput('The strips exceed the numeric range of this screen');
  }
  if (weight === 0) {
    throw new RefusedInput(`Give positive total weight in strips. Weight minus buoyancy is ${shear} t`);
  }
  if (weight * length === 0 || Math.abs(shear / weight) > TOL || Math.abs(moment / (weight * length)) > TOL) {
    throw new RefusedInput(`Check strips. Weight minus buoyancy is ${shear} t (limit ±${TOL * weight} t). `
      + `Forward end moment is ${moment} t·m (limit ±${TOL * weight * length} t·m). Relative tolerance ${TOL}`);
  }
  return {
    displacement_t: weight, max_shear_t: peakShear, x_max_shear_m: shearX,
    max_bending_moment_t_m: peakMoment, x_max_bending_moment_m: momentX,
    stations,
  };
}

// hull_girder_screening._cumtrapz: cumulative trapezoidal integral starting at 0.
function cumtrapz(y, x) {
  const out = [0];
  for (let i = 1; i < x.length; i += 1) out.push(out[i - 1] + 0.5 * (y[i] + y[i - 1]) * (x[i] - x[i - 1]));
  return out;
}

// hull_girder_screening._linear_closure: a + c (x - L/2) with the given discrete integrals.
function linearClosure(x, forceTarget, momentTarget) {
  const centre = 0.5 * (x[0] + x[x.length - 1]);
  const phi = x.map(xi => xi - centre);
  const ones = x.map(() => 1);
  const last = arr => arr[arr.length - 1];
  const a1 = last(cumtrapz(ones, x));
  const p1 = last(cumtrapz(phi, x));
  const a2 = last(cumtrapz(cumtrapz(ones, x), x));
  const p2 = last(cumtrapz(cumtrapz(phi, x), x));
  const det = a1 * p2 - p1 * a2;
  if (Math.abs(det) < 1e-12) throw new RefusedInput('Check strips. The station grid is degenerate for the buoyancy balance');
  const a = (forceTarget * p2 - p1 * momentTarget) / det;
  const c = (a1 * momentTarget - forceTarget * a2) / det;
  return phi.map(p => a + c * p);
}

// numpy.interp at one point inside a non-decreasing grid.
function interp(xq, x, y) {
  let j = 0;
  while (j < x.length - 2 && x[j + 1] <= xq) j += 1;
  if (x[j] === xq || x[j + 1] === x[j]) return y[j];
  return (y[j + 1] - y[j]) / (x[j + 1] - x[j]) * (xq - x[j]) + y[j];
}

// box_barge_wave_bending._draft_extrema: drafts at the ends and every interior stationary point.
function draftExtrema(meanDraft, trimSlope, amplitude, k, mid) {
  const u = [-mid, mid];
  if (amplitude !== 0) {
    const r = trimSlope / (amplitude * k);
    if (Math.abs(r) <= 1) {
      const period = 2 * Math.PI / k;
      for (const base of [Math.asin(r) / k, (Math.PI - Math.asin(r)) / k]) {
        const n0 = Math.floor((-mid - base) / period);
        const n1 = Math.ceil((mid - base) / period);
        for (let n = n0; n <= n1; n += 1) {
          const un = base + n * period;
          if (un >= -mid && un <= mid) u.push(un);
        }
      }
    }
  }
  return u.map(ui => meanDraft + trimSlope * ui + amplitude * Math.cos(k * ui));
}

// box_barge_wave_bending, then the peak rules of still_water_sf_bm.
function onWave(args) {
  const { strips, length_m: length, barge_breadth_m: breadth, barge_depth_m: depth, wave_case: kind, water_density_t_m3: rho } = args;
  if (rho === undefined) throw new RefusedInput('Give water_density_t_m3 with wave_case');
  if (kind !== 'still' && (args.wave_height_m === undefined || args.wave_length_m === undefined)) {
    throw new RefusedInput(`Give wave_height_m and wave_length_m for the ${kind} case`);
  }
  const height = args.wave_height_m ?? 0;
  const waveLength = args.wave_length_m ?? length;
  if (strips.some(s => s.buoyancy_t_per_m !== undefined)) {
    throw new RefusedInput('With wave_case, the box buoyancy is solved. Remove buoyancy_t_per_m from strips');
  }
  const x = [];
  const weight = [];
  let start = 0;
  for (const { x_end_m: end, weight_t_per_m: w } of strips) {
    if (end <= start) throw new RefusedInput('Enter strips with strictly increasing x_end_m from aft');
    const step = (end - start) / STATIONS_PER_STRIP;
    for (let i = 0; i <= STATIONS_PER_STRIP; i += 1) {
      x.push(i === STATIONS_PER_STRIP ? end : i * step + start);
      weight.push(w);
    }
    start = end;
  }
  if (start !== length) throw new RefusedInput(`The last x_end_m is ${start} m. Supply strips ending at length_m`);
  if (!weight.some(w => w > 0)) throw new RefusedInput('Give positive total weight in strips');
  const mid = 0.5 * length;
  let spacing = 0;
  for (let i = 1; i < x.length; i += 1) spacing = Math.max(spacing, x[i] - x[i - 1]);
  if (kind !== 'still' && spacing > waveLength / STATIONS_PER_WAVE) {
    throw new RefusedInput(`Check strips and wave.wave_length_m. Each strip is split into ${STATIONS_PER_STRIP} stations; `
      + `give at least ${STATIONS_PER_WAVE} stations per wave length (a longer wave or shorter strips)`);
  }
  const rhoB = rho * breadth;
  const sign = CASE_SIGN[kind];
  const waveB = x.map(xi => rhoB * (sign * 0.5 * height * Math.cos(2.0 * Math.PI * (xi - mid) / waveLength)));
  const rest = weight.map((w, i) => w - waveB[i]);
  const restOnce = cumtrapz(rest, x);
  const linear = linearClosure(x, restOnce[restOnce.length - 1], cumtrapz(restOnce, x)[x.length - 1]);
  const meanDraft = interp(mid, x, linear) / rhoB;
  const trimSlope = (linear[linear.length - 1] - linear[0]) / (rhoB * length);
  const drafts = draftExtrema(meanDraft, trimSlope, sign * 0.5 * height, 2.0 * Math.PI / waveLength, mid);
  const minDraft = Math.min(...drafts);
  const maxDraft = Math.max(...drafts);
  if (!(minDraft > 0)) throw new RefusedInput('Check the wave and strips. The waterline uncovers the bottom; a box on a wave is not valid here');
  if (maxDraft > depth) throw new RefusedInput('Check the wave and barge_depth_m. The waterline reaches the deck edge; deck immersion is not modelled');

  const net = weight.map((w, i) => w - (linear[i] + waveB[i]));
  const shear = cumtrapz(net, x);
  const moment = cumtrapz(shear, x);
  let iShear = 0;
  let iHog = 0;
  let iSag = 0;
  for (let i = 1; i < x.length; i += 1) {
    if (Math.abs(shear[i]) > Math.abs(shear[iShear])) iShear = i;
    if (moment[i] > moment[iHog]) iHog = i;
    if (moment[i] < moment[iSag]) iSag = i;
  }
  const hog = Math.max(moment[iHog], 0);
  const sag = Math.min(moment[iSag], 0);
  const [peakMoment, momentX] = Math.abs(sag) > Math.abs(hog) ? [sag, x[iSag]] : [hog, x[iHog]];
  const displacement = cumtrapz(weight, x)[x.length - 1];
  if (![displacement, peakMoment, shear[iShear], meanDraft, trimSlope].every(Number.isFinite)) {
    throw new RefusedInput('The strips or wave exceed the numeric range of this screen');
  }
  return {
    displacement_t: displacement, max_shear_t: shear[iShear], x_max_shear_m: x[iShear],
    max_bending_moment_t_m: peakMoment, x_max_bending_moment_m: momentX,
    wave_case: kind, wave_height_m: height, wave_length_m: waveLength,
    mean_draft_m: meanDraft, trim_slope: trimSlope, min_draft_m: minDraft, max_draft_m: maxDraft,
    stations: x.map((xi, i) => [xi, shear[i], moment[i]]),
  };
}

// Cubic Hermite M and dM/dx between two stations, hull_girder_deflection._hermite_at.
function hermiteAt(x0, x1, m0, m1, v0, v1, xq) {
  const h = x1 - x0;
  const t = (xq - x0) / h;
  const m = (2 * t ** 3 - 3 * t ** 2 + 1) * m0 + (t ** 3 - 2 * t ** 2 + t) * h * v0
    + (-2 * t ** 3 + 3 * t ** 2) * m1 + (t ** 3 - t ** 2) * h * v1;
  const v = (6 * t ** 2 - 6 * t) * m0 / h + (3 * t ** 2 - 4 * t + 1) * v0
    + (-6 * t ** 2 + 6 * t) * m1 / h + (3 * t ** 2 - 2 * t) * v1;
  return [m, v];
}

// Value of the polynomial sum c[k] s^k.
const polyAt = (c, s) => c.reduceRight((acc, ck) => acc * s + ck, 0);

// Real roots strictly inside (a, b): bisect between the sorted roots of the
// derivative, so a small leading coefficient needs no division.
function rootsIn(c, a, b) {
  if (c.length <= 2) {
    if (c.length < 2 || c[1] === 0) return [];
    const r = -c[0] / c[1];
    return r > a && r < b ? [r] : [];
  }
  const ends = [a, ...rootsIn(c.slice(1).map((ck, k) => (k + 1) * ck), a, b), b];
  const roots = [];
  for (let i = 1; i < ends.length; i += 1) {
    let [lo, hi] = [ends[i - 1], ends[i]];
    let [flo, fhi] = [polyAt(c, lo), polyAt(c, hi)];
    if (fhi === 0 && hi < b) roots.push(hi);
    if (flo === 0 || fhi === 0 || (flo < 0) === (fhi < 0)) continue;
    for (let k = 0; k < 200; k += 1) {
      const mid = lo + (hi - lo) / 2;
      if (mid <= lo || mid >= hi) break;
      const fm = polyAt(c, mid);
      if (fm === 0) { lo = mid; hi = mid; break; }
      if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else { hi = mid; }
    }
    roots.push(lo + (hi - lo) / 2);
  }
  return roots;
}

// hull_girder_deflection._interior_extreme: largest |w| at an interior point of one
// segment where the curve is parallel to the end chord (quartic slope, quintic w).
function interiorExtreme(x0, x1, m0, m1, v0, v1, relSlope0, rel0, scale) {
  const h = x1 - x0;
  if (h <= 0) return [null, 0];
  const c = [m0, v0, (3 * (m1 - m0) / h - 2 * v0 - v1) / h, (2 * (m0 - m1) / h + v0 + v1) / h ** 2];
  const slope = [relSlope0, ...c.map((ck, k) => scale * ck / (k + 1))];
  const rel = [rel0, ...slope.map((ck, k) => ck / (k + 1))];
  let best = [null, 0];
  for (const s of rootsIn(slope, 0, h)) {
    const w = polyAt(rel, s);
    if (best[0] === null || Math.abs(w) > Math.abs(best[1])) best = [x0 + s, w];
  }
  return best;
}

// hull_girder_deflection: integrate EI w'' = -M twice, measured from the chord through the ends.
function deflection(stations, youngsPa, inertia) {
  const x = stations.map(s => s[0]);
  const v = stations.map(s => s[1]);
  const m = stations.map(s => s[2]);
  const mid = x[0] + 0.5 * (x[x.length - 1] - x[0]);
  if (!x.includes(mid)) {
    const k = x.findIndex((xi, i) => i > 0 && xi > mid);
    const [mq, vq] = hermiteAt(x[k - 1], x[k], m[k - 1], m[k], v[k - 1], v[k], mid);
    x.splice(k, 0, mid);
    m.splice(k, 0, mq);
    v.splice(k, 0, vq);
  }
  const scale = -G * 1e3 / (youngsPa * inertia); // t m -> 1/m
  const slope = [0];
  const w = [0];
  for (let i = 1; i < x.length; i += 1) {
    const h = x[i] - x[i - 1];
    const [m0, m1, v0, v1] = [m[i - 1], m[i], v[i - 1], v[i]];
    const one = h * (m0 + m1) / 2 + h ** 2 * (v0 - v1) / 12;
    const two = h ** 2 * (7 * m0 + 3 * m1) / 20 + h ** 3 * (v0 / 20 - v1 / 30);
    w.push(w[i - 1] + slope[i - 1] * h + scale * two);
    slope.push(slope[i - 1] + scale * one);
  }
  const last = x.length - 1;
  const rel = x.map((xi, i) => w[i] - (w[0] + (w[last] - w[0]) * (xi - x[0]) / (x[last] - x[0])));
  let iMax = 0;
  rel.forEach((r, i) => { if (Math.abs(r) > Math.abs(rel[iMax])) iMax = i; });
  let [xMax, wMax] = [x[iMax], rel[iMax]];
  const chordSlope = (w[last] - w[0]) / (x[last] - x[0]);
  for (let i = 1; i < x.length; i += 1) {
    const [xIn, wIn] = interiorExtreme(x[i - 1], x[i], m[i - 1], m[i], v[i - 1], v[i],
      slope[i - 1] - chordSlope, rel[i - 1], scale);
    if (xIn !== null && Math.abs(wIn) > Math.abs(wMax)) [xMax, wMax] = [xIn, wIn];
  }
  return {
    midship_x_m: mid, midship_deflection_m: rel[x.indexOf(mid)],
    max_deflection_m: wMax, x_max_deflection_m: xMax,
  };
}

function compute(args) {
  const section = sectionProperties(args);
  const onWaveMode = args.wave_case !== undefined;
  const loose = ['water_density_t_m3', 'wave_height_m', 'wave_length_m'].filter(k => args[k] !== undefined);
  if (!onWaveMode && loose.length) throw new RefusedInput(`Give wave_case with ${loose.join(', ')}, or leave them out`);
  const { stations, ...loads } = onWaveMode ? onWave(args) : stillWater(args);
  const moment = Math.abs(loads.max_bending_moment_t_m) * G;
  const deck = moment / (section.sm_deck_m3 * 1000);
  const bottom = moment / (section.sm_keel_m3 * 1000);
  const result = {
    ...section, ...loads,
    deck_stress_mpa: deck, bottom_stress_mpa: bottom,
    utilisation: Math.max(deck, bottom) / args.allowable_stress_mpa,
  };
  const withDeflection = args.youngs_modulus_gpa !== undefined;
  if (withDeflection) {
    Object.assign(result, deflection(stations, args.youngs_modulus_gpa * 1e9, section.inertia_m4),
      { youngs_modulus_gpa: args.youngs_modulus_gpa });
  }
  if (![...Object.values(result).filter(v => typeof v === 'number'), section.sm_deck_m3 * 1000, section.sm_keel_m3 * 1000].every(Number.isFinite)) {
    throw new RefusedInput('The section_elements or allowable_stress_mpa exceed the numeric range of this screen');
  }
  return {
    result,
    method: 'Integrate weight minus buoyancy twice from aft, including interior shear zeros. '
      + 'Use the parallel-axis theorem for I and Z = I / fibre distance. Stress magnitudes are |M| / Z. '
      + 'Utilisation is the larger stress divided by the supplied allowable. '
      + 'With youngs_modulus_gpa, integrate EI w\'\' = -M twice (cubic Hermite M between stations) '
      + 'and measure w from the chord through the two ends, hogging upward positive. '
      + 'The largest deflection is searched at the stations and at every point inside a segment where the curve is parallel to the end chord.'
      + (onWaveMode ? ' With wave_case: buoyancy per metre is rho B (T + theta (x - L/2) + eta), with eta = ±(H/2) cos(2 pi (x - L/2) / wave length) '
        + '(crest amidships for hogging, trough for sagging, zero in still water). Mean draft T and trim slope theta balance weight '
        + 'in force and moment on 400 stations per strip (trapezoidal rule), as for a box poised on a cosine wave.' : ''),
    references: [SOURCE, ...(onWaveMode ? [WAVE_SOURCE] : []),
      `Bending allowable supplied by the caller from ${args.rule_edition}. Verify the edition and value.`],
    assumptions: [
      'The effective midship section applies at the peak. Include own inertia for deep elements.',
      'Peaks retain their signs. Positive moment means hogging (deck in tension), negative means sagging (bottom in tension). '
        + 'Positions run forward from aft. Forces use tonnes-force at 9.81 kN per tonne-force.',
    ],
    validity_range: [
      'End shear and moment must close within 1e-9 of total weight and total weight times span respectively. No correction is applied.',
      'Global elastic bending only. Check local stresses, shear stress, buckling and class requirements separately.',
      'Deflection is Euler-Bernoulli bending with the midship second moment along the whole length. '
        + 'Shear deflection and section changes along the length are not included.',
    ],
    warnings: [...(onWaveMode ? WAVE_LIMITS : LIMITS), ...(withDeflection ? [] : [NO_DEFLECTION])],
  };
}

module.exports = {
  name: 'barge_longitudinal_strength',
  title: 'Barge longitudinal strength',
  description: 'Still water, or a box barge poised on your cosine wave. Barge shear and moment peaks with positions, deck and bottom stress, utilisation against your allowable, and midship deflection for your E.',
  listDescription: 'Still water, or a box barge poised on your cosine wave. Shear, moment, stress, deflection against your allowable.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks: [{
    relation: a => a.barge_breadth_m > a.length_m ? 'Check barge_breadth_m and length_m in metres. The breadth exceeds the loaded span.' : null,
    ordinary: 'the barge is usually longer than it is wide',
  }],
  portedFrom: [
    'digitalmodel.naval_architecture.barge_longitudinal_strength.check_barge_strength',
    'digitalmodel.naval_architecture.hull_girder_screening.section_properties',
    'digitalmodel.naval_architecture.hull_girder_screening.still_water_from_strips',
    'digitalmodel.naval_architecture.hull_girder_strength.bending_stress_mpa',
    'digitalmodel.naval_architecture.hull_girder_deflection.hull_girder_deflection',
    'digitalmodel.naval_architecture.box_barge_wave_bending.box_barge_wave_bending',
    'digitalmodel.structural.weld_strength_aisc.utilization',
  ],
  source: 'mcp-server/tools/barge-longitudinal-strength.js',
  links: {},
  example: {
    length_m: 32, barge_breadth_m: 12, barge_depth_m: 4,
    section_elements: [
      { name: 'bottom', z_m: 0, area_m2: 0.1 },
      { name: 'deck', z_m: 4, area_m2: 0.1 },
      { name: 'sides', z_m: 2, area_m2: 0.06, i_self_m4: 0.08 },
    ],
    strips: [
      { x_end_m: 8, weight_t_per_m: 33, buoyancy_t_per_m: 38 },
      { x_end_m: 16, weight_t_per_m: 45, buoyancy_t_per_m: 38 },
      { x_end_m: 24, weight_t_per_m: 39, buoyancy_t_per_m: 38 },
      { x_end_m: 32, weight_t_per_m: 35, buoyancy_t_per_m: 38 },
    ],
    allowable_stress_mpa: 10, rule_edition: 'Fictitious test basis, revision A',
  },
  evidence: {
    checked_against: {
      check_kind: 'published example',
      comparator: SOURCE + ' The four-hold example checks the shear and moment peaks. The section and allowable are illustrative.',
    },
    known_limits: LIMITS,
  },
  catalog: {
    label: { text: 'barge longitudinal strength', intro: 'check a barge in still water' },
    page: {
      summary: 'Locate the largest shear and bending moment and check deck and bottom bending stresses in still water.',
      basis: 'Barrass and Derrett, Fig. 51.3, with your effective section, allowable stress and rule edition',
      example: 'Use my section and balanced weight and buoyancy strips to locate peak bending and check both fibres against my allowable.',
    },
  },
};
