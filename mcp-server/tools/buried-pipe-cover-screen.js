'use strict';

const { atLeast, atMost, below, exceeds, LIMIT_REL_TOL } = require('../limits');
const { validate } = require('../validate');
const { EDITION_NOT_ESTABLISHED, RefusedInput } = require('./common');

// Buried pipe cover screen: trench and cover quantities, overburden of the vertical block, flotation in liquefied
// backfill and the available download against a demand the caller supplies in N/m.
// Port of digitalmodel.subsea.pipeline.cover_screen.buried_pipe_cover_screen (issue digitalmodel #7717), with a pipe
// consistency check, area-weighted buoyancy and a governing uplift cap on download.
// Heights are measured up from the trench bottom. Layers are listed bottom-up from the top of the bedding.
//   trench area between heights a and b: w (b - a) + s (b^2 - a^2)
//   block overburden: sum over layers above the springline of gamma' (D h - pipe area in the slice)
//   liquefied backfill: SG_pipe / SG_soil, SG_soil = (gamma' + rho_w g)/(rho_w g) weighted by displaced area
//   flotation in water (DNV-RP-F109, Oct 2010, Sec. 3.2, Eq. 3.1): 1.1 / SG_pipe <= 1.00
//   sinking: pass when SG_pipe < SG_soil, otherwise not established. Weighting across layers is a website assumption.
//   available download: pipe submerged weight + block overburden capped by established uplift resistance
//   sand uplift resistance (DNV-RP-F110, Oct 2007, App. B.3), port of uplift_resistance.sand_uplift_spread, given a
//   friction angle and only for one sand layer from below the springline to the top of the cover:
//     Eq. (B.1) R = g H D + g D^2 (1/2 - pi/8) + f g (H + D/2)^2; Eq. (B.3) Rmax = (1 + f Hc/D) g Hc D, Hc = H + D/2
//     f by K0 (B.5), KP (B.6, roughness r), lower bound (B.8), upper bound fLB + 0.38 (B.10), mean fLB + 0.19 (B.9),
//     Schaminee lower bound 1.4 (tan phi - 0.5) (B.7); the lowest resistance governs (lower-tail f is unfavourable)
//   ploughed clay uplift resistance (F110 App. B.4.3, Table B-8), port of uplift_resistance.ploughed_clay_uplift,
//   given a remoulded shear strength sur and a roughness r in [0, 1], only for one clay layer from below the
//   springline to the top of the cover, for 1 < H/D < 8:
//     Rlocal = eta Nc sur D (B.22), eta 0.55, 0.65, 0.80; Nc = 2 pi [1 + arctan(Hc/D) (1 + r)/3] (B.23), Hc/D held
//     at 4.5 above 4.5; Rglobal = g H D + 2 sur Hc; Rdrained = g H D + f g Hc^2, f 0.25 and 0.40; R = min of the three
// The engine's berm above the seabed is not offered here (the stack must stay in the trench); berm is always none.
// The tool returns the quantities as a list of { item, volume_m3 } in the engine's order; the engine returns a map.

// cover_screen.G and cover_screen.MATERIALS.
const G = 9.80665;
// The engine's default sea water density (cover_screen.buried_pipe_cover_screen), kept fixed here.
const RHO_W = 1025.0;
const MATERIALS = ['sand', 'gravel', 'rock', 'silt', 'clay'];
const FINE = ['silt', 'clay'];
const RESERVED = ['trench', 'bedding', 'pipe', 'open trench'];
const MAX_LAYERS = 8;
const LENGTH = 1000.0;
const INTERFACE_TOL_M = 1e-12;
const SG_REL_TOL = 0.01;
// digitalmodel main holding buried_pipe_cover_screen after digitalmodel #8116 (F110 Table B-8 ploughed clay uplift).
const DIGITALMODEL_REVISION = '401dbf07ca1da1278faf33780155c673a8ab124d';
// cover_screen.F109 and F109_GAMMA_W: edition label and assumed water flotation factor.
const F109 = 'DNV-RP-F109 (October 2010)';
const F109_GAMMA_W = 1.1;
const LAYERED_SOIL = `The layered-soil interpretation of ${F109} Sec. 3.3 is assumed pending verification.`;
const WEBSITE_EXTENSIONS = 'Displaced-area weighting and the download cap are website extensions to digitalmodel. '
  + LAYERED_SOIL;
// uplift_resistance.F110, F_RANGE, F_MEAN_OFFSET and MOBILISATION_FRACTION.
const F110 = 'DNV-RP-F110 (October 2007)';
const F_RANGE = 0.38;
const F_MEAN_OFFSET = 0.19;
const MOBILISATION_FRACTION = [0.005, 0.010];
// uplift_resistance.CLAY_ETA (low, best estimate, high) and CLAY_F: F110 Table B-8 (ploughing) ranges.
const CLAY_ETA = [0.55, 0.65, 0.80];
const CLAY_F = [0.25, 0.40];

// buried_pipe_cover_screen refuses these below zero, or at zero for POSITIVE (_finite_positive), and an empty stack;
// checked in crossCheck, not in the schema, to keep the tool list short.
const POSITIVE = ['pipe_outer_diameter_m', 'pipe_specific_gravity', 'trench_depth_m', 'trench_bottom_width_m',
  'flotation_safety_factor'];
