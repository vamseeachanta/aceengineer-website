'use strict';

// Chip package thermal resistance stack: theta-JC, theta-CA, theta-JA, junction temperature and the per-layer split.
// Port of digitalmodel.thermal.package_thermal.package_thermal_resistance_stack (part of digitalmodel#8060), with the
// same order of arithmetic (math.fsum of each segment sum). include_spreading (default false) adds the Lee, Song, Au
// and Moran (1995) average spreading resistance of each layer wider than the one below it, as the engine's
// _add_spreading with thermal.cold_plate.spreading_resistance. The sink is either a stated resistance (sink_rth_k_w) or a
// convection coefficient on an area (sink_h_w_m2k with sink_area_mm2); the adapter renames them to the engine mapping.
const { RefusedInput } = require('./common');
const { fsum } = require('../numeric');

const MM = 1e-3;
const MM2 = 1e-6;
const SEGMENTS = ['junction_to_case', 'case_to_sink'];

const SCREENING_NOTICE = 'Screening calculation only: a one-dimensional resistance network and thin-layer beam '
  + 'warpage from caller inputs. It is not a JEDEC JESD51 thermal test or a JESD22-B112 '
  + 'warpage measurement; package sign-off needs simulation or test.';

const SPREADING_REFERENCE = 'S. Lee, S. Song, V. Au, K. P. Moran, Constriction/spreading resistance model for '
  + 'electronics packaging, ASME/JSME Thermal Engineering Conference, 1995 (average '
  + 'spreading resistance, circular equivalents)';

const REFERENCES = [
  'plane wall R = t / (k A): Fundamentals of Heat and Mass Transfer, 7th ed., ch. 3',
  'theta-JA, theta-JC named as in the JEDEC JESD51 series (clause not established)',
];

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['die_power_w', 'layer_stack', 'ambient_temp_c', 'tj_limit_c'],
  properties: {
    die_power_w: { type: 'number', exclusiveMinimum: 0, description: '[W]' },
    layer_stack: {
      type: 'array', minItems: 1, maxItems: 20,
      items: {
        type: 'object', additionalProperties: false, required: ['thickness_mm', 'conductivity_w_mk', 'area_mm2'],
        properties: {
          name: { type: 'string', maxLength: 40 },
          thickness_mm: { type: 'number', exclusiveMinimum: 0, description: '[mm]' },
          conductivity_w_mk: { type: 'number', exclusiveMinimum: 0, description: '[W/(m K)]' },
          area_mm2: { type: 'number', exclusiveMinimum: 0, description: '[mm2]' },
          segment: { enum: SEGMENTS },
        },
      },
    },
    sink_rth_k_w: { type: 'number', exclusiveMinimum: 0, description: '[K/W]' },
    sink_h_w_m2k: { type: 'number', exclusiveMinimum: 0, description: '[W/(m2 K)]' },
    sink_area_mm2: { type: 'number', exclusiveMinimum: 0, description: '[mm2]' },
    ambient_temp_c: { type: 'number', description: '[degC]' },
    tj_limit_c: { type: 'number', description: '[degC]' },
    include_spreading: { type: 'boolean', description: 'Lee 1995 spreading where a layer widens' },
  },
};

function crossCheck(a) {
  const rth = a.sink_rth_k_w !== undefined;
  const h = a.sink_h_w_m2k !== undefined;
  const area = a.sink_area_mm2 !== undefined;
  if (rth && (h || area)) return 'sink_rth_k_w: give either sink_rth_k_w or sink_h_w_m2k with sink_area_mm2, not both';
  if (!rth && !(h && area)) return 'sink_rth_k_w: give sink_rth_k_w, or sink_h_w_m2k with sink_area_mm2';
  let caseSide = false;
  for (const [i, layer] of a.layer_stack.entries()) {
    const segment = layer.segment ?? 'junction_to_case';
    if (segment === 'case_to_sink') caseSide = true;
    else if (caseSide) return `layer_stack.${i}: junction_to_case layers must come before case_to_sink layers`;
  }
  return null;
}

// thermal.cold_plate.spreading_resistance, average value only: central circular source radius a on a plate radius b.
function spreadingResistanceAvg(a, b, t, k, h) {
  const eps = a / b;
  const tau = t / b;
  const bi = h * b / k;
  const lam = Math.PI + 1.0 / (Math.sqrt(Math.PI) * eps);
  const th = Math.tanh(lam * tau);
  const phi = (th + lam / bi) / (1 + lam / bi * th);
  const psiAvg = 0.5 * (1 - eps) ** 1.5 * phi;
  return psiAvg / (Math.sqrt(Math.PI) * k * a);
}

