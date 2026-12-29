'use strict';

// Concrete-mattress restraint and largest spacing for a pipeline or cable on the seabed (screening).
// Port of digitalmodel.subsea.pipeline.mattress_restraint.mattress_restraint_spacing (aceengineer-website #684;
// engine in digitalmodel #9036 and #9039), with the same order of arithmetic and the same warnings:
//   line friction        f_l = mu_l max(W_l - L_l, 0)                    [N/m]
//   load left on line    q   = max(H_l - f_l, 0)                         [N/m]
//   restraint of one     R   = mu_m max(W_m - L_m, 0) - H_m              [kN]
//   net line uplift      p   = max(L_l - W_l, 0)                         [N/m]
//   sliding limit        s   = 1000 R / (SF q + mu_m p)                  [m]
//   mattress normal      N   = W_m - L_m - p s_g / 1000                  [kN], lift-off at 1000 (W_m - L_m) / p
// The status compares the utilisation with 1 through limits.atMost (a value at the limit passes, as in the engine).
// The engine's status is returned as pass_fail in capitals (PASS, FAIL), the declared verdict, so that a unit slip
// withholds a pass.
// The no-mattress-needed branch needs both q = 0 and p = 0 (digitalmodel #9043, Codex review of #686).
// The schema adds upper bounds the engine does not have, so that no product overflows binary64. Inputs have short
// names (line_h, line_w, line_mu, mat_w, mat_h, mat_lift, mat_mu) to keep the tools/list entry in its budget; the
// parity adapter maps them to the engine's names.
const { atMost } = require('../limits');

const LINE_TYPES = ['pipeline', 'cable'];

const SCOPE = 'static check with peak loads: bending of the line between mattresses, pull-out from under the '
  + 'mattress, edge lift and roll-up, embedment, scour and the time history of the storm are not covered';

// Shared field objects: tools/list shows each once.
const lnLoad = { type: 'number', minimum: 0, maximum: 1000000, description: '[N/m]' };
const matLoad = { type: 'number', minimum: 0, maximum: 100000, description: '[kN]' };
const friction = { type: 'number', minimum: 0, maximum: 2, description: '[-]' };

const inputSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'line_h_n_per_m', 'line_lift_n_per_m', 'line_w_n_per_m', 'line_mu',
    'mat_w_kn', 'mat_h_kn', 'mat_lift_kn', 'mat_mu',
    'safety_factor',
  ],
  properties: {
    line_h_n_per_m: lnLoad,
    line_lift_n_per_m: lnLoad,
    line_w_n_per_m: { type: 'number', exclusiveMinimum: 0, maximum: 1000000, description: '[N/m]' },
    line_mu: friction,
    mat_w_kn: { type: 'number', exclusiveMinimum: 0, maximum: 100000, description: '[kN]' },
    mat_h_kn: matLoad,
    mat_lift_kn: matLoad,
    mat_mu: friction,
    safety_factor: { type: 'number', exclusiveMinimum: 0, maximum: 10, description: '[-]' },
    spacing_m: { type: 'number', exclusiveMinimum: 0, maximum: 10000, description: '[m]' },
    line_type: { type: 'string', enum: LINE_TYPES, default: 'pipeline' },
  },
};