const NON_NEGATIVE = ['pipe_submerged_weight_n_per_m', 'trench_side_slope_h_per_v', 'bedding_thickness_m',
  'required_download_n_per_m'];
const LAYER_POSITIVE = ['thickness_m', 'submerged_unit_weight_n_per_m3'];

const layerSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'material', 'thickness_m', 'submerged_unit_weight_n_per_m3'],
  properties: {
    name: { type: 'string' },
    material: { type: 'string', enum: MATERIALS },
    thickness_m: { type: 'number', description: '[m]' },
    submerged_unit_weight_n_per_m3: { type: 'number', description: '[N/m3]' },
  },
};

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['pipe_outer_diameter_m', 'pipe_submerged_weight_n_per_m', 'pipe_specific_gravity', 'trench_depth_m',
    'trench_bottom_width_m', 'trench_side_slope_h_per_v', 'bedding_thickness_m', 'layers'],
  properties: {
    pipe_outer_diameter_m: { type: 'number', description: '[m]' },
    pipe_submerged_weight_n_per_m: { type: 'number', description: '[N/m]' },
    pipe_specific_gravity: { type: 'number', description: '[-]' },
    trench_depth_m: { type: 'number', description: '[m]' },
    trench_bottom_width_m: { type: 'number', description: '[m]' },
    trench_side_slope_h_per_v: { type: 'number', description: '[-]' },
    bedding_thickness_m: { type: 'number', description: '[m]' },
    layers: { type: 'array', items: layerSchema },
    flotation_safety_factor: { type: 'number', description: '[-]' },
    required_download_n_per_m: { type: 'number', description: '[N/m]' },
    uplift_friction_angle_deg: { type: 'number', description: '[deg]' },
    uplift_roughness: { type: 'number', description: '[-]' },
    uplift_remoulded_shear_strength_n_per_m2: { type: 'number', description: '[N/m2]' },
    uplift_clay_roughness: { type: 'number', description: '[-]' },
  },
};

const trenchArea = (w, s, a, b) => w * (b - a) + s * (b * b - a * a);

function circleArea(radius, z1, z2) {
  const prim = (z) => {
    const y = Math.max(-radius, Math.min(radius, z));
    return y * Math.sqrt(radius * radius - y * y) + radius * radius * Math.asin(y / radius);
  };
  return Math.max(0.0, prim(z2) - prim(z1));
}

// Python repr of a layer name, as the engine prints it.
const pyRepr = s => (s.includes("'") && !s.includes('"') ? `"${s}"` : `'${s}'`);

const stackTop = a => a.layers.reduce((z, l) => z + l.thickness_m, a.bedding_thickness_m);

// Accept finite JSON numbers in the SI units of inputSchema, subject to POSITIVE,
// NON_NEGATIVE and the model ranges below. Require 1–8 uniquely named layers
// with a listed material, positive thickness and positive unit weight.
function crossCheck(a) {
  const invalid = validate(inputSchema, a);
  if (invalid) return invalid;
  const zero = POSITIVE.filter(k => a[k] !== undefined && !(a[k] > 0));
  if (zero.length) return `${zero[0]}: must be above 0`;
  const negative = NON_NEGATIVE.filter(k => a[k] !== undefined && !atLeast(a[k], 0));
  if (negative.length) return `${negative[0]}: must be at least 0`;
  if (!(a.layers.length >= 1 && a.layers.length <= MAX_LAYERS)) return `layers: must hold 1 to ${MAX_LAYERS} layers`;
  const thin = a.layers.flatMap((l, i) => LAYER_POSITIVE.filter(k => !(l[k] > 0)).map(k => `layers.${i}.${k}`));
  if (thin.length) return `${thin[0]}: must be above 0`;
  const long = a.layers.findIndex(l => l.name.length > 40);
  if (long >= 0) return `layers.${long}.name: must have at most 40 characters`;
  const d = a.pipe_outer_diameter_m;
  if (below(a.trench_bottom_width_m, d)) {
    return `trench_bottom_width_m: ${a.trench_bottom_width_m} m is narrower than the pipe ${d} m`;
  }
  const displaced = RHO_W * G * Math.PI * (d / 2) ** 2;
  const expectedWeight = (a.pipe_specific_gravity - 1) * displaced;
  // Rounding SG to two decimals can exceed 1% of a nearly buoyant pipe's submerged weight.
  const tolerance = Math.max(0.01 * expectedWeight, 0.005 * displaced);
  const difference = Math.abs(a.pipe_submerged_weight_n_per_m - expectedWeight);
  if (a.pipe_specific_gravity < 1 || exceeds(difference, tolerance)) {
    return `pipe_submerged_weight_n_per_m: expected ${expectedWeight.toFixed(2)} ± ${tolerance.toFixed(2)} N/m for this diameter `
      + 'and pipe_specific_gravity in seawater (1025 kg/m3). Use the same pipe and contents for both inputs.';
  }
  const sg = 1 + a.pipe_submerged_weight_n_per_m / displaced;
  if (!atLeast(a.pipe_specific_gravity, sg * (1 - SG_REL_TOL)) || !atMost(a.pipe_specific_gravity, sg * (1 + SG_REL_TOL))) {
    return 'pipe_specific_gravity must agree with pipe_submerged_weight_n_per_m for the same content case '
      + `(expected SG ${sg.toFixed(6)} within 1%)`;
  }
  const seen = new Set(RESERVED);
  for (const [i, layer] of a.layers.entries()) {
    if (!layer.name.trim()) return `layers.${i}.name: give a nonblank name`;
    if (seen.has(layer.name)) return `layers.${i}.name: ${pyRepr(layer.name)} is repeated or reserved`;
    seen.add(layer.name);
  }
  const top = stackTop(a);
  const crown = a.bedding_thickness_m + d;
  if (below(top, crown)) {
    return `layers: cover stack top ${top.toFixed(3)} m is below the pipe crown ${crown.toFixed(3)} m: pipe not covered`;
  }
  const phi = a.uplift_friction_angle_deg;
  if (phi !== undefined && !(phi > 0 && phi < 90)) {
    return `uplift_friction_angle_deg: must lie between 0 and 90, got ${phi}`;
  }
  const r = a.uplift_roughness;
  // The KP square root needs 1 + r nonnegative, even within roundoff.
  if (r !== undefined && (r < -1 || exceeds(r, 0))) return `uplift_roughness: must lie between -1 and 0, got ${r}`;
  const su = a.uplift_remoulded_shear_strength_n_per_m2;
  const rc = a.uplift_clay_roughness;
  if (rc !== undefined && !(atLeast(rc, 0) && atMost(rc, 1))) {
    return `uplift_clay_roughness: must lie between 0 and 1, got ${rc}`;
  }
  if (su !== undefined) {
    if (phi !== undefined) {
      return 'uplift_remoulded_shear_strength_n_per_m2: give uplift_friction_angle_deg (sand) or '
        + 'uplift_remoulded_shear_strength_n_per_m2 (clay), not both';
    }
    if (!(su > 0)) return `uplift_remoulded_shear_strength_n_per_m2: must be above 0, got ${su}`;
    if (rc === undefined) return 'uplift_clay_roughness: required with uplift_remoulded_shear_strength_n_per_m2';
  }
  if (exceeds(top, a.trench_depth_m)) {
    return `layers: cover stack top ${top.toFixed(3)} m is above the seabed at ${a.trench_depth_m.toFixed(3)} m: `
      + 'a berm is not offered by this tool';
  }
  return null;
}

