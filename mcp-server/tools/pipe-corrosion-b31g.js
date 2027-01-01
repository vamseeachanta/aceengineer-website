'use strict';

// Failure pressure, safe pressure and an accept, repair or replace screen of one corrosion defect by the original
// B31G criterion (ASME B31G-1991, as identified and stated in ORNL/TM-2019/1192, sections 2.1 to 2.4, 3.5 and 3.6, equations
// 2, 5, 6 and 8). Port of worldenergydata pipeline_safety.workflow._failure_pressure_b31g and _determine_verdict
// (issue #914). The safe pressure adds the cap of equations 5 and 6, which the engine leaves out: P' may not exceed
// P = 2 S t F T / D (ORNL sections 2.4.1 and 3.5), here with F = 1 / safety factor and T = 1.
// The engine's modified_b31g branch is left out: it uses a legacy flow stress of 0.9 x SMYS, not SMYS + 69 MPa.

const { RefusedInput } = require('./common');
const { validate } = require('../validate');
const { atLeast, below } = require('../limits');
const { SMYS_MPA, internalPressure } = require('../unit-check');

const SOURCE_URL = 'https://www.osti.gov/servlets/purl/1855701';
const ORNL_URL = 'https://info.ornl.gov/sites/publications/Files/Pub126720.pdf';
const MAX_DEPTH_PCT = 80; // ORNL/TM-2019/1192, section 2.1.1: the criterion covers depths up to 80 % of the wall
const MIN_SAFETY_FACTOR = 1.39; // ORNL sections 3.5 and 3.6. The exact reciprocal of 0.72 falls short.
const LONG_FLAW_Z = 20; // z = L^2 / (D t) above 20: long flaw, reduction 1 - d/t (ORNL section 2.4.1)
const FLOW_FACTOR = 1.1; // original criterion: flow stress = 1.1 x SMYS (ORNL section 2.2.1)

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['od_mm', 'wall_mm', 'depth_pct_wall', 'length_mm', 'smys_mpa', 'maop_mpa', 'safety_factor'],
  properties: {
    od_mm: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: 'pipe outside diameter D [mm]' },
    wall_mm: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'nominal wall thickness t [mm]' },
    depth_pct_wall: { type: 'number', minimum: 0, maximum: MAX_DEPTH_PCT, description: 'maximum defect depth d as a share of the wall, 0 to 80 [%]' },
    length_mm: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: 'axial defect length L [mm]' },
    smys_mpa: { type: 'number', exclusiveMinimum: 0, maximum: 2000, description: 'specified minimum yield strength [MPa]' },
    maop_mpa: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'maximum allowable operating pressure [MPa]' },
    safety_factor: {
      type: 'number', minimum: MIN_SAFETY_FACTOR, maximum: 100,
      description: `safety factor Fs, at least ${MIN_SAFETY_FACTOR} for original B31G. The screen assumes F = 1/Fs [-]`,
    },
  },
};

