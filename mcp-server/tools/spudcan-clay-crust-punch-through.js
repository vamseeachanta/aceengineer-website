'use strict';

// Spudcan punch-through screen of a thin stiff clay crust over soft clay: cylindrical punching, weak-layer paper
// (2015) equation 6 with 4 alpha = 3, for two general-shear factors (6.34 and 6.05); the lower peak governs.
// Port of digitalmodel.geotechnical.spudcan_clay_crust.stiff_over_soft_clay_screen (#7713), which runs
// clay_crust_screen and net_pressure_kpa on a StiffOverSoftClay profile. The order of operations follows them.
// An optional soft-clay gradient k (digitalmodel #7790) gives su_b(z) = su_b + k (z - H) and the soft-clay net pressure
// 6.34 su_b(z) + 0.56 k D (Hu et al. 2015 equation 5, spudcan.clay_resistance_kpa); with k > 0 only the 6.34 factor runs.
const { RefusedInput } = require('./common');
const { atLeast } = require('../limits');
const { ulp } = require('../numeric');
const { validate } = require('../validate');

// spudcan_clay_crust.FACTORS, WEAK_LAYER_URL, CONE_FACTOR_RANGE (range quoted in digitalmodel #7713: TO CONFIRM).
const FACTORS = [['punching_6.34', 6.34], ['punching_6.05', 6.05]];
const WEAK_LAYER_URL = 'https://jack-up.citystgeorges.ac.uk/wp-content/uploads/2025/09/Jackup-2015-19.pdf';
const CONE_FACTOR_RANGE = [1.5, 1.9];
const NOT_ESTABLISHED = ['iso_19905_1_2016', 'sname_5_5a_brown_meyerhof'];
const DIGITALMODEL_REVISION = 'c9bdeb43d9eb7d1d143f1f2bd88250f2986ce61a';

const kpa = description => ({ type: 'number', exclusiveMinimum: 0, maximum: 500, title: '[kPa]', description });
const metres = (max, description) => ({ type: 'number', exclusiveMinimum: 0, maximum: max, description });
const weight = { type: 'number', minimum: 0, maximum: 15, description: 'Buoyant [kN/m3]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['diameter_m', 'crust_thickness_m', 'su_crust_kpa', 'su_soft_kpa', 'soft_bottom_m',
    'crust_weight_kn_m3', 'soft_weight_kn_m3', 'preload_kn'],
  properties: {
    diameter_m: metres(30, '[m]'),
    crust_thickness_m: metres(30, '[m]'),
    su_crust_kpa: kpa('Crust su [kPa]'),
    su_soft_kpa: kpa('Soft su [kPa]'),
    soft_bottom_m: metres(100, 'Soft base [m]'),
    crust_weight_kn_m3: weight,
    soft_weight_kn_m3: weight,
    preload_kn: metres(2000000, '[kN]'),
    crust_cone_factor: { type: 'number', exclusiveMinimum: 0, maximum: 5, description: 'On crust su [-]' },
    soft_gradient_kpa_m: { type: 'number', minimum: 0, maximum: 20, description: '[kPa/m]' },
  },
};

const suCrustUsed = a => a.su_crust_kpa * (a.crust_cone_factor ?? 1);
const gradient = a => a.soft_gradient_kpa_m ?? 0;

// StiffOverSoftClay.validate, after the schema has refused non-finite and non-positive values.
function crossCheck(a) {
  if (a.soft_bottom_m <= a.crust_thickness_m) return 'soft_bottom_m: must lie below the crust base (crust_thickness_m)';
  if (suCrustUsed(a) <= a.su_soft_kpa) return 'su_crust_kpa: the crust must be stronger than the soft clay (su_soft_kpa) for this screen';
  return null;
}

// StiffOverSoftClay.overburden_kpa.
function overburden(a, depth) {
  const crust = Math.min(depth, a.crust_thickness_m);
  const soft = Math.max(0, depth - a.crust_thickness_m);
  return a.crust_weight_kn_m3 * crust + a.soft_weight_kn_m3 * soft;
}