// uplift_resistance._flb: F110 Eq. (B.8).
const fLowerBound = phi => (phi <= 30.0 ? 0.1 : phi <= 45.0 ? 0.1 + (phi - 30.0) / 30.0 : 0.6);

// uplift_resistance.sand_uplift_factors, in the engine's key order.
function sandUpliftFactors(phi, roughness) {
  const t = Math.tan(phi * Math.PI / 180);
  const flb = fLowerBound(phi);
  const out = {
    k0: { status: 'established', value: (1.0 - Math.sin(phi * Math.PI / 180)) * t, basis: `${F110} App. B.3.3, Eq. (B.5)` },
    lower_bound: { status: 'established', value: flb, basis: `${F110} App. B.3.3, Eq. (B.8)` },
    upper_bound: { status: 'established', value: flb + F_RANGE, basis: `${F110} App. B.3.3, fUB = fLB + 0.38, Eq. (B.10)` },
    schaminee_lower_bound: { status: 'established', value: 1.4 * (t - 0.5),
      basis: `Schaminee et al. (1990), as quoted in ${F110} App. B.3.3, Eq. (B.7)` },
  };
  out.kp = roughness === undefined
    ? { status: 'not established', basis: `${F110} App. B.3.3, Eq. (B.6)`,
      reason: 'no roughness r supplied (Table B-1 uses -1.00 and -0.97)' }
    : { status: 'established', value: t / (Math.sqrt(1.0 + t * t) - t * Math.sqrt(1.0 + roughness)) ** 2,
      roughness, basis: `${F110} App. B.3.3, Eq. (B.6)` };
  out.mean = phi >= 30.0 && phi <= 45.0
    ? { status: 'established', value: flb + F_MEAN_OFFSET, basis: `${F110} App. B.3.3, Eq. (B.9)` }
    : { status: 'not established', basis: `${F110} App. B.3.3, Eq. (B.9)`,
      reason: 'Eq. (B.9) holds for 30 <= phi <= 45 deg only' };
  if (phi > 40.0) {
    out.schaminee_lower_bound.note = 'F110 assesses Eq. (B.7) may give too large values above about 40 deg';
  }
  return out;
}

// uplift_resistance.sand_uplift_resistance: Eq. (B.1) and (B.3) for one f.
function sandUpliftResistance(d, h, g, f) {
  const hc = h + d / 2.0;
  const weight = g * h * d + g * d * d * (0.5 - Math.PI / 8.0);
  const shear = f * g * hc * hc;
  return {
    weight_term_n_per_m: weight,
    shear_term_n_per_m: shear,
    eq_b1_n_per_m: weight + shear,
    eq_b3_n_per_m: (1.0 + f * hc / d) * g * hc * d,
    mobilisation_displacement_m: [MOBILISATION_FRACTION[0] * h, MOBILISATION_FRACTION[1] * h],
    basis: `${F110} App. B.3.2 Eq. (B.1), App. B.3.3 Eq. (B.3)`,
  };
}

