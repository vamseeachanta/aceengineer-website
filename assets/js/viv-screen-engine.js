/**
 * VIV screen engine for the article "Will the current make this riser or pipe span shake?"
 *
 * Pure functions, no DOM. Two cases:
 *   riserScreen(): port, for pinned ends, of the Deckhand tool riser_viv_screen
 *     (mcp-server/tools/riser-viv-screen.js, itself a port of
 *     digitalmodel.viv_screening.workflow.router), in the same order of arithmetic.
 *   spanScreen(): port of digitalmodel SpanNaturalFrequency and SpanOnsetScreening
 *     (DNV-RP-F105 2006 Sec. 4.3.5, 4.4.6, 6.7.2 and 6.9.1), pinned ends, no sag, no axial force.
 * The page adds one thing of its own: the plain-English answer (clear, closer look, act),
 * which is a mapping of the verdicts below and is stated on the page.
 *
 * Exposed as window.VivScreen in the browser and as module.exports in Node (Jest).
 */
(function (root) {
  'use strict';

  var C = typeof module !== 'undefined' && module.exports ? require('./calculator-inputs.js') : root.CalcInputs;
  // Shared CalcInputs ranges for the form and direct calls. The upper wall
  // limit depends on the validated outside diameter of each case.
  var SPEED = { min: 0, max: 3 };
  var DEPTH = { min: 0, max: 10000 };
  var PIPE_FIELDS = {
    od_m: { min: 0.02, max: 2.1 },
    wall_m: { minExclusive: 0 },
    youngs_modulus_mpa: { min: 100000, max: 300000 },
    steel_kg_m3: { min: 1000, max: 9000 },
    contents_kg_m3: { minExclusive: 0, max: 2000 },
  };
  var RISER_FIELDS = Object.assign({}, PIPE_FIELDS, {
    length_m: { min: 1, max: 10000 },
    tension_kn: { min: 0, max: 100000 },
    ca: { min: 0, max: 3 },
    damping: { min: 0.0005, max: 0.2 },
    nu_m2_s: { min: 6e-7, max: 2e-6 },
    exposure: { minExclusive: 0, max: 1 },
    design_life_years: { minExclusive: 0, max: 200 },
    dff: { minExclusive: 0, max: 100 },
    power_in: { minExclusive: 0, maxExclusive: 1 },
  });
  var SPAN_FIELDS = Object.assign({}, PIPE_FIELDS, {
    length_m: { min: 1, max: 300 },
    speed_m_s: SPEED,
    gap_m: { min: 0, max: 50 },
    structural_damping: { min: 0, max: 0.2 },
    hydro_damping: { min: 0, max: 0.2 },
    gamma_on_il: { min: 0.5, max: 3 },
    gamma_on_cf: { min: 0.5, max: 3 },
    gamma_k: { min: 0.5, max: 3 },
  });
  [RISER_FIELDS, SPAN_FIELDS].forEach(function (fields) {
    Object.values(fields).forEach(Object.freeze);
    Object.freeze(fields);
  });
  var ranges = Object.freeze({ riser: RISER_FIELDS, span: SPAN_FIELDS, depth: Object.freeze(DEPTH), speed: SPEED });

  var RHO_W = 1025.0;
  var LIMIT_REL_TOL = 1e-9;
  function same(a, b) {
    var d = Math.abs(a - b);
    return isFinite(d) && d <= LIMIT_REL_TOL * Math.max(Math.abs(a), Math.abs(b));
  }
  function atMost(value, limit) { return value <= limit || same(value, limit); }

  // ---------------------------------------------------------------- riser
  // Cross-flow for low mass ratios (DNV-RP-C205, October 2010, Sec. 9.1.7).
  var CF_LOCK_IN_VR = [3.0, 16.0];
  // Keep the live tool's in-line band for parity (#955). Sec. 9.6.3.2 gives
  // 1.0 to 4.5 for steady current when Ks <= 1.8, as used in the article.
  var IL_LOCK_IN_VR = [1.0, 3.5];
  var CF_RESPONSE_VR = [4.0, 8.0];
  // Page rule only (not the tool): the full Sec. 9.6.3.2 pure in-line range, used to
  // keep a passing riser from reading "clear" when a mode sits in 3.5 to 4.5.
  var IL_C205_VR = [1.0, 4.5];
  var IL_C205_KS_MAX = 1.8;
  var SECONDS_PER_YEAR = 365.25 * 24.0 * 3600.0;
  var PROFILE_SAMPLES = 4001;
  var MAX_MODES = 200;
  // DNV-RP-C203 (2011) class F1 in seawater with cathodic protection, as held by the tool.
  var F1_CP = { m1: 3.0, logA1: 11.299, m2: 5.0, logA2: 14.832, nd: 1e6 };

  function snCurveF1() {
    var k1 = F1_CP.m1, k2 = F1_CP.m2, nd = F1_CP.nd;
    var sd = Math.pow(10, (F1_CP.logA1 - Math.log10(nd)) / k1);
    var ndSecond = Math.pow(10, F1_CP.logA2 - k2 * Math.log10(sd));
    if (ndSecond < nd * (1.0 - 1e-9)) nd = ndSecond;
    return { k1: k1, k2: k2, sd: sd, nd: nd };
  }

  function annualDamage(stress, cycles, curve) {
    if (stress === 0) return 0.0;
    var k = stress < curve.sd ? curve.k2 : curve.k1;
    return cycles / (curve.nd * Math.pow(stress / curve.sd, -k));
  }

  // BeamProperties.natural_frequency for pinned ends.
  function naturalFrequency(beam, mode) {
    var beta = mode * Math.PI;
    var fBeam = Math.pow(beta, 2) / (2.0 * Math.PI * Math.pow(beam.L, 2)) * Math.sqrt(beam.EI / beam.m);
    var sEff = beam.T * Math.pow(beam.L, 2) / (Math.pow(mode, 2) * Math.pow(Math.PI, 2) * beam.EI);
    return fBeam * Math.sqrt(1.0 + sEff);
  }

  function responseAmplitude(vr, ks) {
    var lower = CF_RESPONSE_VR[0], upper = CF_RESPONSE_VR[1];
    if (vr < lower || vr > upper) return 0.0;
    var peak = ks <= 0 ? 1.0 : 1.0 * Math.exp(-0.15 * ks);
    var centre = (lower + upper) / 2.0, width = (upper - lower) / 2.0;
    return peak * Math.max(0, 1.0 - Math.pow((vr - centre) / width, 2));
  }

  function intersection(low, high, lower, upper, peak) {
    var lo = Math.max(low, lower), hi = Math.min(high, upper);
    if (lo > hi) return null;
    return Math.min(hi, Math.max(lo, peak));
  }

  function interp(x, xp, fp) {
    if (xp.length === 1) return fp[0];
    if (x < xp[0]) return fp[0];
    if (x > xp[xp.length - 1]) return fp[fp.length - 1];
    var j = 0;
    while (j + 1 < xp.length && xp[j + 1] <= x) j += 1;
    if (j === xp.length - 1 || xp[j] === x) return fp[j];
    var slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j]);
    return slope * (x - xp[j]) + fp[j];
  }

  function trapezoid(values, z) {
    var total = 0;
    for (var i = 1; i < z.length; i += 1) total += (values[i] + values[i - 1]) * (z[i] - z[i - 1]);
    return total / 2;
  }

  /** Mass per metre with contents and added mass (Ca), and the mass ratio over the displaced water. */
  function riserMass(D, t, rhoSteel, rhoContents, ca) {
    var d = D - 2 * t;
    var m = Math.PI / 4 * (rhoSteel * (D * D - d * d) + rhoContents * d * d + ca * RHO_W * D * D);
    return { bore: d, mass: m, massRatio: m / (RHO_W * Math.PI * D * D / 4) };
  }

  /**
   * a: { length_m, od_m, wall_m, tension_kn, profile: [[depth_m, speed_m_s], ...],
   *      youngs_modulus_mpa, steel_kg_m3, contents_kg_m3, ca, damping, nu_m2_s,
   *      exposure, design_life_years, dff, power_in }
   * Required finite JS numbers in RISER_FIELDS, with a bore strictly between 0 and OD. Profile is a
   * nonempty array of finite [depth, speed] pairs in DEPTH and SPEED, with strictly
   * increasing depths and at least one positive speed.
   * Returns the tool's verdict fields, the tool inputs it implies (toolArgs) and the page answer.
   */
  function riserScreen(a) {
    // CalcInputs.check accepts decimal text on the page. Direct calls require numbers.
    Object.keys(RISER_FIELDS).forEach(function (key) {
      if (!a || !Number.isFinite(a[key])) throw new TypeError(key + ' must be a finite number.');
      var spec = Object.assign({ label: key }, RISER_FIELDS[key]);
      if (key === 'wall_m') spec.maxExclusive = a.od_m / 2;
      var result = C.check(a[key], spec);
      if (result.error) throw new RangeError(result.error);
    });
    // A positive wall can still round away in floating-point subtraction.
    if (C.check(a.od_m - 2 * a.wall_m, { label: 'bore', maxExclusive: a.od_m }).error) {
      throw new RangeError('wall_m is too small to distinguish the bore from the outside diameter.');
    }
    if (!Array.isArray(a.profile) || !a.profile.length) {
      throw new TypeError('profile must contain at least one depth and speed pair.');
    }
    // Index both coordinates explicitly. Array iteration methods skip missing elements.
    for (var j = 0; j < a.profile.length; j += 1) {
      var station = a.profile[j];
      if (!Array.isArray(station) || station.length !== 2 ||
          !Number.isFinite(station[0]) || !Number.isFinite(station[1])) {
        throw new TypeError('profile[' + j + '] must be a pair of finite numbers (depth, speed).');
      }
      var depth = C.check(station[0], Object.assign({ label: 'profile[' + j + '] depth' }, DEPTH));
      var speed = C.check(station[1], Object.assign({ label: 'profile[' + j + '] speed' }, SPEED));
      if (depth.error || speed.error) throw new RangeError(depth.error || speed.error);
      if (j && station[0] <= a.profile[j - 1][0]) throw new RangeError('profile depths must increase strictly.');
    }
    var speeds = a.profile.map(function (p) { return p[1]; });
    var low = Math.min.apply(null, speeds), high = Math.max.apply(null, speeds);
    if (high === 0) throw new RangeError('profile must include a positive speed.');
    var mass = riserMass(a.od_m, a.wall_m, a.steel_kg_m3, a.contents_kg_m3, a.ca);
    var D = a.od_m;
    var E = a.youngs_modulus_mpa * 1e6;
    var I = Math.PI / 64.0 * (Math.pow(D, 4) - Math.pow(mass.bore, 4));
    var beam = { L: a.length_m, E: E, EI: E * I, m: mass.mass, T: a.tension_kn * 1e3 };
    var reynolds = high * D / a.nu_m2_s;
    var ks = Math.pow(Math.PI, 2) * mass.massRatio * a.damping;
    var longPath = a.length_m / D > 100;
    var required = a.design_life_years * a.dff;
    var curve = snCurveF1();

    // Modes up to the first whose reduced velocity at the fastest current is below 1 (rule T4), at most 200.
    var rows = [];
    for (var mode = 1; mode <= MAX_MODES; mode += 1) {
      var f = naturalFrequency(beam, mode);
      var vrLow = low / (f * D), vrHigh = high / (f * D);
      var cf = intersection(vrLow, vrHigh, CF_LOCK_IN_VR[0], CF_LOCK_IN_VR[1], 6.0);
      var il = intersection(vrLow, vrHigh, IL_LOCK_IN_VR[0], IL_LOCK_IN_VR[1], 2.25);
      rows.push({ mode: mode, f: f, vrLow: vrLow, vrHigh: vrHigh, cf: cf !== null, il: il !== null,
        ilC205: vrLow <= IL_C205_VR[1] && vrHigh >= IL_C205_VR[0],
        aOverD: cf !== null ? responseAmplitude(cf, ks) : 0.0 });
      if (vrHigh < Math.min(CF_LOCK_IN_VR[0], IL_LOCK_IN_VR[0])) break;
    }
    var nModes = rows.length;
    var last = rows[nModes - 1].vrHigh;
    var locked = rows.filter(function (r) { return r.cf || r.il; });

    var reasons = [];
    if (!longPath && locked.length) reasons.push('T1');
    if (!longPath && rows.some(function (r) { return r.cf && r.aOverD > 0.8; })) reasons.push('T2');
    if (!longPath && locked.length >= 3) reasons.push('T3');
    if (last >= Math.min(CF_LOCK_IN_VR[0], IL_LOCK_IN_VR[0])) reasons.push('T4');
    if (!(reynolds >= 300 && reynolds <= 1e7)) reasons.push('T5');
    if (!longPath && rows.some(function (r) { return r.cf && !(r.aOverD > 0); })) reasons.push('T7');

    var rate = null, dominant = null, stressRange = null;
    if (longPath && !reasons.length) {
      var step = a.length_m / (PROFILE_SAMPLES - 1);
      var xp = a.profile.map(function (p) { return p[0]; });
      var z = [], u = [];
      for (var i = 0; i < PROFILE_SAMPLES; i += 1) z.push(i * step);
      z[PROFILE_SAMPLES - 1] = a.length_m;
      for (i = 0; i < PROFILE_SAMPLES; i += 1) u.push(interp(z[i], xp, speeds));
      rows.forEach(function (r) {
        var scale = r.f * D;
        var w = u.map(function (s) { var v = s / scale; return v >= CF_RESPONSE_VR[0] && v <= CF_RESPONSE_VR[1] ? 1.0 : 0.0; });
        r.powerInFraction = trapezoid(w, z) / (z[z.length - 1] - z[0]);
        r.powerInU3 = trapezoid(w.map(function (x, j) { return x * Math.pow(u[j], 3); }), z);
      });
      var counted = rows.filter(function (r) { return r.cf && r.powerInFraction > a.power_in; });
      if (!counted.length) {
        rate = 0.0;
      } else {
        dominant = counted.reduce(function (best, r) { return r.powerInU3 > best.powerInU3 ? r : best; });
        var unit = beam.E * (D / 2) * D * Math.pow(dominant.mode * Math.PI / beam.L, 2) / 1e6;
        if (!(dominant.aOverD > 0)) {
          reasons.push('T7');
        } else {
          stressRange = 2 * unit * dominant.aOverD;
          rate = annualDamage(stressRange, dominant.f * a.exposure * SECONDS_PER_YEAR, curve);
          var life0 = rate > 0 ? 1 / rate : Infinity;
          if (atMost(required, life0) && !atMost(rate * required, 0.10)) reasons.push('T10');
        }
      }
    } else if (!longPath && !reasons.length) {
      rate = 0.0; // no locked mode on the short path: nothing to add
    }
    var life = rate === null ? null : (rate > 0 ? 1 / rate : Infinity);
    var failed = locked.length > 0 && life !== null && !atMost(required, life);
    if (!reasons.length && !failed && rows.some(function (r) { return r.il; })) reasons.push('T6');
    var status = reasons.length ? 'escalate' : (failed ? 'fail' : 'pass');

    // The mode the chart shows: the dominant mode, else the first cross-flow mode, else the first locked mode, else mode 1.
    var shown = dominant || rows.filter(function (r) { return r.cf; })[0] || locked[0] || rows[0];
    // Page rules P1 and P2 (Appendix D): a tool pass is "clear" only when every lock-in is assessed.
    // P1: a mode locks in cross-flow but none passes the power-in fraction, so no damage is counted.
    // P2: Ks <= 1.8 and a mode reaches the DNV-RP-C205 pure in-line range 1.0 to 4.5.
    var pageRules = [];
    if (status === 'pass') {
      if (dominant === null && rows.some(function (r) { return r.cf; })) pageRules.push('P1');
      if (atMost(ks, IL_C205_KS_MAX) && rows.some(function (r) { return r.ilC205; })) pageRules.push('P2');
    }
    var answer = status === 'fail' ? 'act' : status === 'pass' && !pageRules.length ? 'clear' : 'closer';
    return {
      status: status, answer: answer, reasons: reasons, pageRules: pageRules, longPath: longPath,
      ilC205Count: rows.filter(function (r) { return r.ilC205; }).length,
      modesChecked: nModes, lockIn: locked.length,
      cfCount: rows.filter(function (r) { return r.cf; }).length,
      ilCount: rows.filter(function (r) { return r.il; }).length,
      dominantMode: dominant ? dominant.mode : null, stressRangeMpa: stressRange,
      lifeYears: life, requiredYears: required, reynolds: reynolds, ks: ks,
      mass: mass.mass, massRatio: mass.massRatio, bore: mass.bore,
      shown: { mode: shown.mode, f: shown.f, vrLow: shown.vrLow, vrHigh: shown.vrHigh },
      bands: { il: IL_LOCK_IN_VR, cf: CF_LOCK_IN_VR, response: CF_RESPONSE_VR, ilC205: IL_C205_VR },
      toolArgs: {
        length_m: a.length_m, od_m: D, bore_m: mass.bore, youngs_modulus_mpa: a.youngs_modulus_mpa,
        mass_kg_m: mass.mass, tension_kn: a.tension_kn, boundary: 'pinned_pinned',
        current_profile: a.profile.map(function (p) { return { depth_m: p[0], speed_m_s: p[1] }; }),
        nu_m2_s: a.nu_m2_s, mass_ratio: mass.massRatio, damping: a.damping, exposure: a.exposure,
        design_life_years: a.design_life_years, dff: a.dff, n_modes: nModes, sn_class: 'F1', sn_env: 'seawater_cp',
        power_in: longPath ? a.power_in : undefined,
      },
    };
  }

  // ---------------------------------------------------------------- free span
  /**
   * a: { length_m, od_m, wall_m, speed_m_s, youngs_modulus_mpa, steel_kg_m3, contents_kg_m3, gap_m,
   *      structural_damping, hydro_damping, gamma_on_il, gamma_on_cf, gamma_k }
   * Required finite JS numbers in SPAN_FIELDS, with a bore strictly between 0 and OD.
   * Speed, gap and either damping contribution may be zero.
   */
  function spanScreen(a) {
    Object.keys(SPAN_FIELDS).forEach(function (key) {
      if (!a || !Number.isFinite(a[key])) throw new TypeError(key + ' must be a finite number.');
      var spec = Object.assign({ label: key }, SPAN_FIELDS[key]);
      if (key === 'wall_m') spec.maxExclusive = a.od_m / 2;
      var result = C.check(a[key], spec);
      if (result.error) throw new RangeError(result.error);
    });
    // A positive wall can still round away in floating-point subtraction.
    if (C.check(a.od_m - 2 * a.wall_m, { label: 'bore', maxExclusive: a.od_m }).error) {
      throw new RangeError('wall_m is too small to distinguish the bore from the outside diameter.');
    }
    var D = a.od_m, d = D - 2 * a.wall_m;
    var EI = a.youngs_modulus_mpa * 1e6 * Math.PI / 64.0 * (Math.pow(D, 4) - Math.pow(d, 4));
    var eOverD = a.gap_m / D;
    var ca = eOverD >= 0.8 ? 1.0 : 0.68 + 1.6 / (1.0 + 5.0 * Math.max(0.0, eOverD));
    var me = a.steel_kg_m3 * Math.PI / 4.0 * (D * D - d * d) + a.contents_kg_m3 * Math.PI / 4.0 * d * d
      + ca * RHO_W * Math.PI / 4.0 * D * D;
    var fn = (9.87 / (2.0 * Math.PI * Math.pow(a.length_m, 2))) * Math.sqrt(EI / me); // pinned, no sag or axial force
    var ks = 4.0 * Math.PI * me * (a.structural_damping + a.hydro_damping) / (RHO_W * D * D) / a.gamma_k;
    var vrIL = (ks < 0.4 ? 1.0 : ks <= 1.6 ? 0.6 + ks : 2.2) / a.gamma_on_il;
    var psi = Math.max(0.0, eOverD) >= 0.8 ? 1.0 : 0.2 * (4.0 + 1.25 * Math.max(0.0, eOverD));
    var vrCF = 3.0 * psi / a.gamma_on_cf;
    var vr = a.speed_m_s / (fn * D);
    var il = atMost(vrIL, vr), cf = atMost(vrCF, vr);
    var onsetIL = vrIL * fn * D, onsetCF = vrCF * fn * D;
    // Page rule: below in-line onset but within 10 % of its speed reads "closer look".
    var near = !il && a.speed_m_s >= 0.9 * onsetIL;
    var answer = cf ? 'act' : (il || near) ? 'closer' : 'clear';
    return { fn: fn, mass: me, ks: ks, vr: vr, onsetVrIL: vrIL, onsetVrCF: vrCF, onsetSpeedIL: onsetIL,
      onsetSpeedCF: onsetCF, ilOnset: il, cfOnset: cf, nearIL: near, answer: answer, ei: EI };
  }

  var api = { ranges: ranges, riserScreen: riserScreen, spanScreen: spanScreen, riserMass: riserMass, naturalFrequency: naturalFrequency };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VivScreen = api;
})(typeof window !== 'undefined' ? window : this);
