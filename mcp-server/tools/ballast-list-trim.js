'use strict';

// List, trim and draft change of a tank set at fill steps (small-weight estimate, screening).
// Port of digitalmodel.process_piping.floater_screen.ballast_list_trim (digitalmodel #7720), fixed centroids and
// fixed free-surface inertias only:
//   W = sum f m_full; D1 = D0 + W; KG1 = (D0 KG0 + sum w z) / D1; TCG1 = (D0 TCG0 + sum w y) / D1
//   FSC = sum rho i_T / D1 (part-filled tanks only); GM = KM_T - KG1 - FSC; list = atan2(TCG1, GM)
//   MCT_eff = MCT - sum rho i_L / L; trim = -sum w (x - LCF) / MCT_eff (+ by the stern); sinkage = W / TPM
//   aft = sinkage + trim LCF / L; fwd = sinkage - trim (L - LCF) / L
// The engine's centroid_table, free_surface_table and hydrostatic_table inputs are not ported (tools/list budget).
const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { ulp } = require('../numeric');

const MAX_DENSITY = 30; // t/m3, upper bound of this screen

const REFERENCES = [
  'Small-weight method: sinkage w / TPM, trim change -w (x - LCF) / MCT 1 m',
  'tan(list) = TCG / GM with free-surface-corrected GM (naval_architecture.stability.list_angle_deg; EN400 3.4, '
    + '4.8.5 assumed)',
  'Free-surface correction rho i / displacement (naval_architecture.stability.free_surface_correction)',
  'Longitudinal free surface: MCT 1 m = D GM_L / L reduced by sum rho i_L / L',
];

const num = (unit, extra = {}) => ({ type: 'number', ...extra, description: `[${unit}]` });
const pos = unit => num(unit, { exclusiveMinimum: 0, maximum: 1e6 });
const signed = unit => num(unit, { minimum: -1e4, maximum: 1e4 });

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['hydrostatics', 'tanks', 'fill_fractions'],
  properties: {
    hydrostatics: {
      type: 'object',
      additionalProperties: false,
      required: ['displacement_t', 'kg_m', 'tcg_m', 'km_t_m', 'lcf_m', 'mct_t_m_per_m', 'tonnes_per_m_immersion', 'lbp_m'],
      properties: {
        displacement_t: pos('t'),
        kg_m: signed('m'),
        tcg_m: signed('m'),
        km_t_m: pos('m'),
        lcf_m: num('m', { minimum: 0, maximum: 1e4 }),
        mct_t_m_per_m: pos('t m/m'),
        tonnes_per_m_immersion: pos('t/m'),
        lbp_m: pos('m'),
      },
    },
    tanks: {
      type: 'array', minItems: 1, maxItems: 20,
      items: {
        type: 'object', additionalProperties: false,
        required: ['capacity_m3', 'density_t_m3', 'cx_m', 'cy_m', 'cz_m'],
        properties: {
          tank: { type: 'string', minLength: 1, maxLength: 40, pattern: '\\S' },
          capacity_m3: pos('m3'),
          density_t_m3: num('t/m3', { exclusiveMinimum: 0, maximum: MAX_DENSITY }),
          cx_m: signed('m'),
          cy_m: signed('m'),
          cz_m: signed('m'),
          i_t_m4: num('m4', { minimum: 0, maximum: 1e6 }),
          i_l_m4: num('m4', { minimum: 0, maximum: 1e6 }),
        },
      },
    },
    fill_fractions: {
      type: 'array', minItems: 1, maxItems: 21,
      items: { type: 'number', minimum: 0, maximum: 1 },
      description: '[dimensionless]',
    },
  },
};

const unitChecks = [];

// Finite fill fractions validated by compute. The engine snaps only within four ulps
// of an endpoint, a tighter upper bound than the shared inclusive range tolerance.
function snapFraction(f) {
  for (const edge of [0, 1]) {
    if (Math.abs(f - edge) <= 4 * ulp(1)) return edge;
  }
  if (f > 1) throw new RefusedInput(`fill_fractions must lie between 0 and 1, got ${f}`);
  return f;
}

