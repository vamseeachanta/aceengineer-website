'use strict';

// Spudcan punch-through screen of one sand layer over clay, Hu et al. (2015) equations 4-14.
// Port of digitalmodel.geotechnical.spudcan_tool.spudcan_punch_through, which runs
// digitalmodel.geotechnical.spudcan.punch_through_screen and penetration_curve (SandOverClay).
const { RefusedInput } = require('./common');

// digitalmodel.geotechnical.spudcan_cases.METHOD["assumptions"]: illustrative silica-sand and conical-underside values,
// the defaults of spudcan_punch_through. They are not inputs of this tool (tool-list size); every result states them.
const HELD = { critical_state_friction_deg: 31, log_crushing_strength_kpa: 10, base_cone_angle_deg: 13 };
const HU_2015 = 'https://jack-up.citystgeorges.ac.uk/wp-content/uploads/2025/09/Jackup-2015-11.pdf';
const DIGITALMODEL_REVISION = 'aa357f4831b0b9f980b72025649bd3eee3553c92';

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['spudcan_diameter_m', 'spudcan_area_m2', 'sand_thickness_m', 'interface_su_kpa', 'clay_gradient_kpa_m',
    'sand_weight_kn_m3', 'clay_weight_kn_m3', 'relative_density', 'preload_kn'],
  properties: {
    spudcan_diameter_m: { type: 'number', minimum: 1, maximum: 30, description: '[m]' },
    spudcan_area_m2: { type: 'number', minimum: 0.5, maximum: 1000, description: '≈ π D²/4 [m2]' },
    sand_thickness_m: { type: 'number', minimum: 0.1, maximum: 30, description: '0.16 D to D [m]' },
    interface_su_kpa: { type: 'number', minimum: 0.5, maximum: 500, description: 'Clay su at interface [kPa]' },
    clay_gradient_kpa_m: { type: 'number', minimum: 0, maximum: 20, description: '[kPa/m]' },
    sand_weight_kn_m3: { type: 'number', minimum: 1, maximum: 15, description: 'Submerged [kN/m3]' },
    clay_weight_kn_m3: { type: 'number', minimum: 1, maximum: 15, description: 'Submerged [kN/m3]' },
    relative_density: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: '[-]' },
    preload_kn: { type: 'number', exclusiveMinimum: 0, maximum: 2000000, description: '[kN]' },
  },
};

// Tool names to the digitalmodel SandOverClay names.
const withHeld = ({ spudcan_diameter_m, spudcan_area_m2, sand_weight_kn_m3, clay_weight_kn_m3, ...rest }) => ({
  ...rest, ...HELD, diameter_m: spudcan_diameter_m, area_m2: spudcan_area_m2,
  sand_submerged_weight_kn_m3: sand_weight_kn_m3, clay_submerged_weight_kn_m3: clay_weight_kn_m3,
});

function crossCheck(args) {
  const p = withHeld(args);
  const ratio = p.sand_thickness_m / p.diameter_m;
  if (!(ratio >= 0.16 && ratio <= 1)) {
    return 'sand_thickness_m: the Hu conical-footing calibration requires 0.16 <= H/D <= 1.0';
  }
  const equivalent = (Math.PI * p.diameter_m ** 2) / 4;
  if (Math.abs(p.area_m2 / equivalent - 1) > 0.02) {
    return 'spudcan_area_m2: area and equivalent diameter differ by more than 2 percent';
  }
  return null;
}

// spudcan._peak_for_pressure: Hu equations 4-12 at a trial pressure.
function peakForPressure(p, pressure) {
  const ir = p.relative_density * (p.log_crushing_strength_kpa - Math.log(pressure)) - 1;
  const phi = ((p.critical_state_friction_deg + 2.65 * ir) * Math.PI) / 180;
  const psi = ((2.65 * ir) / 0.8) * (Math.PI / 180);
  const tangent = Math.tan(psi);
  const reduced = (Math.sin(phi) * Math.cos(psi)) / (1 - Math.sin(phi) * Math.sin(psi));
  const distribution = 0.642 * (p.sand_thickness_m / p.diameter_m) ** -0.576;
  const exponent = 2 * (1 + distribution * (reduced / tangent - 1));
  const spread = ((1.76 * p.sand_thickness_m) / p.diameter_m) * tangent;
  const nc = 6.34 + (0.56 * p.clay_gradient_kpa_m * (p.diameter_m + 1.76 * p.sand_thickness_m * tangent)) / p.interface_su_kpa;
  const multiplier = Math.exp(exponent * Math.log1p(spread));
  return (nc * p.interface_su_kpa + 0.12 * p.sand_submerged_weight_kn_m3 * p.sand_thickness_m) * multiplier
    + ((p.sand_submerged_weight_kn_m3 * p.diameter_m) / (2 * tangent * (exponent + 1))) * (1 - (1 - exponent * spread) * multiplier);
}

