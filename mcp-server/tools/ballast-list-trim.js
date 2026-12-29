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

const REFERENCES = [
  'Small-weight method: sinkage w / TPM, trim change -w (x - LCF) / MCT 1 m',
  'tan(list) = TCG / GM with free-surface-corrected GM (naval_architecture.stability.list_angle_deg; EN400 3.4, '
    + '4.8.5 assumed)',
  'Free-surface correction rho i / displacement (naval_architecture.stability.free_surface_correction)',
  'Longitudinal free surface: MCT 1 m = D GM_L / L reduced by sum rho i_L / L',
];

const num = (unit, extra = {}) => ({ type: 'number', ...extra, title: `[${unit}]` });
const pos = unit => num(unit, { exclusiveMinimum: 0, maximum: 1e7 });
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
      description: 'Condition with every tank of the set empty; x from the aft perpendicular, y + starboard',
      properties: {
        displacement_t: pos('t'),
        kg_m: signed('m'),
        tcg_m: signed('m'),
        km_t_m: pos('m'),
        lcf_m: num('m', { minimum: 0, maximum: 1e4 }),
        mct_t_m_per_m: pos('t m/m'),
        tonnes_per_m_immersion: pos('t/m'),
        lbp_m: num('m', { exclusiveMinimum: 0, maximum: 1e4 }),
      },
    },
    tanks: {
      type: 'array', minItems: 1, maxItems: 20,
      items: {
        type: 'object', additionalProperties: false,
        required: ['capacity_m3', 'density_t_m3', 'x_m', 'y_m', 'z_m'],
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 40 },
          capacity_m3: pos('m3'),
          density_t_m3: num('t/m3', { exclusiveMinimum: 0, maximum: 30 }),
          x_m: signed('m'),
          y_m: signed('m'),
          z_m: signed('m'),
          i_t_m4: num('m4', { minimum: 0, maximum: 1e7 }),
          i_l_m4: num('m4', { minimum: 0, maximum: 1e7 }),
        },
      },
      description: 'Tanks filled together; i_t_m4 and i_l_m4 free-surface second moments (optional) [m4]',
    },
    fill_fractions: {
      type: 'array', minItems: 1, maxItems: 21,
      items: { type: 'number', minimum: 0, maximum: 1 },
      description: 'Fill steps, the same for every tank [dimensionless]',
    },
  },
};

const unitChecks = [];

const ulp = x => {
  if (x === 0) return Number.MIN_VALUE;
  const exp = Math.floor(Math.log2(Math.abs(x)));
  return 2 ** (exp - 52);
};

function snapFraction(f) {
  for (const edge of [0, 1]) {
    if (Math.abs(f - edge) <= 4 * ulp(1)) return edge;
  }
  return f;
}

function compute(args) {
  const h = args.hydrostatics;
  if (h.lcf_m > h.lbp_m) {
    throw new RefusedInput(`lcf_m must lie between 0 and lbp_m, got ${h.lcf_m}`);
  }
  const tanks = args.tanks.map((t, i) => ({
    name: t.name === undefined ? `tank ${i + 1}` : t.name,
    mass: t.capacity_m3 * t.density_t_m3,
    rho: t.density_t_m3,
    x: t.x_m, y: t.y_m, z: t.z_m,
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
      fill_fraction: f, added_mass_t: w, displacement_t: disp1, kg_m: kg1, tcg_m: tcg1,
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
    warnings.push('GM <= 0 at one or more fill steps: list not established there (upright small-angle relation)');
  }
  if (anyPart && tanks.some(t => t.iT === null)) {
    warnings.push('free-surface inertia not given for a part-filled tank: its free-surface correction is not included');
  }
  if (steps.some(s => s.mct_effective_t_m_per_m <= 0)) {
    warnings.push('MCT <= 0 at one or more fill steps after the longitudinal free-surface reduction: trim not established there');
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
    displacement_t: 10250, kg_m: 6, tcg_m: 0, km_t_m: 9.166666666666666, lcf_m: 50,
    mct_t_m_per_m: 1700.2083333333335, tonnes_per_m_immersion: 2050, lbp_m: 100,
  },
  tanks: [{ name: 'fwd stbd', capacity_m3: 200, density_t_m3: 1.025, x_m: 80, y_m: 5, z_m: 2 }],
  fill_fractions: [1],
};

module.exports = {
  name: 'ballast_list_trim',
  title: 'Ballast list and trim at fill steps',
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
        + '5 m to starboard gives trim -205 x 30 / 1700.208 = -0.368 m (by the head) and list atan(0.09810 / 3.0476) '
        + '= 1.73 deg, as digitalmodel tests/process_piping/test_floater_list_trim_7720.py. No published worked example '
        + 'is pinned.',
    },
    known_limits: [
      'Small-weight estimate: hydrostatics held at the reference draft.',
      'Fixed centroids and free-surface inertias; the engine\'s centroid, free-surface and hydrostatic tables are not ported.',
    ],
  },
  catalog: {
    label: { text: 'ballast list and trim', intro: 'estimate list and trim as ballast tanks fill' },
    page: {
      summary: 'List, trim, sinkage and end-draft change of a floater as a set of tanks fills, step by step, with the '
        + 'free-surface correction on GM and on the moment to change trim.',
      basis: 'small-weight method as implemented by digitalmodel',
      example: 'A 100 m box barge of 10,250 t takes 205 t of ballast in a forward starboard tank. What list and trim '
        + 'result?',
    },
  },
};