// digitalmodel package_thermal._add_spreading: later layers still carry their plane-wall resistance when R_down is summed.
function addSpreading(layers, rSink) {
  for (const [i, x] of layers.entries()) {
    x.conduction_resistance_k_w = x.resistance_k_w;
    x.spreading_resistance_k_w = 0.0;
    if (i === 0) continue;
    const src = layers[i - 1].area_mm2;
    const plate = x.area_mm2;
    // math.isclose(src, plate, rel_tol=1e-9)
    if (Math.abs(src - plate) <= 1e-9 * Math.max(Math.abs(src), Math.abs(plate))) continue;
    if (plate < src) {
      throw new RefusedInput(`layer_stack.${i}: layer '${x.name}' (${plate} mm2) is narrower than the layer below it `
        + `(${src} mm2); constriction is not established`);
    }
    const rDown = fsum([...layers.slice(i + 1).map(y => y.resistance_k_w), rSink]);
    const h = 1.0 / (rDown * (plate * MM2));
    const rSp = spreadingResistanceAvg(Math.sqrt((src * MM2) / Math.PI), Math.sqrt((plate * MM2) / Math.PI),
      x.thickness_mm * MM, x.conductivity_w_mk, h);
    if (!Number.isFinite(rSp)) throw new RefusedInput(`layer_stack.${i}: spreading resistance is not finite`);
    x.spreading_resistance_k_w = rSp;
    x.resistance_k_w = x.conduction_resistance_k_w + rSp;
  }
}

function compute(a) {
  const spreading = a.include_spreading === true;
  const power = a.die_power_w;
  const layers = a.layer_stack.map((layer, i) => {
    const t = layer.thickness_mm;
    const k = layer.conductivity_w_mk;
    const area = layer.area_mm2;
    // thermal.lumped_network.plane_wall_resistance: t / (k A), SI.
    const conductance = k * (area * MM2);
    if (conductance === 0) throw new RefusedInput(`layer_stack.${i}: conductivity x area underflows to 0`);
    const r = (t * MM) / conductance;
    if (!Number.isFinite(r)) throw new RefusedInput(`layer_stack.${i}: plane wall resistance is not finite`);
    return { name: layer.name ?? `layer ${i}`, segment: layer.segment ?? 'junction_to_case', thickness_mm: t,
      conductivity_w_mk: k, area_mm2: area, resistance_k_w: r };
  });
  let rSink;
  let sinkBasis;
  if (a.sink_rth_k_w !== undefined) {
    rSink = a.sink_rth_k_w;
    sinkBasis = 'stated sink-to-ambient resistance';
  } else {
    rSink = 1.0 / (a.sink_h_w_m2k * (a.sink_area_mm2 * MM2));
    if (!Number.isFinite(rSink)) throw new RefusedInput('sink_h_w_m2k: h x area underflows; sink resistance is not finite');
    sinkBasis = 'convection R = 1 / (h A)';
  }
  if (spreading) addSpreading(layers, rSink);
  const thetaJc = fsum(layers.filter(x => x.segment === 'junction_to_case').map(x => x.resistance_k_w));
  const thetaCs = fsum(layers.filter(x => x.segment === 'case_to_sink').map(x => x.resistance_k_w));
  const thetaCa = thetaCs + rSink;
  const thetaJa = thetaJc + thetaCa;
  const tj = a.ambient_temp_c + power * thetaJa;
  for (const x of layers) {
    x.fraction_of_theta_ja = x.resistance_k_w / thetaJa;
    x.temperature_rise_k = power * x.resistance_k_w;
  }
  const sink = { name: 'sink to ambient', resistance_k_w: rSink, basis: sinkBasis,
    fraction_of_theta_ja: rSink / thetaJa, temperature_rise_k: power * rSink };
  // Python max(): the first of equal largest resistances.
  const dominant = [...layers, sink].reduce((best, x) => (x.resistance_k_w > best.resistance_k_w ? x : best));
  const margin = a.tj_limit_c - tj;
  const warnings = spreading
    ? ['spreading: centred circular-equivalent sources (Lee et al. 1995); an off-centre source is not established']
    : ['one-dimensional conduction: spreading resistance is not established (a layer wider than the one below it '
      + 'spreads heat; set include_spreading to add it)'];
  if (margin < 0) warnings.push(`junction temperature ${tj.toFixed(3)} degC exceeds the limit ${a.tj_limit_c.toFixed(3)} degC`);

  return {
    result: {
      die_power_w: power,
      ambient_temp_c: a.ambient_temp_c,
      theta_jc_k_w: thetaJc,
      theta_ca_k_w: thetaCa,
      theta_ja_k_w: thetaJa,
      junction_temp_c: tj,
      tj_limit_c: a.tj_limit_c,
      margin_k: margin,
      status: margin >= 0 ? 'within limit' : 'exceeds limit',
      layers,
      sink,
      dominant: { name: dominant.name, resistance_k_w: dominant.resistance_k_w,
        fraction_of_theta_ja: dominant.fraction_of_theta_ja },
      not_established: spreading
        ? ['JESD51 test-board equivalence', 'contact resistance at interfaces unless given as a layer',
          'spreading from an off-centre source']
        : ['spreading resistance', 'JESD51 test-board equivalence',
          'contact resistance at interfaces unless given as a layer'],
    },
    method: 'Each layer is a plane wall, R = t / (k A), in series from the junction (Fundamentals of Heat and Mass '
      + 'Transfer, 7th ed., ch. 3). Layers marked junction_to_case (the default) sum to theta-JC; layers marked '
      + 'case_to_sink and the sink resistance sum to theta-CA; theta-JA = theta-JC + theta-CA and Tj = T_ambient + '
      + 'P theta-JA. The sink is a stated resistance or R = 1 / (h A). The names theta-JA and theta-JC are those of the '
      + 'JEDEC JESD51 series; here they are one-dimensional network sums, not JESD51 test-board values. '
      + (spreading ? 'With include_spreading, each layer wider than the one below it adds the average spreading '
        + 'resistance of Lee, Song, Au and Moran (1995) for circular equivalents a = sqrt(A_source / pi), '
        + 'b = sqrt(A_layer / pi), with h = 1 / (R_down A_layer) on its far face (R_down: the plane-wall sum of '
        + 'the later layers plus the sink); equal areas add nothing and a narrower layer is refused. ' : '')
      + SCREENING_NOTICE,
    references: spreading ? [...REFERENCES, SPREADING_REFERENCE] : [...REFERENCES],
    citations: [{
      code_id: 'Fundamentals of Heat and Mass Transfer', revision: '7th ed.', section: 'chapter 3 (plane wall resistance)',
      note: 'Method locator as ported by digitalmodel thermal.package_thermal (#8060); the JESD51 clause for each theta '
        + 'definition is not established.',
    }],
    assumptions: [
      'One-dimensional conduction with constant conductivity; all heat flows through the stack.',
      'Interfaces are perfect unless a contact or TIM layer is given.',
    ],
    validity_range: [
      'Screening of a die-to-ambient temperature budget; not a package simulation or a JEDEC JESD51 test.',
      'Up to 20 layers; spreading only with include_spreading, for a centred source on a wider layer; no constriction term.',
    ],
    warnings,
  };
}