// Accept the same JSON object on direct calls and tools/call. Hydrostatics, tank
// measurements and fill fractions must be finite numbers in the schema ranges.
// Only the optional, nonblank tank label is text. LCF cannot exceed LBP.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const h = args.hydrostatics;
  // Enforce the exact cap even inside the shared validator's rounding tolerance.
  const dense = args.tanks.findIndex(t => t.density_t_m3 > MAX_DENSITY);
  if (dense >= 0) {
    throw new RefusedInput(`tanks.${dense}.density_t_m3: must be at most ${MAX_DENSITY} t/m3, got ${args.tanks[dense].density_t_m3}`);
  }
  if (h.lcf_m > h.lbp_m) {
    throw new RefusedInput(`lcf_m must lie between 0 and lbp_m, got ${h.lcf_m}`);
  }
  const tanks = args.tanks.map((t, i) => ({
    name: t.tank === undefined ? `tank ${i + 1}` : t.tank,
    mass: t.capacity_m3 * t.density_t_m3,
    rho: t.density_t_m3,
    x: t.cx_m, y: t.cy_m, z: t.cz_m,
    iT: t.i_t_m4 === undefined ? null : t.i_t_m4,
    iL: t.i_l_m4 === undefined ? null : t.i_l_m4,
  }));
  const fractions = args.fill_fractions.map(snapFraction);
  const disp0 = h.displacement_t;
  const length = h.lbp_m;
  const steps = fractions.map(f => {
    const masses = tanks.map(t => f * t.mass);
    const w = masses.reduce((s, m) => s + m, 0);
    const disp1 = disp0 + w;
    const sinkage = w / h.tonnes_per_m_immersion;
    const kg1 = (disp0 * h.kg_m + tanks.reduce((s, t, k) => s + masses[k] * t.z, 0)) / disp1;
    const tcg1 = (disp0 * h.tcg_m + tanks.reduce((s, t, k) => s + masses[k] * t.y, 0)) / disp1;
    const part = f > 0 && f < 1;
    const fsc = tanks.reduce((s, t) => s + (part && t.iT !== null ? t.rho * t.iT : 0), 0) / disp1;
    let gm = h.km_t_m - kg1 - fsc;
    if (Math.abs(gm) <= 4 * ulp(Math.max(h.km_t_m, Math.abs(kg1), fsc))) gm = 0;
    const fsLong = tanks.reduce((s, t) => s + (part && t.iL !== null ? t.rho * t.iL : 0), 0);
    const reduction = fsLong / length;
    let mct = h.mct_t_m_per_m - reduction;
    if (Math.abs(mct) <= 4 * ulp(Math.max(h.mct_t_m_per_m, reduction))) mct = 0;
    const step = {
      fill_fraction: f, ballast_mass_t: w, displacement_t: disp1, kg_m: kg1, tcg_m: tcg1,
      free_surface_correction_m: fsc, gm_t_m: gm, free_surface_correction_long_m: fsLong / disp1,
      mct_effective_t_m_per_m: mct, sinkage_m: sinkage, mass_ratio: w / disp0,
    };
    if (mct > 0) {
      const trim = -tanks.reduce((s, t, k) => s + masses[k] * (t.x - h.lcf_m), 0) / mct;
      Object.assign(step, {
        trim_change_m: trim, trim_status: 'estimate',
        draft_change_aft_m: sinkage + trim * h.lcf_m / length,
        draft_change_fwd_m: sinkage - trim * (length - h.lcf_m) / length,
      });
    } else {
      Object.assign(step, {
        trim_change_m: null, draft_change_aft_m: null, draft_change_fwd_m: null, trim_status: 'not established',
      });
    }
    if (gm > 0) {
      step.list_deg = Math.atan2(tcg1, gm) * 180 / Math.PI;
      step.list_status = 'estimate';
    } else {
      step.list_deg = null;
      step.list_status = 'not established';
    }
    return step;
  });
  for (const s of steps) {
    for (const v of Object.values(s)) {
      if (typeof v === 'number' && !Number.isFinite(v)) {
        throw new RefusedInput('The list and trim fall outside the numeric range of this screen');
      }
    }
  }
  const anyPart = fractions.some(f => f > 0 && f < 1);
  const warnings = [];
  if (steps.some(s => s.gm_t_m <= 0)) {
    warnings.push('GM <= 0 at one or more fill steps');
  }
  if (anyPart && tanks.some(t => t.iT === null)) {
    warnings.push('free-surface inertia not given for a part-filled tank: its free-surface correction is not included');
  }
  if (steps.some(s => s.mct_effective_t_m_per_m <= 0)) {
    warnings.push('MCT <= 0 at one or more fill steps after the longitudinal free-surface reduction');
  }
  if (anyPart && tanks.some(t => t.iL === null)) {
    warnings.push('longitudinal free-surface inertia not given for a part-filled tank: its reduction of MCT is not included');
  }
  return {
    result: { tanks: tanks.map(t => t.name), steps },
    method: 'Small-weight method at each fill step: sinkage W / TPM, trim -sum w (x - LCF) / MCT_eff (+ by the stern), '
      + 'list atan(TCG / GM) with GM = KM_T - KG - sum rho i_T / D (+ to starboard).',
    references: REFERENCES,
    assumptions: [
      'hydrostatics are for the condition with the tank set empty',
      'KM_T, LCF, MCT and TPM held at the reference draft (small-weight method)',
      'tank centroids fixed at the given points; no shift with fill level',
      'free-surface inertias fixed at the given values and applied only to part-filled steps; '
        + 'longitudinal free surface reduces MCT only for tanks given i_l_m4',
      'trim + by the stern, list + to starboard, x from the aft perpendicular',
    ],
    validity_range: [
      'An estimate for small added weights at small angles; large weights, large angles and deck-edge immersion are '
        + 'not established by this tool.',
      'Centroid tables, free-surface tables and a hydrostatic table by displacement are held by digitalmodel '
        + 'ballast_list_trim and are not inputs of this tool.',
    ],
    warnings,
  };
}

