'use strict';

// Buried pipe cover screen: trench and cover quantities, overburden of the vertical block, flotation in liquefied
// backfill and the available download against a demand the caller supplies in N/m.
// Port of digitalmodel.subsea.pipeline.cover_screen.buried_pipe_cover_screen (issue digitalmodel #7717), in the same
// order of arithmetic and with the same refusals. Heights are measured up from the trench bottom; layers are listed
// bottom-up from the top of the bedding.
//   trench area between heights a and b: w (b - a) + s (b^2 - a^2)
//   block overburden: sum over layers above the springline of gamma' (D h - pipe area in the slice)
//   liquefied backfill: SG_pipe / SG_soil, SG_soil = (gamma' + rho_w g)/(rho_w g) of the layer at the springline
//   flotation in water (DNV-RP-F109, Oct 2010, Sec. 3.2, Eq. 3.1): 1.1 / SG_pipe <= 1.00
//   sinking (F109 Sec. 3.3): pass when SG_pipe < SG_soil, otherwise not established
//   available download: pipe submerged weight + block overburden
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
//   jetted clay uplift resistance (F110 App. B.4.3 and B.4.6, Table B-8 jetting row), port of
//   uplift_resistance.jetted_clay_uplift through uplift_jetted_clay (digitalmodel #8359), alone and only for one clay layer
//   from below the springline to the top of the cover, for 1 < H/D < 8:
//     H' = min(sqrt(k_gamma Cv t), Ht) (B.31), tc = Ht^2 / (k_gamma Cv) (B.32), k_gamma 2 unless given;
//     Hcons = max([1 - K0 tan(phi) (Ht - D/2) / B] H', 0), K0 = 1 - sin(phi) (B.33);
//     Rlocal = eta Nc (su/s'v) g Hcons D, Rglobal = g Hcons (D + (su/s'v) Hcons), R = min; eta 0.55 and 0.80, su/s'v 0.22
//     and 0.26 (low end with the low pair, high end with the high pair)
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
// digitalmodel main holding buried_pipe_cover_screen after digitalmodel #8359 (F110 Table B-8 jetted clay uplift).
const DIGITALMODEL_REVISION = 'e1df6a02497d9c616d683e665bc7aff8b3f8d931';
// cover_screen.F109 and F109_GAMMA_W: edition label and the Sec. 3.2 water flotation factor.
const F109 = 'DNV-RP-F109 (October 2010)';
const F109_GAMMA_W = 1.1;
// uplift_resistance.F110, F_RANGE, F_MEAN_OFFSET and MOBILISATION_FRACTION.
const F110 = 'DNV-RP-F110 (October 2007)';
const F_RANGE = 0.38;
const F_MEAN_OFFSET = 0.19;
const MOBILISATION_FRACTION = [0.005, 0.010];
// uplift_resistance.CLAY_ETA (low, best estimate, high) and CLAY_F: F110 Table B-8 (ploughing) ranges.
const CLAY_ETA = [0.55, 0.65, 0.80];
const CLAY_F = [0.25, 0.40];
// uplift_resistance.JETTED_ETA and JETTED_SU_RATIO: F110 Table B-8 (jetting) ranges, low and high.
const JETTED_ETA = [0.55, 0.80];
const JETTED_SU_RATIO = [0.22, 0.26];
// cover_screen.JETTED_CLAY_KEYS and JETTED_CLAY_OPTIONAL.
const JETTED_CLAY_KEYS = ['roughness', 'trench_width_m', 'fluidised_height_m', 'consolidation_coefficient_m2_per_year',
  'time_years', 'wall_friction_angle_deg'];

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
    uplift_jetted_clay: {
      type: 'object',
      additionalProperties: false,
      required: JETTED_CLAY_KEYS,
      properties: {
        roughness: { type: 'number', description: '[-]' },
        trench_width_m: { type: 'number', description: '[m]' },
        fluidised_height_m: { type: 'number', description: '[m]' },
        consolidation_coefficient_m2_per_year: { type: 'number', description: '[m2/yr]' },
        time_years: { type: 'number', description: '[yr]' },
        wall_friction_angle_deg: { type: 'number', description: '[deg]' },
        k_gamma: { type: 'number', description: '[-]' },
      },
    },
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

