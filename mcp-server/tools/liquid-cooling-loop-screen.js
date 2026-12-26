'use strict';

// Direct-to-chip liquid cooling loop screen: flow for the heat load, loop pressure drop, the split across
// parallel branches, the pump operating point, CDU approach, junction headroom and the ASHRAE W class.
// Port of digitalmodel.thermal.liquid_cooling_loop.liquid_cooling_loop_screen (part of digitalmodel#8058), with
// the same NIST water rows, Colebrook-White iteration, nested bisection and order of arithmetic.

const { RefusedInput } = require('./common');
const { fsum } = require('../numeric');

const DIGITALMODEL_REVISION = 'a22a5971fc9d70f6907083d3618ad4d46b298260';

const US_GALLON_M3 = 3.785411784e-3;
const LAMINAR_LIMIT_RE = 2300.0;
const TURBULENT_LIMIT_RE = 4000.0;

// liquid_cooling_loop.NIST_WATER_ISOBAR_0101325_MPA: [T degC, density kg/m3, cp J/(g K), viscosity Pa s].
const NIST = [
  [15.0, 999.103, 4.18846, 0.00113757], [16.0, 998.946, 4.18742, 0.00110808], [17.0, 998.778, 4.18646, 0.00107981],
  [18.0, 998.599, 4.18558, 0.00105267], [19.0, 998.408, 4.18478, 0.00102662], [20.0, 998.207, 4.18405, 0.00100160],
  [21.0, 997.995, 4.18339, 0.000977537], [22.0, 997.773, 4.18278, 0.000954396], [23.0, 997.541, 4.18224, 0.000932126],
  [24.0, 997.299, 4.18175, 0.000910682], [25.0, 997.048, 4.18131, 0.000890022], [26.0, 996.786, 4.18093, 0.000870109],
  [27.0, 996.516, 4.18059, 0.000850906], [28.0, 996.236, 4.18029, 0.000832378], [29.0, 995.947, 4.18004, 0.000814493],
  [30.0, 995.649, 4.17982, 0.000797222], [31.0, 995.343, 4.17964, 0.000780535], [32.0, 995.028, 4.17950, 0.000764407],
  [33.0, 994.705, 4.17939, 0.000748811], [34.0, 994.373, 4.17931, 0.000733725], [35.0, 994.033, 4.17926, 0.000719126],
  [36.0, 993.685, 4.17924, 0.000704992], [37.0, 993.330, 4.17924, 0.000691304], [38.0, 992.966, 4.17928, 0.000678042],
  [39.0, 992.595, 4.17933, 0.000665189], [40.0, 992.216, 4.17941, 0.000652729], [41.0, 991.830, 4.17952, 0.000640644],
  [42.0, 991.437, 4.17964, 0.000628919], [43.0, 991.036, 4.17979, 0.000617541], [44.0, 990.628, 4.17996, 0.000606496],
  [45.0, 990.213, 4.18014, 0.000595769], [46.0, 989.791, 4.18035, 0.000585350], [47.0, 989.362, 4.18057, 0.000575226],
  [48.0, 988.926, 4.18081, 0.000565386], [49.0, 988.484, 4.18107, 0.000555820], [50.0, 988.035, 4.18134, 0.000546516],
  [51.0, 987.579, 4.18163, 0.000537467], [52.0, 987.117, 4.18194, 0.000528661], [53.0, 986.649, 4.18226, 0.000520091],
  [54.0, 986.174, 4.18260, 0.000511748], [55.0, 985.693, 4.18296, 0.000503625], [56.0, 985.206, 4.18333, 0.000495712],
  [57.0, 984.712, 4.18371, 0.000488004], [58.0, 984.213, 4.18411, 0.000480493], [59.0, 983.707, 4.18452, 0.000473172],
  [60.0, 983.196, 4.18495, 0.000466035],
];
const WATER_SOURCE = 'NIST Chemistry WebBook SRD 69, Thermophysical Properties of Fluid Systems, '
  + 'water, isobar 0.101325 MPa, 15 to 60 degC (retrieved 2026-12-26)';
const ASHRAE_W_CLASSES = [['W17', 17.0], ['W27', 27.0], ['W32', 32.0], ['W40', 40.0], ['W45', 45.0]];
const ASHRAE_SOURCE = 'ASHRAE TC9.9 liquid-cooling classes W17 to W45 and W+, cited by class name '
  + '(class number = upper facility water supply temperature, degC)';
const NOTICE = 'Screening estimate for a direct-to-chip loop before CFD; not a design. '
  + 'Check header, CDU and quick-disconnect losses and the vendor cold-plate data.';