function compute(a) {
  const hL = a.line_h_n_per_m;
  const lL = a.line_lift_n_per_m;
  const wL = a.line_w_n_per_m;
  const muL = a.line_mu;
  const wM = a.mat_w_kn;
  const hM = a.mat_h_kn;
  const lM = a.mat_lift_kn;
  const muM = a.mat_mu;
  const sf = a.safety_factor;
  const sGiven = a.spacing_m === undefined ? null : a.spacing_m;
  const lineType = a.line_type === undefined ? 'pipeline' : a.line_type;

  const warnings = [SCOPE];
  if (lL >= wL) {
    warnings.push('line lift is not less than its submerged weight: no friction is left on the line, and the '
      + 'mattresses carry the whole horizontal load');
  }
  if (lL > wL) {
    warnings.push("the line's net uplift is transferred to the mattresses: it lowers each mattress's normal force "
      + 'by (L_l - W_l) x spacing');
  }
  if (lM >= wM) {
    warnings.push('mattress lift is not less than its submerged weight: the mattress has no friction and lifts off');
  }
  if (lineType === 'cable') warnings.push('cable: tension and bend radius are separate checks, not made here');

  const lineFriction = muL * Math.max(wL - lL, 0.0);
  const q = Math.max(hL - lineFriction, 0.0);
  const restraintKn = muM * Math.max(wM - lM, 0.0) - hM;
  const restraintN = restraintKn * 1000.0;
  const p = Math.max(lL - wL, 0.0);
  const normalFreeKn = Math.max(wM - lM, 0.0);
  const upliftLimit = p === 0.0 ? null : normalFreeKn * 1000.0 / p;

  let maxSpacing;
  let utilisation;
  let status;
  if (q === 0.0 && p === 0.0) {
    maxSpacing = null;
    utilisation = sGiven !== null ? 0.0 : null;
    status = 'pass';
    warnings.push("the line's own friction holds its horizontal load: no mattress is needed");
  } else if (q === 0.0 && hM === 0.0 && restraintN === 0.0 && normalFreeKn > 0.0) {
    // No horizontal load on line or mattress and no mattress friction: the net line uplift alone limits the
    // spacing (digitalmodel #9054).
    maxSpacing = upliftLimit;
    utilisation = sGiven === null ? null : sGiven / maxSpacing;
    status = utilisation === null || atMost(utilisation, 1.0) ? 'pass' : 'fail';
  } else if (restraintN <= 0.0) {
    maxSpacing = null;
    utilisation = null;
    status = 'fail';
    warnings.push("the mattress's friction does not exceed its own horizontal load: it gives no restraint to the line");
  } else {
    maxSpacing = restraintN / (sf * q + muM * p);
    utilisation = sGiven === null ? null : sGiven / maxSpacing;
    status = utilisation === null || atMost(utilisation, 1.0) ? 'pass' : 'fail';
  }

  const normalKn = sGiven === null ? null : wM - lM - p * sGiven / 1000.0;
  if (normalKn !== null && atMost(normalKn, 0.0)) {
    status = 'fail';
    // The mattress's own lift is already reported above if it alone removes contact.
    if (lM < wM) {
      warnings.push(normalKn === 0
        ? 'at the given spacing the mattress lifts off at zero normal force'
        : "at the given spacing the transferred line uplift exceeds the mattress's net weight: the mattress lifts off");
    }
  }

  return {
    result: {
      line_friction_n_per_m: lineFriction,
      unrestrained_line_load_n_per_m: q,
      mattress_restraint_kn: restraintKn,
      transferred_line_uplift_n_per_m: p,
      mattress_normal_force_kn: normalKn,
      uplift_spacing_limit_m: upliftLimit,
      max_spacing_m: maxSpacing,
      spacing_m: sGiven,
      utilisation,
      mattress_sliding_margin: hM === 0.0 ? null : muM * Math.max(wM - lM, 0.0) / hM,
      mattress_uplift_margin: lM === 0.0 ? null : wM / lM,
      pass_fail: status.toUpperCase(),
      line_type: lineType,
    },
    method: 'Static force balance with Coulomb friction. The line holds f_l = mu_l max(W_l - L_l, 0) [N/m] and '
      + 'leaves q = max(H_l - f_l, 0) to the mattresses; one mattress restrains R = mu_m max(W_m - L_m, 0) - H_m '
      + '[kN]. Net line uplift p = max(L_l - W_l, 0) [N/m] reduces the normal force to N = W_m - L_m - p s / 1000 [kN]. '
      + 'For R > 0 and a positive denominator, s_max = 1000 R / (SF q + mu_m p) [m]. '
      + 'With no horizontal demand or mattress friction (q = H_m = mu_m = 0), p > 0 and W_m > L_m, '
      + 'lift-off sets the limit s_max = 1000 (W_m - L_m) / p [m]. '
      + 'The spacing passes when u = s / s_max <= 1 and N > 0. The safety factor applies to the line load q only.',
    references: [
      'digitalmodel subsea.pipeline.mattress_restraint.mattress_restraint_spacing (aceengineer-website #684; '
        + 'digitalmodel #9036 and #9039): static force balance with Coulomb friction, no code factors built in',
    ],
    assumptions: [
      'Every load, friction factor and the safety factor are the caller\'s; no code factor or load coefficient is '
        + 'built in. Line loads can come from current_drag or morison_pipe_loads.',
      'Peak loads act at the same time on the line and on every mattress; the spacing is between mattress centres.',
    ],
    validity_range: [
      'A static screen of sliding restraint. Bending of the line between mattresses, pull-out from under the '
        + 'mattress, edge lift and roll-up, embedment, scour and the storm time history are not covered.',
      'For a cable, tension and bend radius are separate checks, not made here.',
    ],
    warnings,
  };
}