// spudcan_clay_crust.net_pressure_kpa.
function netPressure(a, depth, factor) {
  const k = gradient(a);
  // spudcan.clay_resistance_kpa (Hu 2015 eq. 5) at su_b(z); the engine runs only the 6.34 factor when k > 0.
  const lower = k > 0
    ? 6.34 * (a.su_soft_kpa + k * Math.max(0, depth - a.crust_thickness_m)) + 0.56 * k * a.diameter_m
    : factor * a.su_soft_kpa;
  if (depth >= a.crust_thickness_m) return [lower, 'soft_clay_general_shear'];
  const su = suCrustUsed(a);
  const general = factor * su;
  const punching = lower + (3 * su * (a.crust_thickness_m - depth)) / a.diameter_m;
  return punching < general ? [punching, 'crust_punching'] : [general, 'crust_general_shear'];
}

// spudcan_clay_crust._grid without caller depths: mudline, crust base, soft-clay bottom and nine crust points.
function grid(a) {
  const h = a.crust_thickness_m;
  const base = [0, h, a.soft_bottom_m];
  for (let i = 1; i < 10; i += 1) base.push((h * i) / 10);
  return [...new Set(base)].sort((x, y) => x - y);
}

// Direct calls take the same bounded, finite JSON numbers as tools/call, with a stronger
// adjusted crust and a soft-clay bottom strictly below the interface. Omit unused options.
function compute(a) {
  const invalid = validate(inputSchema, a) || crossCheck(a);
  if (invalid) throw new RefusedInput(invalid);

  const area = (Math.PI / 4) * a.diameter_m * a.diameter_m;
  const samples = grid(a);
  const h = a.crust_thickness_m;
  const strength = suCrustUsed(a);
  const punchingSlope = 3 * strength / a.diameter_m;
  const k = gradient(a);
  const factors = k > 0 ? FACTORS.filter(([name]) => name === 'punching_6.34') : FACTORS;
  const methods = factors.map(([name, factor]) => {
    // The branches share the overburden. Solve N su_t = lower + (3 su_t / D)(H - z)
    // separately for each factor, including the gradient contribution at the interface.
    const [lower] = netPressure(a, h, factor);
    const crossing = h - (factor * strength - lower) / punchingSlope;
    const depths = crossing > 0 && crossing < h && !samples.includes(crossing)
      ? [...samples, crossing].sort((x, y) => x - y) : samples;
    const curve = depths.map(depth => {
      const [net, branch] = netPressure(a, depth, factor);
      const gross = net + overburden(a, depth);
      return { tip_depth_m: depth, pressure_kpa: gross, load_kn: gross * area, branch };
    });
    // max() of the crust points keeps the first of equal loads, as Python max does.
    const crust = curve.filter(p => p.tip_depth_m <= h);
    const peak = crust.reduce((best, p) => (p.load_kn > best.load_kn ? p : best));
    const interface_ = crust.at(-1);
    // As in digitalmodel, require a descending gross punching branch and allow for
    // rounding in both pressure sums and area products.
    const drop = punchingSlope > a.crust_weight_kn_m3 && peak.load_kn - interface_.load_kn > 8 * ulp(peak.load_kn);
    return { name, peak, interface_, curve, drop };
  });
  // min() over the executed methods keeps the first of equal peaks.
  const gov = methods.reduce((best, m) => (m.peak.load_kn < best.peak.load_kn ? m : best));
  const peaks = methods.map(m => m.peak.load_kn);
  const flag = gov.drop && atLeast(a.preload_kn, gov.peak.load_kn);
  const factor = a.crust_cone_factor ?? null;

  const result = {
    governing_method: gov.name,
    peak_reaction_kn: gov.peak.load_kn,
    peak_reaction_depth_m: gov.peak.tip_depth_m,
    interface_load_kn: gov.interface_.load_kn,
    interface_depth_m: a.crust_thickness_m,
    capacity_drop: gov.drop,
    peak_load_6_34_kn: methods[0].peak.load_kn,
    peak_load_6_05_kn: k > 0 ? null : methods[1].peak.load_kn,
    spread_ratio: Math.max(...peaks) / Math.min(...peaks),
    preload_kn: a.preload_kn,
    preload_to_peak_ratio: a.preload_kn / gov.peak.load_kn,
    punch_through_margin_kn: gov.peak.load_kn - a.preload_kn,
    punch_through_flag: flag,
    crust_cone_factor: factor,
    su_crust_used_kpa: strength,
    soft_gradient_kpa_m: k,
    // Engine method order: the 6.05 factor (not established with a gradient), then ISO 19905-1 and SNAME 5-5A.
    not_established: k > 0 ? ['punching_6.05', ...NOT_ESTABLISHED] : NOT_ESTABLISHED,
    curve: gov.curve,
  };
  const numbers = [...peaks, gov.interface_.load_kn, result.preload_to_peak_ratio, ...gov.curve.map(p => p.load_kn)];
  if (!numbers.every(Number.isFinite)) throw new RefusedInput('The resistance falls outside the numeric range of this screen');

  // spudcan_clay_crust.clay_crust_screen warnings, then the screen outcome.
  const warnings = [];
  if (factor !== null && !(factor >= CONE_FACTOR_RANGE[0] && factor <= CONE_FACTOR_RANGE[1])) {
    warnings.push(`crust cone factor ${factor} is outside the stated range ${CONE_FACTOR_RANGE[0]}-${CONE_FACTOR_RANGE[1]} (TO CONFIRM)`);
  }
  if (a.crust_thickness_m / a.diameter_m > 1) {
    warnings.push('crust thicker than one spudcan diameter: outside thin-crust intent');
  }
  if (flag) {
    warnings.push('The preload reaches the governing peak in the crust and the resistance falls below it at the crust base: '
      + 'punch-through is possible. No dynamic run is made.');
  }
  return {
    result,
    method: 'Net pressure q_net(z) = min(N su_t, N su_b + 3 su_t (H - z) / D) in the crust and N su_b below it (weak-layer paper '
      + '2015, equation 6, 4 alpha = 3); with a soft-clay gradient k, N su_b becomes 6.34 su_b(z) + 0.56 k D (Hu et al. 2015, '
      + 'equation 5) and only N = 6.34 runs; gross pressure adds the effective overburden; loads are gross pressure times pi D^2 / 4. '
      + 'N = 6.34 and N = 6.05 give the method spread; the lower crust peak governs. Punch-through is flagged when the load at the '
      + 'crust base is below the peak and the preload reaches the peak.',
    references: [
      `Theoretical Study on the Effect of a Weak Layer on the Vertical Bearing Capacity of Spudcans in Clay (2015), equation 6: ${WEAK_LAYER_URL}`,
      'Hu P., Cassidy M.J., Wang D., Stanier S.A. (2015), Spudcan penetration analyses for three case histories in sand overlying clay, equation 5, for the 6.34 circular factor and the 0.56 k D gradient term (as inherited by digitalmodel spudcan.LayeredProfile and spudcan.clay_resistance_kpa)',
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'geotechnical.spudcan_clay_crust.stiff_over_soft_clay_screen',
      note: 'Research screen. The ISO 19905-1:2016 stiff-over-soft clay method (clause TO CONFIRM) and the SNAME T&RB 5-5A '
        + 'Rev 3 punching form are not established; published centrifuge or field worked cases are not established.',
    }],
    assumptions: [
      factor === null
        ? 'No thin-crust cone factor is applied: the crust strength is used as measured.'
        : `Thin-crust cone factor ${factor} multiplies the measured crust strength ${a.su_crust_kpa} kPa to ${suCrustUsed(a)} kPa.`,
      k > 0
        ? `Depths are bearing-plane depths below mudline with a flat base; constant crust strength; soft-clay gradient ${k} kPa/m, `
          + `su_b(z) = ${a.su_soft_kpa} + ${k} (z - ${a.crust_thickness_m}) kPa, with the Hu et al. (2015) equation 5 reference `
          + '6.34 su_b(z) + 0.56 k D. The 6.05 factor has no published gradient term in this screen and is not established.'
        : 'Depths are bearing-plane depths below mudline with a flat base; constant strength in each layer.',
      'Published mitigations for punch-through in a stiff crust over soft clay include preloading one leg at a time and '
        + 'perforation drilling just outside the spudcan perimeter. Education only; site measures need an investigated soil '
        + 'profile and a qualified installation assessment.',
    ],
    validity_range: [
      'Static, vertical, full circular-area screen of one stiff clay crust over soft clay; constant crust strength; soft-clay '
        + 'strength constant or linear in depth (Hu et al. 2015 equation 5 reference).',
      'Excludes dynamics, soil backflow, remoulding, cyclic loading, scour and leg interaction.',
      'No safety factor is applied; a false flag is not an installation acceptance criterion.',
      'The curve includes the mudline, nine regular crust samples, any interior branch crossing, the crust base and the soft-clay bottom. '
        + 'The peak search ends at the crust base, inclusive.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'su_crust_kpa', unit: 'kPa', low: 5, high: 300,
    basis: 'stiff seabed clay crusts are of the order of 40 to 120 kPa (digitalmodel #7713)',
    hint: 'A strength in MPa must be multiplied by 1000 and in psf divided by 20.9.',
  },
  {
    field: 'preload_kn / (pi diameter_m^2 / 4)', unit: 'kPa', low: 20, high: 1500,
    value: a => a.preload_kn / ((Math.PI / 4) * a.diameter_m * a.diameter_m),
    basis: 'jack-up spudcan bearing pressures under preload are of the order of 100 to 1,000 kPa',
    hint: 'preload_kn is in kN: a load in MN must be multiplied by 1000 and in tonnes-force by 9.81.',
  },
];