const num = (lo, hi, description, exclusive = true) => ({
  type: 'number', ...(exclusive ? { exclusiveMinimum: lo } : { minimum: lo }), maximum: hi, description,
});

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['it_load_kw', 'supply_temp_c', 'target_dt_c', 'branches'],
  properties: {
    it_load_kw: num(0, 5000, 'Heat carried by the loop [kW]'),
    supply_temp_c: num(15, 60, 'Loop supply temperature [degC]', false),
    target_dt_c: num(0, 30, 'Loop temperature rise [K]'),
    coolant: { enum: ['water', 'stated'], default: 'water', description: 'water uses the NIST rows; stated needs the four coolant_ fields' },
    coolant_density_kg_m3: num(0, 2000, 'Stated coolant density [kg/m3]'),
    coolant_cp_j_kgk: num(0, 10000, 'Stated coolant specific heat [J/(kg K)]'),
    coolant_viscosity_pa_s: num(0, 1, 'Stated coolant dynamic viscosity [Pa s]'),
    coolant_source: { type: 'string', minLength: 1, maxLength: 200, description: 'Source of the stated properties' },
    branches: {
      type: 'array', minItems: 1, maxItems: 8, description: 'Parallel branches between one supply and one return header',
      items: {
        type: 'object', additionalProperties: false, required: ['segments'],
        properties: {
          segments: {
            type: 'array', minItems: 1, maxItems: 10,
            items: {
              type: 'object', additionalProperties: false, required: ['length_m', 'diameter_m', 'roughness_m'],
              properties: {
                length_m: num(0, 1000, 'Segment length [m]'),
                diameter_m: num(0, 1, 'Internal diameter [m]'),
                roughness_m: num(0, 0.01, 'Wall roughness [m]', false),
              },
            },
          },
          k_factor: num(0, 1000, 'Sum of minor-loss K at the first segment velocity [-]', false),
          k_per_segment: { type: 'array', minItems: 1, maxItems: 10, items: num(0, 1000, 'K of one segment [-]', false) },
        },
      },
    },
    coldplate_thermal_resistance_c_per_w: num(0, 10, 'Cold plate, junction to local coolant [K/W]'),
    chip_power_w: num(0, 5000, 'Power of the hottest chip on one cold plate [W]'),
    junction_limit_c: num(0, 150, 'Allowed junction temperature [degC]'),
    facility_supply_temp_c: num(0, 60, 'Facility water supply to the CDU [degC]', false),
    pump_curve: {
      type: 'array', minItems: 2, maxItems: 20, description: 'Pump curve points [flow L/min, pressure kPa]',
      items: { type: 'array', minItems: 2, maxItems: 2, items: num(0, 100000, 'flow L/min or pressure kPa', false) },
    },
  },
};

const STATED = ['coolant_density_kg_m3', 'coolant_cp_j_kgk', 'coolant_viscosity_pa_s', 'coolant_source'];

function crossCheck(a) {
  if (a.coolant === 'stated') {
    const missing = STATED.find(f => a[f] === undefined);
    if (missing) return `${missing}: required with coolant stated`;
  } else {
    const extra = STATED.find(f => a[f] !== undefined);
    if (extra) return `${extra}: only with coolant stated`;
    const mean = a.supply_temp_c + a.target_dt_c / 2.0;
    if (mean > 60) return 'target_dt_c: the mean coolant temperature must be within the tabulated 15 to 60 degC';
  }
  for (const [i, b] of a.branches.entries()) {
    if ((b.k_factor === undefined) === (b.k_per_segment === undefined)) {
      return `branches.${i}: give k_factor or k_per_segment, one of them`;
    }
    if (b.k_per_segment !== undefined && b.k_per_segment.length !== b.segments.length) {
      return `branches.${i}.k_per_segment: ${b.k_per_segment.length} K values for ${b.segments.length} segments`;
    }
    for (const [j, s] of b.segments.entries()) {
      if (s.roughness_m / s.diameter_m >= 0.1) return `branches.${i}.segments.${j}: roughness / diameter must be below 0.1`;
    }
  }
  if (a.pump_curve) {
    const pts = [...a.pump_curve].map(p => [p[0], p[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i][0] <= pts[i - 1][0]) return 'pump_curve: flows must be distinct';
      if (pts[i][1] > pts[i - 1][1]) return 'pump_curve: pressure must not rise with flow';
    }
  }
  return null;
}