const unitChecks = [
  {
    field: 'mat_w_kn', unit: 'kN', low: 2, high: 500,
    basis: 'a block of normal-weight concrete 6 m x 3 m x 0.15 m (2.7 m3, about 2400 kg/m3 in 1025 kg/m3 seawater) '
      + 'weighs about 36 kN submerged; thicker or larger blocks a few times more',
    hint: 'A weight in N must be divided by 1000; in tonnes, multiplied by 9.80665 (dry) and corrected for buoyancy.',
  },
];

// The first check case of aceengineer-website #684.
const EXAMPLE = {
  line_h_n_per_m: 400,
  line_lift_n_per_m: 200,
  line_w_n_per_m: 500,
  line_mu: 0.5,
  mat_w_kn: 50,
  mat_h_kn: 0,
  mat_lift_kn: 0,
  mat_mu: 0.5,
  safety_factor: 1.5,
};

module.exports = {
  name: 'mattress_restraint_spacing',
  title: 'Mattress restraint and spacing',
  description: 'Mattress spacing (m) holding a seabed line by Coulomb friction; static, peak loads.',
  inputSchema,
  crossCheck: () => null,
  compute,
  unitChecks,
  verdicts: [{ field: 'pass_fail', pass: 'PASS' }],
  portedFrom: ['digitalmodel.subsea.pipeline.mattress_restraint.mattress_restraint_spacing'],
  source: 'mcp-server/tools/mattress-restraint-spacing.js',
  links: {},
  example: EXAMPLE,
  evidence: {
    checked_against: {
      check_kind: 'hand calculation only',
      comparator: 'Hand checks of aceengineer-website #684: case 1, '
        + 'q = 400 - 0.5 x (500 - 200) = 250 N/m, R = 0.5 x 50 = 25 kN, s_max = 25,000 / (1.5 x 250) = 66.667 m; case 2, '
        + 'R = 0.5 x (50 - 10) - 5 = 15 kN, s_max = 40.0 m; net line uplift, s_max = 25,000 / (1.5 x 400 + 0.5 x 2000) = '
        + '15.625 m; digitalmodel #9043, s_max 20.000 m; digitalmodel #9054, lift-off at 25.000 m. The golden cases were '
        + 'generated from digitalmodel subsea.pipeline.mattress_restraint (main 0e886643), so they are not an independent check. '
        + 'No published worked example is pinned.',
    },
    known_limits: [
      'Static force balance with peak loads and Coulomb friction: the time history of the storm is not followed.',
      'Bending of the line between mattresses is not checked: a line that bows between mattresses can move more than this '
        + 'rigid restraint allows.',
      'Pull-out from under the mattress, edge lift and roll-up are not checked; each can make the real restraint lower than this result.',
      'No embedment: passive soil resistance of an embedded mattress is left out, so the real restraint can be higher than this result.',
      'Scour around the mattress is not covered; it can undermine the mattress and make the real restraint lower than this result.',
      'Loads and friction factors are caller inputs: no code factors or load coefficients are built in.',
    ],
  },
  catalog: {
    label: { text: 'mattress restraint spacing', intro: 'space concrete mattresses to hold a line on the seabed' },
    page: {
      summary: 'Load on a pipeline or cable that its own seabed friction does not hold, the sliding restraint of one '
        + 'concrete mattress, the largest centre spacing at the safety factor the user gives, the utilisation at a '
        + 'given spacing, and the uplift of the line carried by each mattress. A static check with peak loads: '
        + 'bending between mattresses, pull-out, edge lift, roll-up, embedment and scour are not covered.',
      basis: 'static force balance with Coulomb friction, as implemented by digitalmodel; no code factors built in',
      example: 'A line of 500 N/m submerged weight carries 400 N/m horizontal load and 200 N/m lift; friction 0.5. '
        + 'Mattresses weigh 50 kN submerged, friction 0.5. How far apart may they be at a safety factor of 1.5?',
    },
  },
};