// uplift_resistance.sand_uplift_spread: every f model and the spread between them.
function sandUpliftSpread(d, h, g, phi, roughness) {
  const models = {};
  for (const [name, fac] of Object.entries(sandUpliftFactors(phi, roughness))) {
    let entry = { ...fac };
    if (fac.status === 'established') {
      entry = fac.value < 0.0
        ? { ...entry, status: 'not established', reason: 'negative f: the model is outside its range at this angle' }
        : { ...entry, ...sandUpliftResistance(d, h, g, fac.value) };
    }
    models[name] = entry;
  }
  const ok = Object.entries(models).filter(([, v]) => v.status === 'established');
  let gov = ok[0];
  for (const m of ok) if (m[1].eq_b1_n_per_m < gov[1].eq_b1_n_per_m) gov = m;
  const hi = Math.max(...ok.map(([, v]) => v.eq_b1_n_per_m));
  const lo = gov[1].eq_b1_n_per_m;
  return {
    friction_angle_deg: phi,
    source_status: 'Assumed pending verification against F110 App. B.3: equation numbers B.1 to B.10, factor models, '
      + 'roughness range, offsets 0.38 and 0.19, angle limits of 30 and 45 deg, the Schaminee warning above 40 deg '
      + 'and the lower-tail criterion.',
    mobilisation_note: 'The upper endpoint 0.010H is assumed for App. B.3.3. The alternative sand range attributed '
      + 'to Table B-2 is 0.005H to 0.008H.',
    models,
    governing: { model: gov[0], uplift_factor: gov[1].value, eq_b1_n_per_m: lo,
      reason: 'lower-tail f is unfavourable for uplift (F110 App. B.3.3)' },
    max_over_min: hi / lo,
    safety_factor: 'none applied; F110 Sec. 8.3 gamma_UR is not part of this screen',
  };
}

