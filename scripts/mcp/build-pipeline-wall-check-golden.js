#!/usr/bin/env node
'use strict';
// Golden cases for pipeline_wall_check (issue #583), by hand calculation, never from the workflow:
// burst, propagating buckle and specific gravity walls in closed form; the collapse wall by a separate
// bisection on the assumed API RP 1111 equations (9) and (10). Criteria and references follow the workflow.
// Writes tests/js/fixtures/mcp-golden/pipeline_wall_check.json.
//
//   node scripts/mcp/build-pipeline-wall-check-golden.js
const fs = require('fs');
const path = require('path');
const { calculate } = require('../../mcp-server/server');

const RHO_W = 1025;
const G = 9.81;
const T_MIN = 0.001;
// Hand-solve just inside the strict passing boundary, allowing for floating-point evaluation.
const STRICT_TARGET = 1 - 1e-9 - 1e-14;
const CRITERIA = {
  burst: 'design pressure ≤ MAOP (DNV-OS-F101, October 2013, Section 5 factors assumed). Utilisation = design_pressure_to_maop',
  collapse: 'water pressure ≤ f_o p_c (API RP 1111, 2009, equations (9) and (10) assumed, no ovality). Utilisation = water pressure / allowable',
  propagating_buckle: 'water pressure < 0.80 p_p (API RP 1111, 2009, 4.3.2.3, equation (18) and factor assumed). At or above this limit, assess buckle arrestors or a thicker wall. Utilisation = external_to_arrestor_limit_ratio',
  specific_gravity: 'specific gravity > 1, so the pipe sinks with minimum contents. Utilisation = 1 / specific gravity. Weight basis assumed from DNV-RP-F109 clauses 1.5 and 2.3. On-bottom stability is not assessed',
};

const REFERENCES = [
  'DNV-OS-F101 (October 2013) Section 5 pressure containment factors assumed for burst.',
  'API RP 1111 (2009) equations (9) and (10) and collapse factors assumed for external pressure.',
  'API RP 1111 (2009) Section 4.3.2.3, equation (18) and arrestor factor 0.80 assumed for propagating buckle.',
  'DNV-RP-F109 (October 2010, amended November 2011) clauses 1.5 and 2.3 assumed for submerged weight.',
];
const TOOLS = { burst: 'pipe_pressure_containment_dnv', collapse: 'pipe_collapse', propagating_buckle: 'propagating_buckle', specific_gravity: 'submerged_pipe_weight' };
const BISECT = 'passing wall by bisection to double precision, other inputs held';
const FLOOR = 'at most the tool minimum wall of 0.001 m';

function hand(a) {
  const D = a.outside_diameter_m;
  const t = a.wall_thickness_m;
  const pw = RHO_W * G * a.water_depth_m / 1e6;
  // Burst, DNV: k = gamma_SC (normal, high), 1.03 gamma_SC (low); gamma_inc 1.1, gamma_m 1.15, alpha_U 0.96.
  const gsc = { low: 1.046, normal: 1.138, high: 1.308 }[a.safety_class];
  const k = a.safety_class === 'low' ? gsc * 1.03 : gsc;
  const fcb = Math.min(a.smys_mpa * 0.96, a.smts_mpa * 0.96 / 1.15);
  const pbAt = tt => 2 * tt / (D - tt) * fcb * 2 / Math.sqrt(3);
  const pbNeed = a.design_pressure_mpa * 1.1 * 1.15 * k;
  const burst = { u: pbNeed / pbAt(t), t: Math.max(T_MIN, pbNeed * D / (2 * fcb * 2 / Math.sqrt(3) + pbNeed)) };
  // Collapse, API RP 1111 (10) and (9): p_w <= f_o p_c.
  const fo = a.manufacturing === 'DSAW' ? 0.6 : 0.7;
  const pc = tt => { const py = 2 * a.smys_mpa * tt / D; const pe = 2 * 207000 * (tt / D) ** 3 / (1 - 0.09); return py * pe / Math.sqrt(py ** 2 + pe ** 2); };
  let lo = T_MIN; let hi = Math.min(0.25, D / 2 * (1 - 1e-9));
  let tc = T_MIN;
  if (pw / (fo * pc(T_MIN)) > 1) {
    for (;;) { const mid = (lo + hi) / 2; if (mid === lo || mid === hi) break; if (pw / (fo * pc(mid)) <= 1) hi = mid; else lo = mid; }
    tc = hi;
  }
  const collapse = { u: pw / (fo * pc(t)), t: tc };
  // For both strict limits solve at utilisation STRICT_TARGET (1/SG for sinking).
  const buckle = { u: pw / (0.8 * 24 * a.smys_mpa * (t / D) ** 2.4), t: Math.max(T_MIN, D * (pw / (19.2 * a.smys_mpa * STRICT_TARGET)) ** (1 / 2.4)) };
  const Dc = D + 2 * a.coating_thickness_m;
  const massAt = tt => { const di = D - 2 * tt; return a.steel_density_kg_m3 * (D ** 2 - di ** 2) + a.coating_density_kg_m3 * (Dc ** 2 - D ** 2) + a.contents_density_kg_m3 * di ** 2; };
  const sg = massAt(t) / (RHO_W * Dc ** 2);
  const rhs = RHO_W * Dc ** 2 / STRICT_TARGET - a.coating_density_kg_m3 * (Dc ** 2 - D ** 2) - a.contents_density_kg_m3 * D ** 2;
  const di2 = D ** 2 - rhs / (a.steel_density_kg_m3 - a.contents_density_kg_m3);
  const tsg = rhs <= 0 ? T_MIN : Math.max(T_MIN, (D - Math.sqrt(di2)) / 2);
  return { burst, collapse, propagating_buckle: buckle, specific_gravity: { u: 1 / sg, t: tsg, sg } };
}