// True when the layer at the springline is the top layer of the cover and is clay (no berm is offered here).
function oneClayLayer(a) {
  const zCentre = a.bedding_thickness_m + a.pipe_outer_diameter_m / 2.0;
  let z = a.bedding_thickness_m;
  let at = -1;
  a.layers.forEach((l, i) => {
    if (z <= zCentre && zCentre < z + l.thickness_m) at = i;
    z += l.thickness_m;
  });
  return at === a.layers.length - 1 && a.layers[at].material === 'clay';
}

// The refusals of the engine that the schema cannot express: they depend on two or more inputs.
function crossCheck(a) {
  const zero = POSITIVE.filter(k => a[k] !== undefined && !(a[k] > 0));
  if (zero.length) return `${zero[0]}: must be above 0`;
  const negative = NON_NEGATIVE.filter(k => a[k] !== undefined && !(a[k] >= 0));
  if (negative.length) return `${negative[0]}: must be at least 0`;
  if (!(a.layers.length >= 1 && a.layers.length <= MAX_LAYERS)) return `layers: must hold 1 to ${MAX_LAYERS} layers`;
  const thin = a.layers.flatMap((l, i) => LAYER_POSITIVE.filter(k => !(l[k] > 0)).map(k => `layers.${i}.${k}`));
  if (thin.length) return `${thin[0]}: must be above 0`;
  const long = a.layers.findIndex(l => l.name.length > 40);
  if (long >= 0) return `layers.${long}.name: must have at most 40 characters`;
  const d = a.pipe_outer_diameter_m;
  if (a.trench_bottom_width_m < d) {
    return `trench_bottom_width_m: ${a.trench_bottom_width_m} m is narrower than the pipe ${d} m`;
  }
  const seen = new Set(RESERVED);
  for (const [i, layer] of a.layers.entries()) {
    if (seen.has(layer.name)) return `layers.${i}.name: ${pyRepr(layer.name)} is repeated or reserved`;
    seen.add(layer.name);
  }
  const top = stackTop(a);
  const crown = a.bedding_thickness_m + d;
  if (top < crown) {
    return `layers: cover stack top ${top.toFixed(3)} m is below the pipe crown ${crown.toFixed(3)} m: pipe not covered`;
  }
  const jet = a.uplift_jetted_clay;
  if (jet !== undefined) {
    if (a.uplift_remoulded_shear_strength_n_per_m2 !== undefined || a.uplift_friction_angle_deg !== undefined) {
      return 'uplift_jetted_clay: give uplift_jetted_clay alone: not with uplift_friction_angle_deg or '
        + 'uplift_remoulded_shear_strength_n_per_m2';
    }
    // The engine checks the jetting inputs only where it applies the model: one clay layer to the top of the cover.
    if (oneClayLayer(a)) {
      if (!(jet.roughness >= 0 && jet.roughness <= 1)) return `uplift_jetted_clay.roughness: must lie between 0 and 1, got ${jet.roughness}`;
      for (const k of ['trench_width_m', 'fluidised_height_m', 'consolidation_coefficient_m2_per_year', 'k_gamma']) {
        if (jet[k] !== undefined && !(jet[k] > 0)) return `uplift_jetted_clay.${k}: must be above 0, got ${jet[k]}`;
      }
      if (!(jet.time_years >= 0)) return `uplift_jetted_clay.time_years: must be at least 0, got ${jet.time_years}`;
      const w = jet.wall_friction_angle_deg;
      if (!(w > 0 && w < 90)) return `uplift_jetted_clay.wall_friction_angle_deg: must lie between 0 and 90, got ${w}`;
    }
  }
  const phi = a.uplift_friction_angle_deg;
  if (phi !== undefined && !(phi > 0 && phi < 90)) {
    return `uplift_friction_angle_deg: must lie between 0 and 90, got ${phi}`;
  }
  const r = a.uplift_roughness;
  if (r !== undefined && !(r >= -1 && r <= 0)) return `uplift_roughness: must lie between -1 and 0, got ${r}`;
  const su = a.uplift_remoulded_shear_strength_n_per_m2;
  if (su !== undefined) {
    if (phi !== undefined) {
      return 'uplift_remoulded_shear_strength_n_per_m2: give uplift_friction_angle_deg (sand) or '
        + 'uplift_remoulded_shear_strength_n_per_m2 (clay), not both';
    }
    if (!(su > 0)) return `uplift_remoulded_shear_strength_n_per_m2: must be above 0, got ${su}`;
    const rc = a.uplift_clay_roughness;
    if (rc === undefined) return 'uplift_clay_roughness: required with uplift_remoulded_shear_strength_n_per_m2';
    if (!(rc >= 0 && rc <= 1)) return `uplift_clay_roughness: must lie between 0 and 1, got ${rc}`;
  }
  if (top > a.trench_depth_m + 1e-12) {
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

// math.isclose(a, b, rel_tol=1e-9) with abs_tol 0.
const isClose = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y));