// liquid_cooling_loop.water_properties
function waterProperties(t) {
  let lo;
  let hi;
  for (let i = 0; i + 1 < NIST.length; i += 1) {
    [lo, hi] = [NIST[i], NIST[i + 1]];
    if (lo[0] <= t && t <= hi[0]) break;
  }
  const w = (t - lo[0]) / (hi[0] - lo[0]);
  const [rho, cp, mu] = [1, 2, 3].map(k => lo[k] + w * (hi[k] - lo[k]));
  return { density_kg_m3: rho, cp_j_kgk: cp * 1000.0, dynamic_viscosity_pa_s: mu };
}

function ashraeClass(t) {
  for (const [name, upper] of ASHRAE_W_CLASSES) if (t <= upper) return name;
  return 'W+';
}

// common.hydraulics.swamee_jain_friction_factor and water_pipelines.rising_main.colebrook_white_friction_factor
function colebrook(re, rr) {
  if (re < LAMINAR_LIMIT_RE) return 64.0 / re;
  let x = 1.0 / Math.sqrt(0.25 / Math.log10(rr / 3.7 + 5.74 / re ** 0.9) ** 2);
  for (let n = 0; n < 100; n += 1) {
    const xNew = -2.0 * Math.log10(rr / 3.7 + 2.51 * x / re);
    if (Math.abs(xNew - x) < 1e-13 * x) {
      x = xNew;
      return 1.0 / (x * x);
    }
    x = xNew;
  }
  throw new Error('Colebrook-White iteration did not converge');
}

function segmentState(q, [length, d, rough, k], rho, mu) {
  const v = q / (Math.PI * d * d / 4.0);
  const re = rho * v * d / mu;
  const f = colebrook(re, rough / d);
  return [v, re, f, (f * length / d + k) * rho * v * v / 2.0];
}

function branchDp(q, branch, rho, mu) {
  if (q <= 0) return 0.0;
  return fsum(branch.map(s => segmentState(q, s, rho, mu)[3]));
}

