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
// digitalmodel main holding buried_pipe_cover_screen after digitalmodel #7749.
const DIGITALMODEL_REVISION = 'bfbace6274bf618d4352494183a1779aedadf56b';
// cover_screen.F109 and F109_GAMMA_W: edition label and the Sec. 3.2 water flotation factor.
const F109 = 'DNV-RP-F109 (October 2010)';
const F109_GAMMA_W = 1.1;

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
  if (top > a.trench_depth_m + 1e-12) {
    return `layers: cover stack top ${top.toFixed(3)} m is above the seabed at ${a.trench_depth_m.toFixed(3)} m: `
      + 'a berm is not offered by this tool';
  }
  return null;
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
  const warnings = [];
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
      uplift_shear_resistance: { status: 'not established',
        reason: 'the shear term of the vertical slip model (uplift factor, DNV-RP-F110 2007 Sec. 8.3, TO CONFIRM) '
          + 'has not been checked against public sources; the overburden is the zero-shear term only' },
      download,
    },
    method: 'Nominal trapezoidal trench and cover stack per km; overburden of the vertical soil block of pipe width '
      + "above the springline (the zero-shear term of the vertical slip model); flotation in liquefied backfill as pipe "
      + 'SG over the SG of the saturated layer at the springline, against a factor the caller gives and against '
      + 'the DNV-RP-F109 Sec. 3.3 minimum of 1.00; flotation in water by F109 Sec. 3.2, Eq. (3.1), gamma_W / s_g '
      + '<= 1.00 with gamma_W = 1.1; sinking passes (F109 Sec. 3.3) for a pipe lighter than the saturated '
      + 'springline layer and is not established otherwise; available '
      + 'download, pipe submerged weight plus block overburden, against a demand the caller gives.',
    references: [
      'Trapezoidal trench and circular segment areas, closed form',
      'Archimedes: specific gravity of saturated soil (gamma\' + rho_w g)/(rho_w g)',
      'DNV-RP-F109 (October 2010), On-bottom stability design of submarine pipelines: Sec. 3.2, Eq. (3.1), '
        + 'flotation in water, gamma_W = 1.1; Sec. 3.3, sinking and flotation in soil',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'subsea.pipeline.cover_screen.buried_pipe_cover_screen',
      note: 'Closed-form geometry and Archimedes, and the DNV-RP-F109 (October 2010) Sec. 3.2 and 3.3 vertical '
        + 'stability checks, as implemented in digitalmodel (#7785).',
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
      'Not established: the uplift shear term and the spread between methods (DNV-RP-F110, DNV-RP-F114), the '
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
  description: 'Pipe cover: quantities, overburden, liquefied-backfill flotation, F109 vertical stability, download '
    + 'margin. No uplift shear term.',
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
        + 'gives. The uplift shear term and the sinking depth of a pipe heavier than the liquefied layer are not '
        + 'established.',
      basis: 'closed-form trench geometry and Archimedes, and DNV-RP-F109 (October 2010) Sec. 3.2 and 3.3, as '
        + 'implemented by digitalmodel; the required download is an input (DNV-RP-F110, 2007, Sec. 8.3)',
      example: 'A 0.5 m pipe of 1.5 kN/m submerged weight and specific gravity 2.2 lies on 0.2 m of bedding in a '
        + '2 m deep trench, 1 m wide at the bottom with 1.5:1 side slopes, under 0.8 m of sand and 1 m of rock. '
        + 'Give the quantities per km, the overburden and the download margin against 6 kN/m.',
    },
  },
};