// Direct calls take the seven finite JSON numbers in inputSchema. The server first
// converts plain numeric text. Require a positive bore and enforce the method's
// factor and depth bounds even inside the shared validator's rounding tolerance.
function compute(args) {
  const invalid = validate(inputSchema, args);
  if (invalid) throw new RefusedInput(invalid.replace(/^Input refused\. /, ''));
  const { od_mm: D, wall_mm: t, depth_pct_wall: depth, length_mm: L, smys_mpa: smys, maop_mpa: maop, safety_factor: sf } = args;
  if (sf < MIN_SAFETY_FACTOR) throw new RefusedInput(`safety_factor: must be at least ${MIN_SAFETY_FACTOR} for original B31G.`);
  if (depth > MAX_DEPTH_PCT) throw new RefusedInput('depth_pct_wall: must be at most 80 percent for original B31G.');
  if (!(t < D / 2)) throw new RefusedInput('wall_mm must be less than half of od_mm, so that the pipe has a bore.');
  const dt = depth / 100;
  const z = (L * L) / (D * t);
  const intact = (2 * t / D) * smys;
  const base = intact * FLOW_FACTOR;
  const long = L > Math.sqrt(LONG_FLAW_Z * D * t);
  let folias = null;
  let reduction;
  if (long) {
    reduction = 1 - dt;
  } else {
    folias = Math.sqrt(1 + 0.8 * z);
    const area = (2 / 3) * dt;
    reduction = (1 - area) / (1 - area / folias);
  }
  const failure = base * reduction;
  // ORNL/TM-2019/1192, equations 5 and 6: P' = 1.1 P R may not exceed P = 2 S t F T / D. With F = 1 / Fs and T = 1,
  // P' = min(P_f, 2 S t / D) / Fs. The cap binds when R > 1 / 1.1: a shallow or short defect.
  const capped = failure > intact;
  const safe = Math.min(failure, intact) / sf;
  let governing;
  // Shared limit comparison (limits.js): a value within 1e-9 relative of its limit is at the limit.
  if (atLeast(depth, MAX_DEPTH_PCT)) governing = 'depth';
  else if (below(failure, maop)) governing = 'failure pressure';
  else governing = 'safe pressure';
  let verdict;
  if (governing !== 'safe pressure') verdict = 'replace';
  else if (below(safe, maop)) verdict = 'repair';
  else verdict = 'accept';
  const warnings = [];
  if (governing === 'depth') warnings.push('The defect reaches the 80 % depth limit. The screen calls for replacement regardless of pressure.');
  return {
    result: {
      failure_pressure_mpa: failure,
      safe_pressure_mpa: safe,
      pressure_cap_mpa: intact / sf,
      safe_pressure_capped: capped,
      length_parameter_z: z,
      branch: long ? 'long flaw' : 'short flaw',
      folias_factor: folias,
      flow_stress_mpa: FLOW_FACTOR * smys,
      verdict,
      governing_condition: governing,
      safe_pressure_to_maop: safe / maop,
    },
    method: 'Original B31G: P_f = 1.1 SMYS (2t/D) R, z = L^2/(D t). For z <= 20 (short flaw), M = sqrt(1 + 0.8 z) and '
      + 'R = (1 - 2/3 d/t) / (1 - 2/3 d/t / M). For z > 20 (long flaw), R = 1 - d/t. Capped screening pressure '
      + "P' = min(P_f, 2 SMYS t/D) / Fs: the cap of equations 5 and 6, P' <= 2 S t F T / D with F = 1/Fs and T = 1. "
      + "The screen returns replace at the depth limit or when P_f < MAOP, repair when P' < MAOP and accept otherwise.",
    citations: [{
      code_id: 'ornl-tm-2019-1192', publisher: 'Oak Ridge National Laboratory', revision: '2019',
      section: '2.1 to 2.4, 3.5 and 3.6, equations 2, 5, 6 and 8',
      note: 'The report states the original criterion of ASME B31G-1991 (reaffirmed 2004); the ASME text was not read.',
    }],
    references: [`ORNL/TM-2019/1192 (2019), sections 2.1 to 2.4, 3.5 and 3.6, equations 2, 5, 6 and 8, ${SOURCE_URL}, `
      + `also ${ORNL_URL} (public US government report checked 2027-01-01, no data bundled)`],
    assumptions: [
      'One isolated corrosion defect, oriented along the pipe axis, under internal pressure only.',
      `The supplied safety factor Fs = ${sf} implies a design factor F = ${1 / sf}. The calculation uses the full reciprocal.`,
      'The pressure basis and cap both use 2 S t F T / D with temperature derating factor T = 1. MAOP is the comparison target only.',
    ],
    validity_range: [
      'Original B31G only (flow stress 1.1 x SMYS); not modified B31G, RSTRENG or DNV-RP-F101.',
      `Fs must be at least ${MIN_SAFETY_FACTOR}. The screen cannot qualify operation above 72 % SMYS.`,
      'Depth 0 to 80 % of the wall. No interaction between defects, no axial or bending load and no remaining life.',
      'No monitoring band: the screen gives accept, repair or replace only.',
      'The screen does not establish an operating limit. Verify the applicable design factor and temperature derating before use.',
      'A pressure within 1e-9 (relative) of MAOP counts as equal to it, so rounding cannot change the screen.',
    ],
    warnings,
  };
}