// spudcan.hu_peak_resistance_kpa: bisection within the published 0 < IR < 4 bounds.
function peakPressure(p) {
  let low = Math.exp(p.log_crushing_strength_kpa - (5 - 1e-5) / p.relative_density);
  let high = Math.exp(p.log_crushing_strength_kpa - (1 + 1e-5) / p.relative_density);
  if (low === 0 || !Number.isFinite(high)) throw new RefusedInput('The pressure bracket of the peak solution is outside the numeric range');
  const residualAt = q => peakForPressure(p, q) - q;
  const lowResidual = residualAt(low);
  const highResidual = residualAt(high);
  if (!Number.isFinite(lowResidual) || !Number.isFinite(highResidual)) {
    throw new RefusedInput('The profile exceeds the numeric range of the peak solution');
  }
  if (lowResidual < 0 || highResidual > 0) {
    throw new RefusedInput('The peak has no root within the published dilatancy bounds (0 < IR < 4) for these inputs');
  }
  for (let i = 0; i < 100; i += 1) {
    const midpoint = (low + high) / 2;
    const residual = residualAt(midpoint);
    if (!Number.isFinite(residual)) throw new RefusedInput('The profile exceeds the numeric range of the peak solution');
    if (Math.abs(residual) <= 1e-8 * Math.max(1, midpoint)) return midpoint;
    if (residual > 0) low = midpoint;
    else high = midpoint;
  }
  throw new RefusedInput('The peak resistance did not converge');
}

// spudcan.hu_clay_resistance_kpa: Hu equations 13-14, bearing-plane depth below mudline.
function clayPressure(p, depth) {
  const nc = (11 * p.sand_thickness_m) / p.diameter_m + 10.5;
  const su = p.interface_su_kpa + p.clay_gradient_kpa_m * (depth - p.sand_thickness_m);
  return nc * su + 0.9 * p.sand_thickness_m * p.clay_submerged_weight_kn_m3;
}

function curve(p, peak, depths) {
  const h = p.sand_thickness_m;
  const peakDepth = 0.12 * h;
  const atInterface = clayPressure(p, h);
  const grid = [...new Set([...depths, peakDepth, h])].sort((a, b) => a - b);
  return grid.map(depth => {
    let pressure;
    let branch;
    if (depth < peakDepth) [pressure, branch] = [(peak * depth) / peakDepth, 'illustrative_mobilization'];
    else if (depth === peakDepth) [pressure, branch] = [peak, 'peak'];
    else if (depth < h) {
      pressure = peak + ((atInterface - peak) * (depth - peakDepth)) / (h - peakDepth);
      branch = 'illustrative_post_peak';
    } else [pressure, branch] = [clayPressure(p, depth), 'clay'];
    return { bearing_depth_m: depth, pressure_kpa: pressure, reaction_kn: pressure * p.area_m2, curve_branch: branch };
  });
}