// uplift_resistance.clay_bearing_factor: F110 Eq. (B.23).
function clayBearingFactor(depth, r) {
  const x = Math.min(depth, 4.5);
  return 2.0 * Math.PI * (1.0 + Math.atan(x) * (1.0 + r) / 3.0);
}

// uplift_resistance.ploughed_clay_uplift: F110 App. B.4.3 and Table B-8, in the engine's key order.
function ploughedClayUplift(d, h, g, su, r) {
  const basis = `${F110} App. B.4.3, Eq. (B.22) to (B.24), Table B-8 (ploughing)`;
  const ratio = h / d;
  if ([1.0, 8.0].some(edge => isClose(ratio, edge)) || !(ratio > 1.0 && ratio < 8.0)) {
    return { status: 'not established', h_over_d: ratio, basis, reason: 'Table B-8 formulae hold for 1 < H/D < 8' };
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
    .filter(([, v, lo, hi]) => !((lo <= v && v <= hi) || isClose(v, lo) || isClose(v, hi)))
    .map(([label, v, lo, hi]) => `${label} ${pyG(v)} is outside the Table B-8 range [${pyG(lo)}, ${pyG(hi)}]`);
  return {
    status: 'established', h_over_d: ratio, roughness: r,
    bearing_factor_nc: nc, eta: [...CLAY_ETA], drained_f: [...CLAY_F],
    local_n_per_m: local, global_n_per_m: glob, drained_n_per_m: drained,
    governing,
    max_over_min: governing.high.n_per_m / governing.low.n_per_m,
    mobilisation_displacement_m: [0.2 * d, 0.4 * d],
    warnings, basis,
    safety_factor: 'none applied; F110 Sec. 8.3 gamma_UR is not part of this screen',
  };
}

// uplift_resistance.jetted_clay_uplift: F110 App. B.4.3 and B.4.6, Table B-8 (jetting), in the engine's key order.
function jettedClayUplift(d, h, g, jet) {
  const r = jet.roughness;
  const b = jet.trench_width_m;
  const ht = jet.fluidised_height_m;
  const cv = jet.consolidation_coefficient_m2_per_year;
  const t = jet.time_years;
  const kg = jet.k_gamma === undefined ? 2.0 : jet.k_gamma;
  const basis = `${F110} App. B.4.3 and B.4.6, Eq. (B.23), (B.31) to (B.33), Table B-8 (jetting)`;
  const ratio = h / d;
  if ([1.0, 8.0].some(edge => isClose(ratio, edge)) || !(ratio > 1.0 && ratio < 8.0)) {
    return { status: 'not established', h_over_d: ratio, basis, reason: 'Table B-8 formulae hold for 1 < H/D < 8' };
  }
  const tc = ht * ht / (kg * cv);
  const hPrime = Math.min(Math.sqrt(kg * cv * t), ht);
  const phi = jet.wall_friction_angle_deg * Math.PI / 180;
  const k0 = 1.0 - Math.sin(phi);
  const wallFactor = 1.0 - k0 * Math.tan(phi) * (ht - d / 2.0) / b;
  const hcons = Math.max(wallFactor * hPrime, 0.0);
  const nc = clayBearingFactor((h + d / 2.0) / d, r);
  const local = {};
  const glob = {};
  const governing = {};
  ['low', 'high'].forEach((end, i) => {
    local[end] = JETTED_ETA[i] * nc * JETTED_SU_RATIO[i] * g * hcons * d;
    glob[end] = g * hcons * (d + JETTED_SU_RATIO[i] * hcons);
    governing[end] = { model: local[end] <= glob[end] ? 'local' : 'global', n_per_m: Math.min(local[end], glob[end]) };
  });
  const warnings = [];
  if (!((g >= 4000.0 && g <= 8000.0) || isClose(g, 4000.0) || isClose(g, 8000.0))) {
    warnings.push(`gamma' (N/m^3) ${pyG(g)} is outside the Table B-8 range [4000, 8000]`);
  }
  if (ht < h + d / 2.0) {
    warnings.push('fluidised height is less than the depth to the pipe centre: Table B-8 assumes jetted clay around '
      + 'and above the pipe');
  }
  return {
    status: 'established', h_over_d: ratio, roughness: r,
    consolidation_time_years: tc, consolidation_complete: t >= tc,
    consolidated_height_m: hPrime, wall_factor: wallFactor,
    consolidation_stress_height_m: hcons, bearing_factor_nc: nc,
    eta: [...JETTED_ETA], su_over_sigma_v: [...JETTED_SU_RATIO],
    local_n_per_m: local, global_n_per_m: glob, governing,
    mobilisation_displacement_m: [0.03 * d, 0.07 * d],
    hcons_condition: 'Eq. (B.33) applies for K0 s\'v tan(phi) < alpha su of the intact wall clay; this condition is '
      + 'not checked here',
    warnings, basis,
    safety_factor: 'none applied; F110 Sec. 8.3 gamma_UR is not part of this screen',
  };
}

function compute(a) {
  const d = a.pipe_outer_diameter_m;
  const wSub = a.pipe_submerged_weight_n_per_m;
  const depth = a.trench_depth_m;
  const width = a.trench_bottom_width_m;
  const slope = a.trench_side_slope_h_per_v;
  const bedding = a.bedding_thickness_m;
  const rhoW = RHO_W;
  const radius = d / 2.0;
  const zCentre = bedding + radius;
  const zCrown = bedding + d;
  const gammaW = rhoW * G;

  let z = bedding;
  const parsed = a.layers.map((l) => {
    const row = [l.name, l.material, z, z + l.thickness_m, l.submerged_unit_weight_n_per_m3];
    z += l.thickness_m;
    return row;
  });
  const zTop = z;

  const quantities = [
    { item: 'trench', volume_per_km_m3: trenchArea(width, slope, 0.0, depth) * LENGTH },
    { item: 'bedding', volume_per_km_m3: trenchArea(width, slope, 0.0, bedding) * LENGTH },
    { item: 'pipe', volume_per_km_m3: Math.PI * radius * radius * LENGTH },
  ];
  let overburden = 0.0;
  let springline = null;
  let warnings = [];
  for (const [name, material, lo0, hi0, gamma] of parsed) {
    const inPipe = circleArea(radius, lo0 - zCentre, hi0 - zCentre);
    const area = trenchArea(width, slope, lo0, hi0) - inPipe;
    quantities.push({ item: name, volume_per_km_m3: area * LENGTH });
    const lo = Math.max(lo0, zCentre);
    const hi = hi0;
    if (hi > lo) overburden += gamma * (d * (hi - lo) - circleArea(radius, lo - zCentre, hi - zCentre));
    if (lo0 <= zCentre && zCentre < hi0) springline = [name, gamma];
    if (FINE.includes(material) && hi0 > zCentre) {
      warnings.push(`layer ${pyRepr(name)} is ${material}: its uplift and liquefaction behaviour differ `
        + 'from sand and are not established in this screen');
    }
  }
  quantities.push({ item: 'open trench', volume_per_km_m3: trenchArea(width, slope, Math.min(zTop, depth), depth) * LENGTH });

  const berm = { status: 'none', height_m: 0.0 };

  const cover = zTop - zCrown;
  if (cover < d) {
    warnings.unshift(`cover over the crown ${cover.toFixed(3)} m is thinner than the pipe diameter ${d.toFixed(3)} m`);
  }

  const waterUtil = F109_GAMMA_W / a.pipe_specific_gravity;
  const inWater = { safety_factor: F109_GAMMA_W, utilisation: waterUtil,
    status: waterUtil <= 1.0 ? 'pass' : 'fail', basis: `${F109} Sec. 3.2, Eq. (3.1)` };

  const sinking = { status: 'not established', basis: `${F109} Sec. 3.3`,
    reason: 'sinking in liquefied backfill needs a bearing check of the liquefied layer, which this screen '
      + 'does not make' };
  let liquefied;
  if (springline === null) {
    liquefied = { status: 'not established',
      reason: 'the springline lies in the bedding, whose unit weight is not an input' };
    sinking.reason = 'the springline lies in the bedding, whose unit weight is not an input';
  } else {
    const sgSoil = (springline[1] + gammaW) / gammaW;
    const ratio = a.pipe_specific_gravity / sgSoil;
    liquefied = { layer: springline[0], soil_specific_gravity: sgSoil, ratio, f109_minimum_ratio: 1.0,
      f109_status: ratio >= 1.0 ? 'pass' : 'fail', basis: `${F109} Sec. 3.3` };
    sinking.soil_specific_gravity = sgSoil;
    if (a.pipe_specific_gravity < sgSoil) {
      sinking.status = 'pass';
      sinking.reason = 'pipe lighter than the saturated springline layer: no further sinking analysis is required';
    }
    const sf = a.flotation_safety_factor;
    liquefied = sf === undefined
      ? { ...liquefied, status: 'not established', reason: 'no flotation safety factor supplied' }
      : { ...liquefied, required_ratio: sf, status: ratio >= sf ? 'pass' : 'fail' };
  }

  // The berm is always none here, so the engine's berm condition drops out.
  const top = parsed[parsed.length - 1];
  let uplift;
  const clay = a.uplift_remoulded_shear_strength_n_per_m2 !== undefined;
  const jetted = a.uplift_jetted_clay !== undefined;
  const oneClay = !(springline === null || springline[0] !== top[0] || top[1] !== 'clay');
  if (jetted && oneClay) {
    uplift = { ...jettedClayUplift(d, cover, top[4], a.uplift_jetted_clay), model: 'jetted clay', layer: top[0] };
    if (uplift.status === 'established') {
      const head = `layer ${pyRepr(top[0])} is clay:`;
      warnings = warnings.map(w => (w.startsWith(head)
        ? `${head} its liquefaction behaviour differs from sand and is not established in this screen; its uplift `
          + 'is the DNV-RP-F110 Table B-8 jetted-clay value'
        : w));
    }
  } else if (jetted) {
    uplift = { status: 'not established', model: 'jetted clay',
      reason: 'the DNV-RP-F110 Table B-8 jetting model is applied to one clay layer from below the springline to the '
        + 'top of the cover, without a berm' };
  } else if (clay && !(springline === null || springline[0] !== top[0] || top[1] !== 'clay')) {
    uplift = { ...ploughedClayUplift(d, cover, top[4], a.uplift_remoulded_shear_strength_n_per_m2,
      a.uplift_clay_roughness), layer: top[0] };
    if (uplift.status === 'established') {
      const head = `layer ${pyRepr(top[0])} is clay:`;
      warnings = warnings.map(w => (w.startsWith(head)
        ? `${head} its liquefaction behaviour differs from sand and is not established in this screen; its uplift `
          + 'is the DNV-RP-F110 Table B-8 ploughed-clay value'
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
  } else if (springline === null || springline[0] !== top[0] || top[1] !== 'sand') {
    uplift = { status: 'not established',
      reason: 'the DNV-RP-F110 App. B.3 sand model is applied to one sand layer from below the springline to the '
        + 'top of the cover, without a berm; layered covers are not established' };
  } else {
    uplift = { ...sandUpliftSpread(d, cover, top[4], a.uplift_friction_angle_deg, a.uplift_roughness),
      status: 'established', layer: top[0] };
  }

  const available = wSub + overburden;
  const download = a.required_download_n_per_m === undefined
    ? { available_n_per_m: available, status: 'not established', reason: 'no required download supplied' }
    : { available_n_per_m: available, required_n_per_m: a.required_download_n_per_m,
      margin_n_per_m: available - a.required_download_n_per_m,
      status: available >= a.required_download_n_per_m ? 'pass' : 'fail' };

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
    method: 'Nominal trapezoidal trench and cover stack per km; overburden of the vertical soil block of pipe width '
      + "above the springline (the zero-shear term of the vertical slip model); flotation in liquefied backfill as pipe "
      + 'SG over the SG of the saturated layer at the springline, against a factor the caller gives and against '
      + 'the DNV-RP-F109 Sec. 3.3 minimum of 1.00; flotation in water by F109 Sec. 3.2, Eq. (3.1), gamma_W / s_g '
      + '<= 1.00 with gamma_W = 1.1; sinking passes (F109 Sec. 3.3) for a pipe lighter than the saturated '
      + 'springline layer and is not established otherwise; available '
      + 'download, pipe submerged weight plus block overburden, against a demand the caller gives; with a friction '
      + 'angle, the DNV-RP-F110 (October 2007) App. B.3 sand uplift resistance, Eq. (B.1) and (B.3), for every '
      + 'uplift factor model (Eq. (B.5) to (B.10)), the lowest governing, for one sand layer from below the '
      + 'springline to the top of the cover; with a remoulded shear strength and a roughness, the F110 App. B.4.3 '
      + 'ploughed clay uplift resistance of Table B-8 (local Eq. (B.22) with Nc by Eq. (B.23), global and drained '
      + 'models, the lowest governing) for one clay layer, 1 < H/D < 8; with uplift_jetted_clay, the Table B-8 '
      + 'jetting row (local and global models on the consolidation stress height Hcons of Eq. (B.31) to (B.33), the '
      + 'lower governing) for one clay layer, 1 < H/D < 8; no gamma_UR factor is applied.',
    references: [
      'Trapezoidal trench and circular segment areas, closed form',
      'Archimedes: specific gravity of saturated soil (gamma\' + rho_w g)/(rho_w g)',
      'DNV-RP-F109 (October 2010), On-bottom stability design of submarine pipelines: Sec. 3.2, Eq. (3.1), '
        + 'flotation in water, gamma_W = 1.1; Sec. 3.3, sinking and flotation in soil',
      'DNV-RP-F110 (October 2007), Global buckling of submarine pipelines: App. B.3, uplift resistance in sand, '
        + 'Eq. (B.1) and (B.3); uplift factor f by Eq. (B.5) to (B.10); Schaminee et al. (1990) as quoted in Eq. (B.7); '
        + 'App. B.4.3, ploughed clay, Eq. (B.22) and (B.23), Table B-8; App. B.4.3 and B.4.6, jetted clay, '
        + 'Eq. (B.31) to (B.33), Table B-8 (jetting)',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'subsea.pipeline.cover_screen.buried_pipe_cover_screen',
      note: 'Closed-form geometry and Archimedes, the DNV-RP-F109 (October 2010) Sec. 3.2 and 3.3 vertical '
        + 'stability checks (#7785) and the DNV-RP-F110 (October 2007) App. B.3 sand uplift resistance '
        + '(subsea.pipeline.uplift_resistance.sand_uplift_spread, #7808) and App. B.4.3 ploughed clay uplift '
        + '(ploughed_clay_uplift, #8116) and jetted clay uplift (jetted_clay_uplift, #8359), as implemented in '
        + 'digitalmodel.',
    }],
    assumptions: [
      `seawater density ${rhoW} kg/m^3, g = ${G} m/s^2`,
      'quantities are an estimate from the nominal trapezoidal trench',
      'overburden: vertical block of pipe width above the springline',
      'pipe_specific_gravity is one content case: F109 Sec. 3.3 checks sinking with maximum and flotation with '
        + 'minimum content density',
    ],
    validity_range: [
      'Sea water is 1025 kg/m3, the default of the engine; the required download is in N/m. The cover stack must '
        + 'stay inside the trench: the berm option of the engine is not offered.',
      'A screen of a nominal cross-section: as-built profiles, over-dig and settlement are not represented.',
      'The F110 App. B.3 uplift resistance is for one sand layer from below the springline to the top of the '
        + 'cover; the values are characteristic, without the F110 Sec. 8.3 gamma_UR factor, and the download '
        + 'check keeps the zero-shear overburden.',
      'The F110 Table B-8 ploughed clay uplift resistance is for one clay layer from below the springline to the '
        + 'top of the cover and 1 < H/D < 8; Nc is held at its value at (H + D/2)/D = 4.5 above that depth (an '
        + 'assumption of the engine); sur outside 2 to 20 kN/m2 and gamma\' outside 5.5 to 8.5 kN/m3 are warned.',
      'The F110 Table B-8 jetted clay uplift resistance is for one clay layer from below the springline to the top of '
        + 'the cover and 1 < H/D < 8; Ht is the fluidised height after the settlement loss F110 B.4.6 notes, which the '
        + 'caller applies; the Eq. (B.33) condition K0 s\'v tan(phi) < alpha su of the wall clay is not checked.',
      'Not established: uplift in intact clay, rock and layered covers, the DNV-RP-F114 comparison, the '
        + 'sinking depth (bearing check) of a pipe heavier than the liquefied layer and a calculated required '
        + 'download (digitalmodel #7717).',
      'The flotation factor and the required download are the caller\'s inputs; beside them the screen applies '
        + 'the DNV-RP-F109 (October 2010) Sec. 3.2 factor 1.1 and Sec. 3.3 minimum ratio 1.00.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'submerged_unit_weight_n_per_m3', unit: 'N/m3', low: 4000, high: 16000,
    value: args => args.layers.map(l => l.submerged_unit_weight_n_per_m3),
    basis: 'submerged unit weights of marine sands, clays and rock fill are about 4 to 16 kN/m3',
    hint: 'A value in kN/m3 must be multiplied by 1,000.',
  },
];

// The first case of the digitalmodel #7717 cover screen tests, with a factor and a demand added.
const EXAMPLE = {
  pipe_outer_diameter_m: 0.5,
  pipe_submerged_weight_n_per_m: 1500,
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
  editionBasis: require('./common').EDITION_NOT_ESTABLISHED,
  portedFrom: ['digitalmodel.subsea.pipeline.cover_screen.buried_pipe_cover_screen'],
  source: 'mcp-server/tools/buried-pipe-cover-screen.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'buried pipe cover', intro: 'screen the trench and cover over a buried pipeline' },
    page: {
      summary: 'Screen of the cover over a buried pipeline: trench, bedding and cover quantities per km, the '
        + 'overburden of the soil block over the pipe, flotation in water and in liquefied backfill and sinking '
        + '(DNV-RP-F109, October 2010, Sec. 3.2 and 3.3), and the available download against a demand the user '
        + 'gives. Given a friction angle, it adds the DNV-RP-F110 (October 2007) App. B.3 uplift resistance of one '
        + 'sand cover layer for every uplift factor model and the spread between them; given a remoulded shear strength, '
        + 'the F110 App. B.4.3 ploughed clay uplift resistance of one clay layer; given uplift_jetted_clay, the Table '
        + 'B-8 jetted clay uplift resistance of one clay layer. Uplift in intact clay, '
        + 'rock and layered covers and the sinking depth of a pipe heavier than the liquefied layer are not established.',
      basis: 'closed-form trench geometry and Archimedes, DNV-RP-F109 (October 2010) Sec. 3.2 and 3.3 and '
        + 'DNV-RP-F110 (October 2007) App. B.3, as implemented by digitalmodel; the required download is an input '
        + '(DNV-RP-F110, 2007, Sec. 8.3)',
      example: 'A 0.5 m pipe of 1.5 kN/m submerged weight and specific gravity 2.2 lies on 0.2 m of bedding in a '
        + '2 m deep trench, 1 m wide at the bottom with 1.5:1 side slopes, under 0.8 m of sand and 1 m of rock. '
        + 'Give the quantities per km, the overburden and the download margin against 6 kN/m.',
    },
  },
};