function caseFor(label, a) {
  const h = hand(a);
  const summary = Object.entries(h).map(([check, v]) => ({
    check, tool: TOOLS[check], criterion: CRITERIA[check], utilisation: v.u,
    pass_fail: (check === 'specific_gravity' || check === 'propagating_buckle' ? v.u < 1 - 1e-9 : v.u <= 1) ? 'PASS' : 'FAIL',
    ...(check === 'specific_gravity' ? { specific_gravity: v.sg } : {}),
    required_wall_thickness_m: v.t, required_wall_basis: v.t === T_MIN ? FLOOR : BISECT,
  }));
  const gov = summary.reduce((x, y) => (y.required_wall_thickness_m > x.required_wall_thickness_m ? y : x));
  const tool = require('../../mcp-server/tools/pipeline-wall-check');
  const steps = tool.stepCalls(a).map(s => calculate({ name: s.tool.name, arguments: s.args }, {}).result.structuredContent);
  return {
    label, arguments: a,
    outcome: {
      result: {
        overall: summary.every(r => r.pass_fail === 'PASS') ? 'PASS' : 'FAIL',
        governing_check: gov.check, governing_required_wall_thickness_m: gov.required_wall_thickness_m,
        wall_thickness_m: a.wall_thickness_m, checks: summary,
      },
      warnings: steps.flatMap(s => s.warnings.map(w => `${s.tool}: ${w}`)),
      references: REFERENCES,
    },
  };
}

const X65 = {
  outside_diameter_m: 0.32385, wall_thickness_m: 0.0127, smys_mpa: 448.16, smts_mpa: 530.9, safety_class: 'normal',
  manufacturing: 'seamless', steel_density_kg_m3: 7850, coating_density_kg_m3: 900, coating_thickness_m: 0.003, contents_density_kg_m3: 800,
};
const cases = [
  caseFor('X65 12.75 in x 0.5 in, 10 MPa in 1500 m: propagating buckle governs', { ...X65, design_pressure_mpa: 10, water_depth_m: 1500 }),
  caseFor('X65 12.75 in x 0.5 in, 35 MPa in 20 m: burst governs', { ...X65, design_pressure_mpa: 35, water_depth_m: 20 }),
  caseFor('Grade A 4.5 in x 1 in, DSAW, 4000 m: collapse governs (D/t 4.5)', {
    ...X65, outside_diameter_m: 0.1143, wall_thickness_m: 0.0254, smys_mpa: 206.8, smts_mpa: 330.9, manufacturing: 'DSAW',
    design_pressure_mpa: 1, water_depth_m: 4000, coating_density_kg_m3: 0, coating_thickness_m: 0, contents_density_kg_m3: 1000,
  }),
];
const refusedArgs = { ...X65, design_pressure_mpa: 10, water_depth_m: 1500, smts_mpa: 400 };
cases.push({ label: 'SMTS below SMYS', arguments: refusedArgs, refused: 'Input refused. smts_mpa must be at least smys_mpa. Received: smys_mpa 448.16 MPa; smts_mpa 400 MPa. Correct the inputs named above and call again.' });
const doc = {
  tool: 'pipeline_wall_check',
  review_basis: 'Hand calculation by scripts/mcp/build-pipeline-wall-check-golden.js (issue #583), not the workflow. '
    + 'Burst wall: t = p_b D / (2 f_cb 2/sqrt(3) + p_b) with p_b = p_d 1.1 x 1.15 x k (DNV-OS-F101, October 2013, Section 5 factors assumed as in pipe_pressure_containment_dnv). '
    + 'Propagating buckle and specific gravity walls use closed forms for p_w / (0.80 p_p) and 1 / SG just below 1 - 1e-9. '
    + 'Collapse wall by separate bisection. API RP 1111 (2009) equations (9), (10), (18), the 0.80 rule and the DNV-RP-F109 weight clauses are assumed. '
    + 'For Grade A DSAW, 0.6 p_c = 0.80 p_p at the thick-wall crossover D/t ≈ 7.2517 (34.182 MPa). The example D/t of 4.5 lies on the collapse side.',
  cases,
};
fs.writeFileSync(path.join(__dirname, '../../tests/js/fixtures/mcp-golden/pipeline_wall_check.json'), `${JSON.stringify(doc, null, 1)}\n`);