const EXAMPLE = {
  hydrostatics: {
    displacement_t: 10250, kg_m: 6, tcg_m: 0, km_t_m: 9.166666666666668, lcf_m: 50,
    mct_t_m_per_m: 16724.583333333332, tonnes_per_m_immersion: 2050, lbp_m: 100,
  },
  tanks: [{ tank: 'fwd stbd', capacity_m3: 200, density_t_m3: 1.025, cx_m: 80, cy_m: 5, cz_m: 2 }],
  fill_fractions: [1],
};

module.exports = {
  name: 'ballast_list_trim',
  title: 'Ballast list and trim at fill steps',
  listTitle: 'Ballast list and trim',
  listDescription: 'Per fill step (hydrostatics tanks empty; x from AP, y + stbd); small-weight, free-surface corrected.',
  description: 'List, trim and draft change as a tank set fills: small-weight method, free-surface corrected GM and MCT.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  portedFrom: ['digitalmodel.process_piping.floater_screen.ballast_list_trim'],
  source: 'mcp-server/tools/ballast-list-trim.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Box barge 100 x 20 x 5 m at 1.025 t/m3 (assumed inputs): 205 t filled 30 m forward of the LCF and '
        + '5 m to starboard gives trim -205 x 30 / 16724.58 = -0.368 m (by the head) and list atan(0.09804 / 3.2451) '
        + '= 1.73 deg, as the digitalmodel list-and-trim tests of #7720. No published worked example '
        + 'is pinned.',
    },
    known_limits: [
      'Small-weight estimate: hydrostatics held at the reference draft.',
      `Tank density must be positive and at most ${MAX_DENSITY} t/m3.`,
      'Fixed centroids and free-surface inertias; the engine\'s centroid, free-surface and hydrostatic tables are not ported.',
    ],
  },
  catalog: {
    label: { text: 'ballast list and trim', intro: 'estimate list and trim as ballast tanks fill' },
    page: {
      summary: 'List, trim, sinkage and end-draft change of a floater as a set of tanks fills, step by step, with the '
        + 'free-surface correction on GM and on the moment to change trim.',
      basis: 'small-weight method as implemented by digitalmodel',
      example: 'A 100 m box barge of 10,250 t fills a 200 cubic metre seawater tank 80 m from the aft perpendicular and 5 m to '
        + 'starboard. What list and trim result?',
    },
  },
};