function bisect(fun, target, lo0, hi0) {
  let [lo, hi] = [lo0, hi0];
  let found = false;
  for (let n = 0; n < 200; n += 1) {
    if (fun(hi) >= target) {
      found = true;
      break;
    }
    hi *= 2.0;
  }
  if (!found) throw new RefusedInput('branches: no flow found for the stated pressure drop');
  for (let n = 0; n < 200; n += 1) {
    const mid = 0.5 * (lo + hi);
    if (mid === lo || mid === hi) break;
    if (fun(mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

function split(totalQ, branches, rho, mu) {
  if (branches.length === 1) return [[totalQ], branchDp(totalQ, branches[0], rho, mu)];
  const flowAt = dp => branches.map(b => bisect(q => branchDp(q, b, rho, mu), dp, 0.0, totalQ));
  const dpHi = Math.max(...branches.map(b => branchDp(totalQ, b, rho, mu)));
  const dp = bisect(p => fsum(flowAt(p)), totalQ, 0.0, dpHi);
  const flows = flowAt(dp);
  const scale = totalQ / fsum(flows);
  return [flows.map(q => q * scale), dp];
}

function interp(pts, x) {
  for (let i = 0; i + 1 < pts.length; i += 1) {
    const [[x0, y0], [x1, y1]] = [pts[i], pts[i + 1]];
    if (x0 <= x && x <= x1) return y0 + (x - x0) / (x1 - x0) * (y1 - y0);
  }
  throw new RefusedInput('pump_curve: flow outside the pump curve');
}

function compute(a) {
  const loadW = a.it_load_kw * 1000.0;
  const tSup = a.supply_temp_c;
  const dt = a.target_dt_c;
  const tRet = tSup + dt;
  const mean = tSup + dt / 2.0;
  const stated = a.coolant === 'stated';
  const props = stated
    ? { density_kg_m3: a.coolant_density_kg_m3, cp_j_kgk: a.coolant_cp_j_kgk, dynamic_viscosity_pa_s: a.coolant_viscosity_pa_s }
    : waterProperties(mean);
  const { density_kg_m3: rho, cp_j_kgk: cp, dynamic_viscosity_pa_s: mu } = props;
  const branches = a.branches.map(b => b.segments.map((s, j) => [s.length_m, s.diameter_m, s.roughness_m,
    b.k_per_segment ? b.k_per_segment[j] : (j === 0 ? b.k_factor : 0.0)]));
  const pts = a.pump_curve ? [...a.pump_curve].map(p => [p[0], p[1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1]) : null;

  // thermal.liquid_cooling.coolant_flow
  const m = loadW / (cp * (tRet - tSup));
  const q = m / rho;
  const totalLpm = q * 60000.0;
  const [flows, dp] = split(q, branches, rho, mu);
  const flags = [];
  const notEstablished = ['header, CDU and quick-disconnect pressure losses (not modelled)'];
  const branchRows = flows.map((qi, i) => {
    const segments = branches[i].map((s, j) => {
      const [v, re, f, dps] = segmentState(qi, s, rho, mu);
      const regime = re < LAMINAR_LIMIT_RE ? 'laminar' : re < TURBULENT_LIMIT_RE ? 'transitional' : 'turbulent';
      if (regime === 'transitional') {
        flags.push(`branch ${i} segment ${j}: transitional flow (Re = ${re.toFixed(0)}); Colebrook value used, friction not established`);
      }
      return { velocity_m_s: v, reynolds: re, friction_factor: f, regime, pressure_drop_kpa: dps / 1000.0 };
    });
    return {
      flow_lpm: qi * 60000.0, flow_gpm: qi / US_GALLON_M3 * 60.0, flow_fraction: qi / q,
      pressure_drop_kpa: branchDp(qi, branches[i], rho, mu) / 1000.0, segments,
    };
  });
  let imbalance = 1.0;
  if (branches.length > 1) {
    const fr = branchRows.map(r => r.flow_fraction);
    imbalance = Math.max(...fr) / Math.min(...fr);
  }

  let pump = {
    flow_lpm: null, flow_gpm: null, pressure_kpa: null, required_flow_lpm: null, flow_margin_pct: null, meets_required_flow: null,
  };
  if (pts === null) {
    notEstablished.push('pump operating point (no pump_curve given)');
  } else {
    const gap = qLpm => {
      const qq = qLpm / 60000.0;
      const sysKpa = qq <= 0 ? 0.0 : split(qq, branches, rho, mu)[1] / 1000.0;
      return interp(pts, qLpm) - sysKpa;
    };
    let [lo, hi] = [pts[0][0], pts[pts.length - 1][0]];
    if (gap(lo) < 0 || gap(hi) > 0) {
      flags.push('pump curve does not cross the system curve inside its flow range');
      notEstablished.push('pump operating point (curves do not cross in the given range)');
    } else {
      for (let n = 0; n < 200; n += 1) {
        const mid = 0.5 * (lo + hi);
        if (mid === lo || mid === hi) break;
        if (gap(mid) > 0) lo = mid;
        else hi = mid;
      }
      const qOp = 0.5 * (lo + hi);
      const need = totalLpm;
      pump = {
        flow_lpm: qOp, flow_gpm: qOp / 60000.0 / US_GALLON_M3 * 60.0, pressure_kpa: interp(pts, qOp),
        required_flow_lpm: need, flow_margin_pct: (qOp - need) / need * 100.0, meets_required_flow: qOp >= need,
      };
      if (qOp < need) flags.push(`pump delivers ${qOp.toFixed(1)} L/min against ${need.toFixed(1)} L/min required`);
    }
  }

  let tj = null;
  let headroom = null;
  const rCp = a.coldplate_thermal_resistance_c_per_w;
  if (rCp !== undefined && a.chip_power_w !== undefined) {
    tj = tRet + rCp * a.chip_power_w;
    if (a.junction_limit_c !== undefined) {
      headroom = a.junction_limit_c - tj;
      if (headroom < 0) flags.push(`junction ${tj.toFixed(1)} degC exceeds the ${a.junction_limit_c.toFixed(1)} degC limit`);
    } else {
      notEstablished.push('junction headroom (no junction_limit_c given)');
    }
  } else {
    notEstablished.push('junction temperature (needs coldplate_thermal_resistance_c_per_w and chip_power_w)');
  }
  let approach = null;
  const tFac = a.facility_supply_temp_c;
  if (tFac === undefined) {
    notEstablished.push('CDU approach temperature (no facility_supply_temp_c given)');
  } else {
    approach = tSup - tFac;
    if (approach <= 0) flags.push('loop supply is not above the facility supply: no CDU approach');
  }
  const [classT, basis] = tFac !== undefined ? [tFac, 'facility_supply_temp_c'] : [tSup, 'supply_temp_c'];
  const source = stated ? a.coolant_source : WATER_SOURCE;

  return {
    result: {
      coolant: stated ? 'stated coolant' : 'water',
      coolant_evaluated_at_c: mean,
      density_kg_m3: rho,
      cp_j_kgk: cp,
      dynamic_viscosity_pa_s: mu,
      mass_flow_kg_s: m,
      total_flow_lpm: totalLpm,
      total_flow_gpm: q / US_GALLON_M3 * 60.0,
      loop_pressure_drop_kpa: dp / 1000.0,
      flow_imbalance_ratio: imbalance,
      branches: branchRows,
      pump_flow_lpm: pump.flow_lpm,
      pump_flow_gpm: pump.flow_gpm,
      pump_pressure_kpa: pump.pressure_kpa,
      pump_flow_margin_pct: pump.flow_margin_pct,
      pump_meets_required_flow: pump.meets_required_flow,
      return_temp_c: tRet,
      approach_temp_k: approach,
      junction_temp_c: tj,
      junction_headroom_k: headroom,
      ashrae_class: ashraeClass(classT),
      ashrae_temperature_c: classT,
      ashrae_temperature_basis: basis,
      not_established: notEstablished,
    },
    method: 'Energy balance Q = m cp dT with the coolant at the mean of supply and return temperature (water: NIST '
      + 'SRD 69 rows, 15 to 60 degC, linear between rows). Segment dp = (f L/D + K) rho V^2/2 with the Darcy f from '
      + 'Colebrook-White (64/Re below Re 2300; 2300 to 4000 flagged). Parallel branches share one pressure drop, '
      + 'found by nested bisection so the branch flows sum to the total. The pump point is the tabulated curve '
      + 'crossing the system curve of the same branches (closed loop, no static head). T_j = T_return + R P. '
      + 'ASHRAE W class by name for the facility supply (or the loop supply). Header and CDU losses are not modelled.',
    references: [
      source,
      'Colebrook (1939), J. Inst. Civ. Eng. 11, 133-156: Colebrook-White friction',
      'Darcy-Weisbach with minor losses; K values are caller supplied',
      ASHRAE_SOURCE,
    ],
    citations: [{
      code_id: 'digitalmodel', publisher: 'digitalmodel', revision: DIGITALMODEL_REVISION,
      section: 'thermal.liquid_cooling_loop.liquid_cooling_loop_screen',
      note: 'NIST water rows, Colebrook-White, Darcy-Weisbach and the ASHRAE TC9.9 class names, as implemented in digitalmodel (#8058).',
    }],
    assumptions: [
      NOTICE,
      `Coolant properties at the mean temperature ${mean} degC${stated ? `, as stated (${a.coolant_source})` : ''}.`,
      'Minor-loss K values are the caller\'s; none is built in.',
      'Glycol mixture properties are not established: a glycol loop needs its stated properties and source.',
    ],
    validity_range: [
      'Water: mean coolant temperature 15 to 60 degC (the NIST rows).',
      'Parallel branches between one supply and one return header; header, CDU and quick-disconnect losses are not modelled.',
      'Closed loop without static head; pump efficiency and power are not computed.',
    ],
    warnings: [...flags, ...notEstablished.map(x => `not established: ${x}`)],
  };
}

// An invented 100 kW rack loop: two equal branches of 10 m of 25 mm smooth tube, K 5 each, water from 30 degC.
const EXAMPLE = {
  it_load_kw: 100, supply_temp_c: 30, target_dt_c: 10,
  branches: [
    { segments: [{ length_m: 10, diameter_m: 0.025, roughness_m: 0.0000015 }], k_factor: 5 },
    { segments: [{ length_m: 10, diameter_m: 0.025, roughness_m: 0.0000015 }], k_factor: 5 },
  ],
};

module.exports = {
  name: 'liquid_cooling_loop_screen',
  title: 'Direct-to-chip liquid cooling loop screen',
  description: 'Flow, pressure drop, branch split, pump point, CDU approach, junction headroom and ASHRAE W class of a '
    + 'direct-to-chip cooling loop before CFD; water by NIST rows, Colebrook-White friction.',
  inputSchema,
  crossCheck,
  compute,
  portedFrom: ['digitalmodel.thermal.liquid_cooling_loop.liquid_cooling_loop_screen'],
  source: 'mcp-server/tools/liquid-cooling-loop-screen.js',
  links: {},
  example: EXAMPLE,
  catalog: {
    label: { text: 'direct-to-chip cooling loop', intro: 'screen a direct-to-chip liquid cooling loop' },
    page: {
      summary: 'Coolant flow for a rack heat load, the loop and branch pressure drops by Colebrook-White, the pump '
        + 'operating point, CDU approach, junction headroom and the ASHRAE TC9.9 W class of a direct-to-chip loop.',
      basis: 'NIST water properties, Colebrook-White and Darcy-Weisbach, ASHRAE TC9.9 class names, as ported by digitalmodel',
      example: 'A 100 kW rack loop has two equal branches of 10 m of 25 mm tube, water from 30 degC with a 10 K rise. What flow and pressure drop?',
    },
  },
};