function compute(args) {
  const p = withHeld(args);
  const h = p.sand_thickness_m;
  const area = p.area_m2;
  const preload = p.preload_kn;
  // spudcan.punch_through_screen.
  const peak = peakPressure(p);
  const atInterface = clayPressure(p, h);
  const slope = ((11 * h) / p.diameter_m + 10.5) * p.clay_gradient_kpa_m;
  const drop = peak > atInterface;
  const reaches = preload >= peak * area;
  const recovery = pressure => {
    if (pressure <= atInterface) return h;
    return slope > 0 ? h + (pressure - atInterface) / slope : null;
  };
  const pressure = preload / area;
  let equilibrium;
  if (!reaches) equilibrium = ((pressure / peak) * 0.12 * h);
  else if (!drop && pressure < atInterface) equilibrium = 0.12 * h + ((pressure - peak) / (atInterface - peak)) * 0.88 * h;
  else equilibrium = recovery(pressure);
  const peakRecovery = drop ? recovery(peak) : h;
  const flag = drop && reaches;
  const points = curve(p, peak, [0, h]);

  const result = {
    peak_load_kn: peak * area,
    peak_depth_m: 0.12 * h,
    peak_pressure_kpa: peak,
    interface_load_kn: atInterface * area,
    interface_depth_m: h,
    interface_pressure_kpa: atInterface,
    post_peak_drop_kn: Math.max(0, peak * area - atInterface * area),
    capacity_drop: drop,
    preload_kn: preload,
    preload_utilisation_of_peak: preload / (peak * area),
    preload_reaches_peak: reaches,
    punch_through_flag: flag,
    peak_recovery_depth_m: peakRecovery,
    preload_equilibrium_depth_m: equilibrium,
    critical_state_friction_deg: p.critical_state_friction_deg,
    log_crushing_strength_kpa: p.log_crushing_strength_kpa,
    base_cone_angle_deg: p.base_cone_angle_deg,
    curve: points,
  };
  const numbers = [peak, atInterface, result.preload_utilisation_of_peak, ...points.flatMap(x => [x.pressure_kpa, x.reaction_kn])];
  if (!numbers.every(Number.isFinite)) throw new RefusedInput('The resistance falls outside the numeric range of this screen');

  const warnings = [];
  if (flag) {
    warnings.push('The preload reaches the peak sand resistance and the resistance falls below it: punch-through is possible. '
      + 'The static recovery depths assume the clay branch; no dynamic run is made.');
  } else if (drop) {
    warnings.push('The resistance falls after the peak. The preload stays below the peak, but input uncertainty can still lead to punch-through.');
  }
  if (!drop && equilibrium === null) {
    warnings.push('The preload exceeds the interface reaction and clay strength is constant. There is no finite equilibrium depth.');
  }
  if (drop && peakRecovery === null) {
    warnings.push('The clay strength does not increase with depth, so there is no finite recovery depth. This is not a safe outcome.');
  }
  return {
    result,
    method: 'Peak sand pressure q_peak from Hu et al. (2015) equations 4-12, solved by bisection within 0 < IR < 4, at the bearing-plane '
      + 'depth 0.12 H; clay pressure q(z) = (11 H / D + 10.5) su(z) + 0.9 H γ\'_clay (equations 13-14). Loads are pressure times area. '
      + 'Punch-through is flagged when q_peak exceeds the clay pressure at the interface and the preload reaches the peak load; the '
      + 'recovery depth is where the clay branch carries the load again.',
    references: [
      `Hu P., Cassidy M.J., Wang D., Stanier S.A. (2015), Spudcan penetration analyses for three case histories in sand overlying clay, equations 4-14: ${HU_2015}`,
      'Hossain M.S. et al. (2019), Site 3 field case, for the worked example inputs (as catalogued by digitalmodel data/spudcan_penetration)',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'geotechnical.spudcan_tool.spudcan_punch_through',
      note: 'Research screen of Hu et al. (2015). No design code is cited; SNAME T&RB 5-5A and ISO 19905-1 clauses are not established.',
    }],
    assumptions: [
      `Critical-state friction angle ${HELD.critical_state_friction_deg} degrees, natural log of crushing strength ${HELD.log_crushing_strength_kpa} (kPa) and base cone angle ${HELD.base_cone_angle_deg} degrees: illustrative values held by digitalmodel; mineralogy and spudcan geometry are not qualified.`,
      'Mobilisation from zero to the peak and the peak-to-interface connection are illustrative straight lines, not the research post-peak solution.',
      'Depths are bearing-plane depths below mudline (the widest cross-section), not tip depths.',
    ],
    validity_range: [
      'One sand layer over clay with 0.16 <= H/D <= 1.0, as calibrated by Hu et al. (2015). Layered profiles beyond two layers are not covered.',
      'Static force equilibrium only: dynamics, buoyancy, cyclic degradation, scour and structural interaction are excluded.',
      'No safety factor is applied; a false flag is not an installation acceptance criterion.',
      'The curve holds the mudline, peak and interface points only; the clay branch below the interface is not extrapolated.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'interface_su_kpa', unit: 'kPa', low: 1, high: 300,
    basis: 'very soft seabed clay has about 1 to 5 kPa and stiff clay 50 to 200 kPa',
    hint: 'A strength in MPa must be multiplied by 1000 and in psf divided by 20.9.',
  },
  {
    field: 'preload_kn / spudcan_area_m2', unit: 'kPa', low: 20, high: 1500,
    value: args => args.preload_kn / args.spudcan_area_m2,
    basis: 'jack-up spudcan bearing pressures under preload are of the order of 100 to 1,000 kPa',
    hint: 'preload_kn is in kN: a load in MN must be multiplied by 1000 and in tonnes-force by 9.81.',
  },
];