// Synthetic hand-check stack of the digitalmodel #8060 engine test: 0.05 + 0.1 + 0.5 K/W.
const EXAMPLE = {
  die_power_w: 100,
  layer_stack: [
    { name: 'die', thickness_mm: 0.5, conductivity_w_mk: 100, area_mm2: 100 },
    { name: 'TIM', thickness_mm: 0.05, conductivity_w_mk: 5, area_mm2: 100 },
  ],
  sink_rth_k_w: 0.5,
  ambient_temp_c: 25,
  tj_limit_c: 105,
};

module.exports = {
  name: 'package_thermal_resistance_stack',
  listTitle: 'Chip temperature',
  title: 'Chip package thermal resistance stack (theta-JC, theta-JA, Tj)',
  description: 'Junction temperature and theta-JC/CA/JA of a chip package layer stack listed from the junction outward; 1-D, no spreading unless include_spreading.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.package_thermal.package_thermal_resistance_stack'],
  source: 'mcp-server/tools/package-thermal-resistance-stack.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The first golden reference case (the tool example: 100 W, die 0.5 mm at 100 W/m K and TIM 0.05 mm at 5 W/m K, '
        + 'both 100 mm2, sink 0.5 K/W), worked again in this batch: R = t / (k A) gives 0.0005 / (100 x 1e-4) = 0.05 K/W and '
        + '0.00005 / (5 x 1e-4) = 0.1 K/W, theta-JA = 0.05 + 0.1 + 0.5 = 0.65 K/W and Tj = 25 + 100 x 0.65 = 90 degC, the tool '
        + 'values. The other golden values are digitalmodel thermal.package_thermal.package_thermal_resistance_stack (review '
        + 'basis of the golden case). No published worked example is pinned.',
    },
    known_limits: [
      'One-dimensional conduction: spreading resistance is not modelled, so theta-JA is low where a layer is wider than the heat source below it.',
      'The theta-JA and theta-JC values are network sums, not JESD51 test-board values; the JESD51 clause for each definition is not established.',
      'Contact resistance at interfaces is left out unless it is given as a layer, so theta-JC is low when it is omitted.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'chip package thermal resistance stack and junction temperature', intro: 'check a die-to-ambient temperature budget' },
    page: {
      summary: 'Plane-wall resistance of each layer of a chip package from the junction outward, the sums theta-JC, '
        + 'theta-CA and theta-JA, the junction temperature against a limit and the share of each layer and the sink.',
      basis: 'one-dimensional plane-wall resistance network (Fundamentals of Heat and Mass Transfer, ch. 3), as ported by digitalmodel',
      example: 'A 100 W die (0.5 mm, k 100 W/(m K), 100 square mm) sits under a 0.05 mm TIM of k 5 W/(m K) on the same '
        + 'area, with a 0.5 K/W sink at 25 degC ambient. What is the junction temperature against a 105 degC limit?',
    },
  },
};