// Python's format(x, 'g'): six significant digits, trailing zeros dropped, exponent form below 1e-4 or from 1e6.
function pyG(x) {
  if (x === 0) return '0';
  const [mant, expo] = x.toExponential(5).split('e');
  const e = Number(expo);
  const trim = m => (m.includes('.') ? m.replace(/0+$/, '').replace(/\.$/, '') : m);
  if (e < -4 || e >= 6) return `${trim(mant)}e${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
  return trim(x.toFixed(Math.max(0, 5 - e)));
}

// uplift_resistance.clay_bearing_factor: F110 Eq. (B.23).
function clayBearingFactor(depth, r) {
  const x = Math.min(depth, 4.5);
  return 2.0 * Math.PI * (1.0 + Math.atan(x) * (1.0 + r) / 3.0);
}

// uplift_resistance.ploughed_clay_uplift: F110 App. B.4.3 and Table B-8, in the engine's key order.
// From the validated stack: finite d, g and su > 0, h >= 0 and r in [0, 1].
function ploughedClayUplift(d, h, g, su, r) {
  const basis = `${F110} App. B.4.3, Eq. (B.22) to (B.24), Table B-8 (ploughing)`;
  const source_status = 'Assumed pending verification against F110: App. B.4.3, Eq. (B.22) to (B.24) and Table B-8. '
    + 'The engine assumes Nc stays constant beyond (H + D/2)/D = 4.5.';
  const ratio = h / d;
  if (!(exceeds(ratio, 1) && below(ratio, 8))) {
    return { status: 'not established', h_over_d: ratio, basis, source_status, reason: 'Table B-8 formulae hold for 1 < H/D < 8' };
  }
  const nc = clayBearingFactor((h + d / 2.0) / d, r);
  const hc = h + d / 2.0;
  const local = {};
  ['low', 'best_estimate', 'high'].forEach((k, i) => { local[k] = CLAY_ETA[i] * nc * su * d; });
  const glob = g * h * d + 2.0 * su * hc;
  const drained = {};
  ['low', 'high'].forEach((k, i) => { drained[k] = g * h * d + CLAY_F[i] * g * hc * hc; });
  const governing = {};
  for (const end of ['low', 'high']) {
    const cands = [['local', local[end]], ['global', glob], ['drained', drained[end]]];
    let best = cands[0];
    for (const c of cands) if (c[1] < best[1]) best = c;
    governing[end] = { model: best[0], n_per_m: best[1] };
  }
  const warnings = [['sur (N/m^2)', su, 2000.0, 20000.0], ["gamma' (N/m^3)", g, 5500.0, 8500.0]]
    .filter(([, v, lo, hi]) => below(v, lo) || exceeds(v, hi))
    .map(([label, v, lo, hi]) => `${label} ${pyG(v)} is outside the Table B-8 range [${pyG(lo)}, ${pyG(hi)}]`);
  return {
    status: 'established', h_over_d: ratio, roughness: r,
    bearing_factor_nc: nc, eta: [...CLAY_ETA], drained_f: [...CLAY_F],
    local_n_per_m: local, global_n_per_m: glob, drained_n_per_m: drained,
    governing,
    max_over_min: governing.high.n_per_m / governing.low.n_per_m,
    mobilisation_displacement_m: [0.2 * d, 0.4 * d],
    warnings, basis, source_status,
    global_basis: "The simplified Table B-8 model omits the gamma' D^2 (1/2 - pi/8) term attributed to Eq. (B.24).",
    safety_factor: 'none applied; F110 Sec. 8.3 gamma_UR is not part of this screen',
  };
}

// Both fresh calculations and saved reports use this geometry. Accept only a
// complete cover-screen input in the SI domain checked by crossCheck.
function coverGeometry(a) {
  const invalid = crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);
  const zCentre = a.bedding_thickness_m + a.pipe_outer_diameter_m / 2;
  // The upper layer owns an interface. Uplift needs the base strictly below
  // that same interface (digitalmodel _one_layer, absolute floor in metres).
  const interfaceTolerance = Math.max(INTERFACE_TOL_M, LIMIT_REL_TOL * zCentre);
  const radius = a.pipe_outer_diameter_m / 2;
  let z = a.bedding_thickness_m;
  let rawTop = z;
  let springline = null;
  const parsed = a.layers.map((l) => {
    const bottom = z;
    rawTop += l.thickness_m;
    z = Math.abs(rawTop - zCentre) <= interfaceTolerance ? zCentre : rawTop;
    const above = z > zCentre;
    const inPipe = circleArea(radius, bottom - zCentre, z - zCentre);
    if (above && springline === null) springline = l;
    return [l.name, l.material, bottom, z, l.submerged_unit_weight_n_per_m3, inPipe];
  });
  return { zCentre, interfaceTolerance, parsed, zTop: z, springline };
}

// Same domain as crossCheck, including for direct calls outside the MCP handler.
function compute(a) {
  const { zCentre, interfaceTolerance, parsed, zTop, springline } = coverGeometry(a);
  const d = a.pipe_outer_diameter_m;
  const wSub = a.pipe_submerged_weight_n_per_m;
  const depth = a.trench_depth_m;
  const width = a.trench_bottom_width_m;
  const slope = a.trench_side_slope_h_per_v;
  const bedding = a.bedding_thickness_m;
  const rhoW = RHO_W;
  const radius = d / 2.0;
  const zCrown = bedding + d;
  const gammaW = rhoW * G;

  const quantities = [
    { item: 'trench', volume_per_km_m3: trenchArea(width, slope, 0.0, depth) * LENGTH },
    { item: 'bedding', volume_per_km_m3: trenchArea(width, slope, 0.0, bedding) * LENGTH },
    { item: 'pipe', volume_per_km_m3: Math.PI * radius * radius * LENGTH },
  ];
  let overburden = 0.0;
  let displacedWeight = 0;
  let mixedDensity = false;
  let warnings = [];
  for (const [name, material, lo0, hi0, gamma, inPipe] of parsed) {
    displacedWeight += gamma * inPipe;
    if (inPipe > 0 && gamma !== parsed[0][4]) mixedDensity = true;
    const area = trenchArea(width, slope, lo0, hi0) - inPipe;
    quantities.push({ item: name, volume_per_km_m3: area * LENGTH });
    const lo = Math.max(lo0, zCentre);
    const hi = hi0;
    if (hi > lo) overburden += gamma * (d * (hi - lo) - circleArea(radius, lo - zCentre, hi - zCentre));
    if (FINE.includes(material) && hi0 > zCentre) {
      warnings.push(`layer ${pyRepr(name)} is ${material}: its uplift and liquefaction behaviour differ `
        + 'from sand and are not established in this screen');
    }
  }
  quantities.push({ item: 'open trench', volume_per_km_m3: trenchArea(width, slope, Math.min(zTop, depth), depth) * LENGTH });

  const berm = { status: 'none', height_m: 0.0 };

  // A flush stack accepted within roundoff has no negative cover.
  const cover = Math.max(0, zTop - zCrown);
  if (below(cover, d)) {
    warnings.unshift(`cover over the crown ${cover.toFixed(3)} m is thinner than the pipe diameter ${d.toFixed(3)} m`);
  }

  const waterUtil = F109_GAMMA_W / a.pipe_specific_gravity;
  const inWater = { safety_factor: F109_GAMMA_W, utilisation: waterUtil,
    status: atMost(waterUtil, 1) ? 'pass' : 'fail', basis: `${F109} Sec. 3.2, Eq. (3.1) (assumed)`,
    source_status: 'The water factor of 1.1 is assumed pending verification of F109 Sec. 3.2, Eq. (3.1).' };

  const soilBasis = mixedDensity
    ? `Displaced-area weighting is a website extension to digitalmodel. ${LAYERED_SOIL}`
    : `${F109} Sec. 3.3 (assumed)`;
  const sinking = { status: 'not established', basis: soilBasis,
    source_status: 'The sinking exemption for a lighter pipe is assumed pending verification of F109 Sec. 3.3.',
    reason: 'sinking in liquefied backfill needs a bearing check of the liquefied layer, which this screen '
      + 'does not make' };
  let liquefied;
  if (springline === null) {
    liquefied = { status: 'not established',
      reason: 'the springline lies in the bedding, whose unit weight is not an input' };
    sinking.reason = 'the springline lies in the bedding, whose unit weight is not an input';
  } else {
    const gammaSoil = mixedDensity ? displacedWeight / (Math.PI * radius ** 2) : parsed[0][4];
    const sgSoil = (gammaSoil + gammaW) / gammaW;
    const ratio = a.pipe_specific_gravity / sgSoil;
    liquefied = { layer: springline.name, soil_specific_gravity: sgSoil, ratio, f109_minimum_ratio: 1.0,
      f109_status: atLeast(ratio, 1) ? 'pass' : 'fail', basis: soilBasis,
      source_status: 'The minimum ratio of 1.00 is assumed pending verification of F109 Sec. 3.3.' };
    sinking.soil_specific_gravity = sgSoil;
    if (below(a.pipe_specific_gravity, sgSoil)) {
      sinking.status = 'pass';
      sinking.reason = mixedDensity
        ? 'pipe lighter than the displaced saturated backfill'
        : 'pipe lighter than the saturated springline layer: no further sinking analysis is required';
    }
    const sf = a.flotation_safety_factor;
    liquefied = sf === undefined
      ? { ...liquefied, status: 'not established', reason: 'no flotation safety factor supplied' }
      : { ...liquefied, required_ratio: sf, status: atLeast(ratio, sf) ? 'pass' : 'fail' };
  }

  // The SG input and the SG implied by the submerged weight may differ by the 1% rounding allowance. A verdict that
  // changes between the two values belongs to neither content case, so it is withheld.
  const sgWeight = 1 + wSub / (gammaW * Math.PI * radius * radius);
  const withhold = 'pipe_specific_gravity and the SG implied by pipe_submerged_weight_n_per_m '
    + `(${sgWeight.toFixed(6)}) give different verdicts for this check; give both for the same content case`;
  if (atMost(F109_GAMMA_W / sgWeight, 1) !== (inWater.status === 'pass')) {
    Object.assign(inWater, { status: 'not established', implied_specific_gravity: sgWeight, reason: withhold });
  }
  if (liquefied.ratio !== undefined) {
    const ratioW = sgWeight / liquefied.soil_specific_gravity;
    let split = false;
    if (atLeast(ratioW, 1) !== (liquefied.f109_status === 'pass')) { liquefied.f109_status = 'not established'; split = true; }
    if (liquefied.required_ratio !== undefined && atLeast(ratioW, liquefied.required_ratio) !== (liquefied.status === 'pass')) {
      liquefied.status = 'not established';
      split = true;
    }
    if (split) Object.assign(liquefied, { implied_specific_gravity: sgWeight, reason: withhold });
    if (below(sgWeight, sinking.soil_specific_gravity) !== (sinking.status === 'pass')) {
      Object.assign(sinking, { status: 'not established', implied_specific_gravity: sgWeight, reason: withhold });
    }
  }

  // The berm is always none here, so the engine's berm condition drops out.
  const top = parsed[parsed.length - 1];
  let uplift;
  const clay = a.uplift_remoulded_shear_strength_n_per_m2 !== undefined;
  // Unlike flotation, uplift requires material strictly below the springline.
  // Match cover_screen._one_layer for interfaces rounded by layer addition.
  const spansSpringline = zCentre - top[2] > interfaceTolerance;
  if (clay && spansSpringline && top[1] === 'clay') {
    uplift = { ...ploughedClayUplift(d, cover, top[4], a.uplift_remoulded_shear_strength_n_per_m2,
      a.uplift_clay_roughness), layer: top[0] };
    if (uplift.status === 'established') {
      const head = `layer ${pyRepr(top[0])} is clay:`;
      warnings = warnings.map(w => (w.startsWith(head)
        ? `${head} its liquefaction behaviour differs from sand and is not established in this screen; its uplift `
          + 'uses the assumed DNV-RP-F110 Table B-8 ploughed-clay value'
        : w));
    }
  } else if (clay) {
    uplift = { status: 'not established',
      reason: 'the DNV-RP-F110 Table B-8 ploughed-clay model is applied to one clay layer from below the springline '
        + 'to the top of the cover, without a berm' };
  } else if (a.uplift_friction_angle_deg === undefined) {
    uplift = { status: 'not established',
      reason: 'no uplift_friction_angle_deg supplied; the overburden is the zero-shear term only '
        + '(DNV-RP-F110, October 2007, App. B.3)' };
  } else if (!spansSpringline || top[1] !== 'sand') {
    uplift = { status: 'not established',
      reason: 'the DNV-RP-F110 App. B.3 sand model is applied to one sand layer from below the springline to the '
        + 'top of the cover, without a berm; layered covers are not established' };
  } else {
    uplift = { ...sandUpliftSpread(d, cover, top[4], a.uplift_friction_angle_deg, a.uplift_roughness),
      status: 'established', layer: top[0] };
  }

  // Local clay failure can mobilise less than the block weight. Never add uplift to the block.
  const required = a.required_download_n_per_m;
  let download;
  if (clay && uplift.status !== 'established') {
    download = { status: 'not established', reason: uplift.reason };
    if (required !== undefined) download.required_n_per_m = required;
  } else {
    const resistance = uplift.status === 'established'
      ? (clay ? uplift.governing.low.n_per_m : uplift.governing.eq_b1_n_per_m)
      : overburden;
    const available = wSub + Math.min(overburden, resistance);
    download = required === undefined
      ? { available_n_per_m: available, status: 'not established', reason: 'no required download supplied' }
      : { available_n_per_m: available, required_n_per_m: required, margin_n_per_m: available - required,
        status: atLeast(available, required) ? 'pass' : 'fail' };
    if (resistance < overburden) {
      download.basis = 'The download cap is a website extension to digitalmodel. '
        + 'The governing uplift resistance limits the block weight credited to the pipe.';
    }
  }

  return {
    result: {
      cover_over_crown_m: cover,
      overburden_block_n_per_m: overburden,
      quantities_per_km: quantities,
      berm,
      liquefied_backfill: liquefied,
      vertical_stability_in_water: inWater,
      sinking,
      uplift_shear_resistance: uplift,
      download,
    },
    method: 'Quantities use the nominal trapezoidal trench and cover stack per km. Overburden is the weight of '
      + 'the vertical soil block of pipe width above the springline. The DNV-RP-F109 clause attributions are '
      + 'assumed. Flotation in water uses F109 Sec. 3.2, Eq. (3.1), gamma_W / s_g <= 1.00 with gamma_W = 1.1. '
      + `${WEBSITE_EXTENSIONS} In liquefied backfill, the screen weights saturated soil SG by the pipe area `
      + 'displaced in each layer. It compares pipe SG divided by soil SG with both the requested flotation factor '
      + 'and the F109 Sec. 3.3 minimum of 1.00. Sinking passes when pipe SG is below soil SG and is otherwise '
      + 'not established. A water, soil flotation or sinking verdict that changes between the supplied SG and the '
      + 'SG implied by submerged weight is not established. Available download is submerged pipe weight plus '
      + 'block overburden capped at the lower '
      + 'governing uplift resistance when established. With clay strength supplied, download requires an applicable clay model. '
      + 'With a friction angle, sand uplift resistance, Eq. (B.1) and (B.3), for every '
      + 'uplift factor model (Eq. (B.5) to (B.10)), the lowest governing, for one sand layer from below the '
      + 'springline to the top of the cover; with a remoulded shear strength and a roughness, the '
      + 'ploughed clay uplift resistance (local Eq. (B.22) with Nc by Eq. (B.23), global and drained '
      + 'models, the lowest governing) for one clay layer, 1 < H/D < 8; no gamma_UR factor is applied. '
      + 'F110 clause and table attributions for both models are assumed pending verification.',
    references: [
      'Trapezoidal trench and circular segment areas, closed form',
      'Archimedes: specific gravity of saturated soil (gamma\' + rho_w g)/(rho_w g)',
      'DNV-RP-F109 (October 2010), On-Bottom Stability Design of Submarine Pipelines. '
        + 'The water factor of 1.1 (Sec. 3.2, Eq. (3.1)), minimum soil ratio of 1.00 '
        + 'and sinking exemption (Sec. 3.3) are assumed pending verification.',
      'DNV-RP-F110 (October 2007), assumed attributions pending verification: App. B.3 sand uplift, '
        + 'Eq. (B.1), (B.3) and (B.5) to (B.10), and App. B.4.3 ploughed clay, Eq. (B.22), (B.23) and Table B-8',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'subsea.pipeline.cover_screen.buried_pipe_cover_screen',
      note: 'For vertical stability (#7785), digitalmodel uses the saturated springline layer, with assumed '
        + 'DNV-RP-F109 (October 2010) Sec. 3.2 and 3.3 attributions. It adds the full '
        + `block weight to submerged pipe weight for download. ${WEBSITE_EXTENSIONS} The engine supplies the sand `
        + 'and ploughed clay uplift models (subsea.pipeline.uplift_resistance.sand_uplift_spread, #7808 and '
        + 'ploughed_clay_uplift, #8116) with assumed DNV-RP-F110 (October 2007) App. B.3 and B.4.3 attributions.',
    }],
    assumptions: [
      `seawater density ${rhoW} kg/m^3, g = ${G} m/s^2`,
      'quantities are an estimate from the nominal trapezoidal trench',
      'overburden: vertical block of pipe width above the springline',
      'Submerged weight is (SG - 1) times displaced seawater weight for one content case. The tolerance is the '
        + 'larger of 1% of that submerged weight and the weight equivalent of ±0.005 SG, and pipe SG must also be '
        + 'within 1% of 1 + submerged weight divided by water buoyancy. Maximum content density for sinking and '
        + 'minimum for flotation are assumed for F109 Sec. 3.3. A water, soil flotation or sinking verdict that '
        + 'differs between the two SG values is not established.',
    ],
    validity_range: [
      'Sea water is 1025 kg/m3, the default of the engine; the required download is in N/m. The cover stack must '
        + 'stay inside the trench: the berm option of the engine is not offered.',
      'A screen of a nominal cross-section: as-built profiles, over-dig and settlement are not represented.',
      'The sand uplift resistance is for one sand layer from below the springline to the top of the '
        + 'cover; the values are characteristic, without the F110 Sec. 8.3 gamma_UR factor, and the download '
        + 'check keeps the zero-shear overburden.',
      'The ploughed clay uplift resistance is for one clay layer from below the springline to the '
        + 'top of the cover and 1 < H/D < 8; Nc is held at its value at (H + D/2)/D = 4.5 above that depth (an '
        + 'assumption of the engine); sur outside 2 to 20 kN/m2 and gamma\' outside 5.5 to 8.5 kN/m3 are warned.',
      'Not established: uplift in jetted or intact clay, rock and layered covers, the DNV-RP-F114 comparison, the '
        + 'sinking depth (bearing check) of a pipe heavier than the liquefied layer and a calculated required '
        + 'download (digitalmodel #7717).',
      'The caller supplies the flotation factor and required download. The water factor, soil minimum and '
        + 'sinking exemption are assumed pending verification of DNV-RP-F109 (October 2010) Sec. 3.2 and 3.3.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'submerged_unit_weight_n_per_m3', unit: 'N/m3', low: 4000, high: 16000,
    value: args => args.layers.map(l => l.submerged_unit_weight_n_per_m3),
    // Use the same validated SI stack and circle slices as compute. The
    // field is a declared verdict path. A saved result cannot select layers.
    valuesForVerdict: (args, _result, field) => {
      const { parsed, zCentre } = coverGeometry(args);
      if (field === 'vertical_stability_in_water.status') return [];
      return parsed.filter(([, , , top, , inPipe]) => field === 'download.status' ? top > zCentre : inPipe > 0)
        .map(layer => layer[4]);
    },
    basis: 'assumed screening range for submerged fill, about 4 to 16 kN/m3',
    hint: 'A value in kN/m3 must be multiplied by 1,000.',
  },
];

// Geometry of digitalmodel #7717 with submerged weight for SG 2.2, a factor and a demand.
const EXAMPLE = {
  pipe_outer_diameter_m: 0.5,
  pipe_submerged_weight_n_per_m: 2368.4,
  pipe_specific_gravity: 2.2,
  trench_depth_m: 2.0,
  trench_bottom_width_m: 1.0,
  trench_side_slope_h_per_v: 1.5,
  bedding_thickness_m: 0.2,
  layers: [
    { name: 'sand backfill', material: 'sand', thickness_m: 0.8, submerged_unit_weight_n_per_m3: 9000 },
    { name: 'rock cover', material: 'rock', thickness_m: 1.0, submerged_unit_weight_n_per_m3: 11000 },
  ],
  flotation_safety_factor: 1.0,
  required_download_n_per_m: 6000,
};

module.exports = {
  name: 'buried_pipe_cover_screen',
  title: 'Buried pipe cover screen',
  description: 'Pipe cover: quantities, liquefied-backfill flotation, F109 stability, F110 uplift, download margin.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  verdicts: [
    { field: 'liquefied_backfill.status', pass: 'pass', fail: 'fail' },
    { field: 'liquefied_backfill.f109_status', pass: 'pass', fail: 'fail' },
    { field: 'vertical_stability_in_water.status', pass: 'pass', fail: 'fail' },
    { field: 'sinking.status', pass: 'pass' },
    { field: 'download.status', pass: 'pass', fail: 'fail' },
  ],
  editionBasis: EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.subsea.pipeline.cover_screen.buried_pipe_cover_screen'],
  source: 'mcp-server/tools/buried-pipe-cover-screen.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand calculations of the golden cases (the website golden fixture buried_pipe_cover_screen.json), compared with digitalmodel '
        + 'subsea.pipeline.cover_screen.buried_pipe_cover_screen in parity. Worked again in this batch for the tool example (D 0.5 m, '
        + '0.3 m sand at 9000 N/m3 and 1.0 m rock at 11000 N/m3): overburden 9000 x 0.3 x 0.5 + 9000 x 0.25 x (1/2 - pi/8) + 11000 x 1.0 x 0.5 '
        + '= 7091.43 N/m, trench 1000 x (2.0 + 1.5 x 4.0) = 8000 m3/km, saturated sand SG 1.895 and flotation ratio 2.2 / 1.895 = 1.161; '
        + 'the 35 deg sand case with f = 0.1 + 5/30: 11857.4 N/m. The DNV-RP-F110 equation attributions are assumed, not verified; no published '
        + 'worked example has been compared.',
    },
    known_limits: [
      'Nominal trapezoidal trench: over-dig, as-built profiles and settlement are not represented.',
      'Uplift resistance is characteristic, without the F110 Sec. 8.3 factor; governing uplift resistance can reduce the block weight credited for download.',
      'One sand or one ploughed clay layer for the uplift term: jetted or intact clay, rock and layered covers are not established.',
      'Sinking depth of a pipe heavier than the liquefied layer is not calculated; the required download is the caller\'s input.',
    ],
  },
  catalog: {
    label: { text: 'buried pipe cover', intro: 'screen the trench and cover over a buried pipeline' },
    page: {
      summary: 'Screen of the cover over a buried pipeline: trench, bedding and cover quantities per km, the '
        + 'overburden of the soil block over the pipe, flotation in water, flotation and sinking in liquefied '
        + 'backfill using the displaced soil weight (DNV-RP-F109, October 2010, Sec. 3.2 and 3.3 assumed), and '
        + 'the available download against a demand the user '
        + 'gives. Given a friction angle, it adds the uplift resistance of one '
        + 'sand cover layer for every uplift factor model and the spread between them; given a remoulded shear strength, '
        + 'the uplift resistance of one ploughed clay layer. F110 attributions are assumed pending verification. '
        + 'Uplift in jetted or intact clay, '
        + 'rock and layered covers and the sinking depth of a pipe heavier than the liquefied layer are not established.',
      basis: `Closed-form trench geometry and Archimedes. ${WEBSITE_EXTENSIONS} The DNV-RP-F109 (October 2010) water factor, soil minimum `
        + 'and sinking exemption and DNV-RP-F110 (October 2007) App. B.3 and B.4.3 attributions in digitalmodel '
        + 'are assumed pending verification. '
        + 'The required download is a caller input. Its assumed attribution to DNV-RP-F110 (2007) Sec. 8.3 is unverified.',
      example: 'A 0.5 m pipe of 2368.4 N/m submerged weight and seawater-relative specific gravity 2.2 '
        + 'lies on 0.2 m of bedding in a 2 m deep trench, 1 m wide at the bottom with 1.5:1 side slopes, '
        + 'under 0.8 m of sand at 9000 N/m³ and 1 m of rock at 11000 N/m³ (submerged unit weights). '
        + 'Give the quantities per km, overburden, flotation against a ratio of 1.0 and download margin against 6 kN/m.',
    },
  },
};