// Hossain et al. (2019) Site 3, read by digitalmodel worked_example_arguments from data/spudcan_penetration.
const EXAMPLE = {
  spudcan_diameter_m: 12.1,
  spudcan_area_m2: 114.7,
  sand_thickness_m: 4.9,
  interface_su_kpa: 22.13,
  clay_gradient_kpa_m: 0.93,
  sand_weight_kn_m3: 9.4,
  clay_weight_kn_m3: 7.3,
  relative_density: 0.637,
  preload_kn: 35600,
};

module.exports = {
  name: 'spudcan_punch_through',
  title: 'Spudcan punch-through screen',
  description: 'Spudcan punch-through flag and reactions (kN), sand over clay (Hu 2015), static.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.spudcan_tool.spudcan_punch_through'],
  source: 'mcp-server/tools/spudcan-punch-through.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel test_spudcan_tool_7321.py, a 60-digit evaluation of Hu et al. (2015) '
        + 'equations 4-14 for Hossain et al. (2019) Site 3 as catalogued in digitalmodel data/spudcan_penetration, and '
        + 'geotechnical.spudcan_tool.spudcan_punch_through (equal on every parity value). Hand check of the tool example: '
        + 'peak 405.061 kPa x 114.7 m2 = 46 460.503 kN at 0.12 x 4.9 = 0.588 m; interface (11 x 4.9 / 12.1 + 10.5) x 22.13 '
        + '+ 0.9 x 4.9 x 7.3 = 363.137 kPa, 41 651.824 kN; 35 600 kN is 0.766 of the peak, equilibrium 0.451 m; peak '
        + 'recovery 4.9 + (405.061 - 363.137) / 13.908 = 7.914 m.',
    },
    known_limits: [
      'No comparison with a measured field or centrifuge load-penetration curve is made: the check is of the equations, not of the method.',
      'Sand critical-state friction (31 degrees), log crushing strength (10) and cone angle (13 degrees) are illustrative values; the peak moves with them and they are not qualified for a site.',
      'Two layers only, sand over clay, with 0.16 <= H/D <= 1.0 as calibrated by Hu et al. (2015).',
      'Mobilisation to the peak and the peak-to-interface line are straight lines, not the post-peak solution; static equilibrium only, no dynamic punch-through run.',
      'No safety factor; SNAME T&RB 5-5A and ISO 19905-1 clauses are not established.',
    ],
  },
  example: EXAMPLE,
  // Text for the generated tool lists (see mcp-server/catalog.js).
  catalog: {
    label: { text: 'spudcan punch-through', intro: 'screen a jack-up spudcan for punch-through' },
    page: {
      summary: 'Peak sand resistance and the clay resistance at the interface of a jack-up spudcan on one sand layer over clay, '
        + 'the load-penetration curve and a punch-through flag for the preload, with static recovery depths. Research screen, '
        + 'no safety factor; not an installation acceptance.',
      basis: 'Hu et al. (2015) equations 4-14, as implemented by digitalmodel',
      example: 'A 12.1 m spudcan of 114.7 m² bearing area sits on 4.9 m of sand (relative density 0.637, 9.4 kN/m³) over clay '
        + 'with 22.13 kPa at the interface rising 0.93 kPa/m (7.3 kN/m³). The preload is 35,600 kN. Is punch-through flagged?',
    },
  },
};