// The digitalmodel #7713 MCP contract inputs: assumed, not a published case.
const EXAMPLE = {
  diameter_m: 12,
  crust_thickness_m: 3,
  su_crust_kpa: 80,
  su_soft_kpa: 15,
  soft_bottom_m: 24,
  crust_weight_kn_m3: 7,
  soft_weight_kn_m3: 6,
  preload_kn: 30000,
};

module.exports = {
  name: 'spudcan_clay_crust_punch_through',
  listTitle: 'Clay crust punch-through',
  title: 'Spudcan punch-through, stiff clay over soft clay',
  description: 'Spudcan punch-through flag, peak kN, stiff clay crust over soft clay, two-factor spread.',
  inputSchema,
  crossCheck,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.geotechnical.spudcan_clay_crust.stiff_over_soft_clay_screen'],
  source: 'mcp-server/tools/spudcan-clay-crust-punch-through.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'independent code',
      comparator: 'digitalmodel geotechnical.spudcan_clay_crust.stiff_over_soft_clay_screen (equal on every parity value), and '
        + 'a hand check of the tool example by the weak-layer paper (2015) equation 6 with 4 alpha = 3: area pi / 4 x 12^2 = '
        + '113.097 m2; N = 6.05 peak at the mudline 6.05 x 15 + 3 x 80 x 3 / 12 = 150.75 kPa, 17 049.423 kN; crust base '
        + '6.05 x 15 + 7 x 3 = 111.75 kPa, 12 638.627 kN; N = 6.34 peak 155.1 kPa, spread 1.0289; 30 000 kN preload is '
        + '1.7596 of the peak, so punch-through is flagged. With cone factor 1.7 the crust is 136 kPa and the peak 192.75 kPa, '
        + '21 799.511 kN.',
    },
    known_limits: [
      'No comparison with a measured field or centrifuge load-penetration curve is made: the check is of the equation, not of the method.',
      'The ISO 19905-1:2016 and SNAME T&RB 5-5A stiff-over-soft formulations are not established, so no code spread is given.',
      'The thin-crust cone factor range is quoted from digitalmodel #7713 and is marked TO CONFIRM; a factor above 1 raises the crust strength and the peak.',
      'Constant crust strength; soft clay constant or linear in depth. Static and vertical only: no backflow, remoulding, cyclic loading or dynamic punch-through run.',
    ],
  },
  catalog: {
    label: { text: 'spudcan punch-through in a clay crust', intro: 'screen a jack-up spudcan on a stiff clay crust over soft clay' },
    page: {
      summary: 'Peak resistance in a thin stiff clay crust, the resistance at the crust base and the load-penetration curve of a '
        + 'jack-up spudcan, for two general-shear factors (6.34 and 6.05) with the lower peak governing, and a punch-through flag '
        + 'for the preload. Research screen, no safety factor; not an installation acceptance.',
      basis: 'weak-layer paper (2015) equation 6, as implemented by digitalmodel',
      example: 'A 12 m spudcan is preloaded to 30,000 kN on a 3 m clay crust of 80 kPa (7 kN/m³) over soft clay of 15 kPa '
        + '(6 kN/m³) to 24 m. Is punch-through flagged?',
    },
  },
};
