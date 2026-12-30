/**
 * S-N design curves for API RP 2A, BS 7608 and Eurocode 3.
 *
 * Pure functions, no DOM. Loaded by fatigue-sn-curve.html. DNV-RP-C203 is in
 * dnv-c203-sn-engine.js. Stress range S in MPa, N = 10^(log a) / S^m.
 *
 * Sources:
 *   BS 7608:2014+A1:2015, clause 16.2, Table 18: design curves, mean minus two
 *     standard deviations, as held in digitalmodel fatigue/sn_library.py and
 *     pinned to four decimals in tests/fatigue/test_bs7608_sn_values.py.
 *     Seawater, clause 16.3.4 and Table 20: free corrosion divides the design
 *     life by 3; cathodic protection divides it by 2.5 at high stress ranges
 *     for joints other than tubular joints. In free corrosion class B (plain
 *     steel) is first downgraded to class C, so it takes the class C curve
 *     divided by 3 (Table 20: C2 = 1.41e13, m = 3.5), as digitalmodel
 *     sn_library.py does since digitalmodel PR #5231.
 *     This calculator assumes the high-stress divisor of 2.5 also applies
 *     below the protected curve knee (Im and Choung, Table 10). It uses one
 *     slope throughout, omitting the long-life change for variable amplitude
 *     loading (clause 16.4).
 *   API RP 2A-WSD, 21st edition with Supplements 1 to 3, clause 5.5.1,
 *     Table 5.5.1-1: curve WJ (digitalmodel PR #5106). Cathodic protection
 *     divides the m = 3 line by 2 and keeps the m = 5 line.
 *     Free corrosion is a calculator assumption: divide life on the m = 3
 *     line by 3 at all stresses. Supplement 3 points to the Commentary.
 *   EN 1993-1-9: the detail category is the stress range at 2e6 cycles, m = 3
 *     to 5e6 cycles, then m = 5 for variable amplitude. Cut-off at 1e8 cycles.
 *     The standard gives no seawater curve, so only air is offered.
 *
 * Curve range: fewer than 1e4 allowable cycles is outside the range this page
 * uses the curves for (MIN_CURVE_CYCLES, the same limit as the DNV-RP-C203
 * engine and the MCP tool sn_fatigue_life). allowableCycles() still returns N
 * from the curve formula and sets below_curve_range.
 */
var SnDesignCurves = (function () {
  'use strict';

  var ALL = ['air', 'seawater_cp', 'seawater_fc'];
  var LOG_3 = Math.log10(3);

  // Class: [m, log a], BS 7608 Table 18 design curves in air.
  var BS7608 = {
    B: [4.0, 15.0055],
    C: [3.5, 13.6262],
    D: [3.0, 12.1818],
    E: [3.0, 12.0153],
    F: [3.0, 11.8005],
    F2: [3.0, 11.6344],
    G: [3.0, 11.3940],
    W1: [3.0, 10.9699]
  };
  var EC3_CATEGORIES = ['160', '140', '125', '112', '100', '90', '80', '71', '63', '56', '50', '45', '40', '36'];
  var EC3_KNEE_N = 5e6;
  var EC3_CUTOFF_N = 1e8;
  var MIN_CURVE_CYCLES = 1e4;
  // Within 1e-9 (relative) of the limit counts as at the limit, as in the MCP
  // tool (mcp-server/limits.js), so that rounding cannot move a case across it.
  function belowCurveRange(logN) {
    return Math.pow(10, logN) < MIN_CURVE_CYCLES * (1 - 1e-9);
  }

  function single(m, logA) {
    return { m1: m, log_a1: logA, m2: null, log_a2: null, switch_stress: null, cutoff_stress: null };
  }

  function bs7608(cls, env) {
    // Free corrosion: class B is downgraded to class C (clause 16.3.4).
    var p = BS7608[env === 'seawater_fc' && cls === 'B' ? 'C' : cls];
    var reduction = env === 'air' ? 0 : (env === 'seawater_cp' ? Math.log10(2.5) : LOG_3);
    return single(p[0], p[1] - reduction);
  }

  function api(cls, env) {
    if (env === 'seawater_fc') return single(3.0, 12.48 - LOG_3);
    var logA1 = env === 'air' ? 12.48 : 12.48 - Math.log10(2);
    // Air: knee at 1e7 cycles. With cathodic protection: where the lowered
    // m = 3 line meets the unchanged m = 5 line.
    var sw = env === 'air' ? Math.pow(10, (logA1 - 7) / 3) : Math.pow(10, (16.13 - logA1) / 2);
    return { m1: 3.0, log_a1: logA1, m2: 5.0, log_a2: 16.13, switch_stress: sw, cutoff_stress: null };
  }

  function eurocode(cls) {
    var logA1 = Math.log10(2e6) + 3 * Math.log10(Number(cls));
    var logKnee = Math.log10(EC3_KNEE_N);
    var logSD = (logA1 - logKnee) / 3;
    var logA2 = logKnee + 5 * logSD;
    return {
      m1: 3.0, log_a1: logA1, m2: 5.0, log_a2: logA2,
      switch_stress: Math.pow(10, logSD),
      cutoff_stress: Math.pow(10, (logA2 - Math.log10(EC3_CUTOFF_N)) / 5)
    };
  }

  var SETS = {
    api: { classes: ['WJ'], environments: ALL, build: api },
    bs7608: { classes: Object.keys(BS7608), environments: ALL, build: bs7608 },
    eurocode: { classes: EC3_CATEGORIES, environments: ['air'], build: eurocode }
  };

  function getSet(set) {
    if (!Object.prototype.hasOwnProperty.call(SETS, set)) throw new Error('Unknown S-N curve set: ' + set);
    return SETS[set];
  }

  function environments(set) {
    return getSet(set).environments.slice();
  }

  function curveParams(set, cls, env) {
    var s = getSet(set);
    if (s.classes.indexOf(cls) < 0) throw new Error('Unknown ' + set + ' curve class: ' + cls);
    if (s.environments.indexOf(env) < 0) throw new Error('No ' + set + ' curve for environment: ' + env);
    return s.build(cls, env);
  }

  function allowableCycles(set, cls, env, S) {
    if (typeof S !== 'number' || !isFinite(S) || S <= 0) throw new Error('Stress range must be a positive number');
    var p = curveParams(set, cls, env);
    var second = p.switch_stress !== null && S < p.switch_stress;
    var m = second ? p.m2 : p.m1;
    var logA = second ? p.log_a2 : p.log_a1;
    var logN = logA - m * Math.log10(S);
    return {
      N: Math.pow(10, logN), logN: logN, log_a: logA, m: m,
      segment: second ? 2 : 1,
      bilinear: p.switch_stress !== null,
      below_cutoff: p.cutoff_stress !== null && S < p.cutoff_stress,
      below_curve_range: belowCurveRange(logN)
    };
  }

  var CLASSES = {};
  Object.keys(SETS).forEach(function (set) { CLASSES[set] = SETS[set].classes.slice(); });

  return {
    MIN_CURVE_CYCLES: MIN_CURVE_CYCLES,
    CLASSES: CLASSES,
    environments: environments,
    curveParams: curveParams,
    allowableCycles: allowableCycles
  };
})();

// CommonJS export for Node.js/Jest; `SnDesignCurves` is the browser global.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = SnDesignCurves;
}