const EXAMPLE = { od_mm: 323.85, wall_mm: 9.525, depth_pct_wall: 45, length_mm: 150, smys_mpa: 358.5, maop_mpa: 9.0, safety_factor: 1.39 };

module.exports = {
  name: 'pipe_corrosion_b31g',
  title: 'Corrosion defect failure pressure (original B31G)',
  description: 'Failure and capped screening pressures for one axial defect by original B31G (1.1 SMYS, F = 1/Fs, T = 1). The screen gives accept, repair or replace.',
  inputSchema,
  crossCheck: () => null,
  compute,
  // accept passes the screen; repair and replace both fail it (read by scripts/mcp-report.js).
  verdicts: [{ field: 'verdict', pass: 'accept', fail: ['repair', 'replace'] }],
  // A strength in ksi or a pressure in GPa or kPa: the shared ordinary ranges withhold a passing screen.
  unitChecks: [SMYS_MPA, internalPressure('maop_mpa')],
  portedFrom: [
    'worldenergydata.pipeline_safety.workflow._failure_pressure_b31g',
    'worldenergydata.pipeline_safety.workflow._determine_verdict',
  ],
  portedPackage: 'worldenergydata',
  source: 'mcp-server/tools/pipe-corrosion-b31g.js',
  links: {},
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'The worldenergydata engine (_failure_pressure_b31g, _determine_verdict at main 63fa67f) and the hand '
        + 'evaluation of the issue case: OD 323.85 mm, wall 9.525 mm, 45 % deep, 150 mm long, SMYS 358.5 MPa: '
        + 'z = 150^2 / (323.85 x 9.525) = 7.294; M = sqrt(1 + 0.8 z) = 2.614; P_f = 1.1 x 358.5 x 2 x 9.525 / 323.85 x '
        + '0.7 / (1 - 0.3 / 2.614) = 18.343 MPa, below the cap 2 x 358.5 x 9.525 / 323.85 = 21.088 MPa; safe '
        + '18.343 / 1.39 = 13.196 MPa, above MAOP 9.0 MPa: accept. The engine applies no cap; the cap is checked by hand. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Original B31G only: the modified criterion (0.85 shape factor, flow stress SMYS + 69 MPa, ORNL section 2.2.2) is not applied.',
      'One isolated axial defect under internal pressure; no interaction, no axial or bending load, no remaining life.',
      `The screen requires Fs of at least ${MIN_SAFETY_FACTOR}. It cannot qualify a pipeline class or operation above 72 % SMYS.`,
      'The screen assumes F = 1/Fs and T = 1. It uses design pressure as the basis even when MAOP is higher.',
    ],
  },
  example: EXAMPLE,
  catalog: {
    label: { text: 'corrosion defect B31G pressure', intro: 'screen a corrosion defect by original B31G' },
    page: {
      summary: 'Failure pressure, capped screening pressure and an accept, repair or replace screen of one axial '
        + 'corrosion defect by the original B31G criterion, with the short or long flaw branch stated.',
      basis: 'Original B31G as stated in ORNL/TM-2019/1192 (2019)',
      example: 'A 323.85 mm pipe with a 9.525 mm wall, SMYS 358.5 MPa and MAOP 9.0 MPa has a corrosion defect 45 % of the wall deep '
        + 'and 150 mm long. With a safety factor of 1.39, what are its failure and safe pressures by original B31G?',
    },
  },
};
