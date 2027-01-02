/**
 * Riser wall engine for the page tool of
 * content/blog/riser-wall-thickness-pressure-and-tension.html.
 *
 * Pure functions, no DOM. The equations are those of the Deckhand tools
 * (mcp-server/tools/pipe-burst.js, pipe-collapse.js, pipe-combined-loading.js),
 * which port digitalmodel api_internal_pressure_check, api_external_collapse_check
 * and api_combined_loading_internal_check (API RP 1111, 2009):
 *
 *   burst      p_b = 0.90 (SMYS + SMTS) t / (D - t)            for D/t > 15
 *              p_b = 0.45 (SMYS + SMTS) ln(D / (D - 2t))       for D/t <= 15
 *              utilisation = p / (0.80 f_d p_b), f_d = 0.75 (design pressure)
 *   collapse   p_y = 2 SMYS t / D, p_e = 2 E (t/D)^3 / (1 - nu^2),
 *              p_c = p_y p_e / sqrt(p_y^2 + p_e^2),
 *              utilisation = 1025 x 9.81 x depth / 1e6 / (0.7 p_c), casing empty
 *   combined   sqrt((p / p_b)^2 + (T / T_y)^2) / 0.90, T_y = SMYS pi (D - t) t
 *
 * t is the nominal wall less the 1.0 mm allowance; no mill under-tolerance is deducted. Pressure and tension are
 * taken at the top, the collapse check at the wellhead (water depth).
 * Tests: tests/js/riser-wall-tool.test.js compares this file with live tool replies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RiserWallEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KSI = 6.894757293168; // MPa per ksi
  function mpa(ksi) { return Math.round(ksi * KSI * 100) / 100; }

  // Assumed grade strengths: nominal whole-ksi yield and tensile figures of each grade name, in MPa
  // to 0.01. Not checked against the current API 5L (PSL 2) or API 5CT tables, which may state other
  // values (API 5L PSL 2 may give X65 as 450 and 535 MPa); check the specification before use.
  var GRADES = [
    ['X52', 52, 66, 'API 5L'], ['X56', 56, 71, 'API 5L'], ['X60', 60, 75, 'API 5L'],
    ['X65', 65, 77, 'API 5L'], ['X70', 70, 82, 'API 5L'], ['X80', 80, 90, 'API 5L'],
    ['L80', 80, 95, 'API 5CT'], ['N80Q', 80, 100, 'API 5CT'], ['C90', 90, 100, 'API 5CT'],
    ['T95', 95, 105, 'API 5CT'], ['P110', 110, 125, 'API 5CT'], ['Q125', 125, 135, 'API 5CT'],
  ].map(function (g) { return { name: g[0], smys: mpa(g[1]), smts: mpa(g[2]), spec: g[3], basis: 'assumed' }; });

  var FIXED = {
    allowance_mm: 1.0, burst_design_factor: 0.75, design_pressure_factor: 0.80,
    collapse_factor: 0.7, seawater_kg_m3: 1025, gravity: 9.81,
    youngs_modulus_mpa: 207000, poisson_ratio: 0.3, combined_limit: 0.90,
  };

  // The worked case of the article.
  var DEFAULTS = { od_m: 0.27305, wall_mm: 19.05, grade: 'X65', smys: 448.16, smts: 530.9,
    depth_m: 1400, pressure_mpa: 34.5, tension_kn: 2121.27 };

  var LABELS = { od_m: 'Outside diameter', wall_mm: 'Nominal wall', smys: 'SMYS', smts: 'SMTS',
    depth_m: 'Water depth', pressure_mpa: 'Project design pressure', tension_kn: 'Effective tension' };

  // Tool limits (validity_range of the three tools). Outside them no number is given.
  // Accepted: an object whose seven inputs are finite numbers (typeof 'number'); booleans, null, text,
  // Date, NaN and Infinity are refused by name, then each range below is checked.
  function validate(x) {
    var errors = [];
    function num(v) { return typeof v === 'number' && isFinite(v); }
    if (x === null || typeof x !== 'object') return ['The inputs must be given.'];
    Object.keys(LABELS).forEach(function (k) {
      if (!num(x[k])) errors.push(LABELS[k] + ' must be a number.');
    });
    if (errors.length) return errors;
    var t = (x.wall_mm - FIXED.allowance_mm) / 1000;
    if (x.od_m < 0.01 || x.od_m > 5) errors.push('Outside diameter must be 0.01 to 5 m.');
    if (t < 0.001 || t > 0.25) errors.push('Wall less the 1.0 mm allowance must be 1 to 250 mm.');
    if (x.od_m * 1000 <= 2 * x.wall_mm) errors.push('The diameter must exceed twice the wall.');
    if (x.smys < 1 || x.smys > 2000 || x.smts < 1 || x.smts > 2000) errors.push('Strengths must be 1 to 2,000 MPa.');
    if (x.smts < x.smys) errors.push('SMTS must be at least SMYS.');
    if (x.depth_m < 0 || x.depth_m > 4000) errors.push('Water depth must be 0 to 4,000 m.');
    if (x.pressure_mpa < 0 || x.pressure_mpa > 1000) errors.push('Project design pressure must be 0 to 1,000 MPa.');
    if (x.tension_kn < 0 || x.tension_kn > 1000000) errors.push('Effective tension must be 0 to 1,000,000 kN.');
    return errors;
  }

  function burstPressure(d, t, smys, smts) {
    return d / t <= 15
      ? 0.45 * (smys + smts) * Math.log(d / (d - 2 * t))
      : 0.90 * (smys + smts) * t / (d - t);
  }

  // The tools treat a value within 1e-9 (relative) of its limit as at the limit.
  function atMost(u, limit) { return u <= limit * (1 + 1e-9); }

  var CHECKS = ['burst', 'collapse', 'combined'];
  var STATIONS = ['top', 'hang-off', 'pipe top', 'seabed', 'main tube', 'below stack'];

  // Accept a complete validate(x) case, a nonempty array of check names and a page station.
  // A subset gives component indices only. Invalid measurements give errors without indices.
  function componentChecks(x, keys, station = 'top') {
    var errors = validate(x);
    if (errors.length) return { errors: errors };
    if (!Array.isArray(keys) || !keys.length || !Array.from(keys).every(function (k) { return CHECKS.includes(k); })) {
      throw new TypeError('Choose at least one of burst, collapse and combined.');
    }
    if (!STATIONS.includes(station)) throw new TypeError('Unknown riser station.');
    var d = x.od_m;
    var t = (x.wall_mm - FIXED.allowance_mm) / 1000;
    var result = { checked_wall_mm: t * 1000, d_over_t: d / t, wall_over_d: x.wall_mm / 1000 / d, checks: [] };
    function record(key, name, where, values) {
      result[key] = values;
      result.checks.push({ key: key, name: name, where: where, utilisation: values.utilisation });
    }

    if (keys.includes('burst') || keys.includes('combined')) {
      var pb = burstPressure(d, t, x.smys, x.smts);
    }
    if (keys.includes('burst')) {
      var allowable = FIXED.design_pressure_factor * FIXED.burst_design_factor * pb;
      record('burst', 'Burst', station, { burst_pressure_mpa: pb, allowable_pressure_mpa: allowable,
        utilisation: x.pressure_mpa / allowable, form: d / t <= 15 ? 'thick_wall' : 'thin_wall' });
    }
    if (keys.includes('collapse')) {
      var py = 2 * x.smys * (t / d);
      var pe = 2 * FIXED.youngs_modulus_mpa * Math.pow(t / d, 3) / (1 - FIXED.poisson_ratio * FIXED.poisson_ratio);
      var pc = py * pe / Math.sqrt(py * py + pe * pe);
      var water = FIXED.seawater_kg_m3 * FIXED.gravity * x.depth_m / 1e6;
      record('collapse', station === 'top' ? 'Collapse, empty casing' : 'Collapse, empty pipe',
        station === 'top' ? 'wellhead' : 'seabed', { yield_pressure_mpa: py, elastic_collapse_pressure_mpa: pe,
          collapse_pressure_mpa: pc, water_pressure_mpa: water, utilisation: water / (FIXED.collapse_factor * pc) });
    }
    if (keys.includes('combined')) {
      var ty = x.smys * 1e6 * Math.PI * (d - t) * t / 1000; // kN
      var ratio = Math.sqrt(Math.pow(x.pressure_mpa / pb, 2) + Math.pow(x.tension_kn / ty, 2));
      record('combined', 'Pressure with tension', station, { yield_tension_kn: ty, combined_load_ratio: ratio,
        utilisation: ratio / FIXED.combined_limit });
    }
    result.highest = result.checks.reduce(function (a, b) { return b.utilisation > a.utilisation ? b : a; });
    return result;
  }

  // Same case and optional station as componentChecks. A validation error always fails.
  function check(x, station) {
    var r = componentChecks(x, CHECKS, station);
    r.passes = !r.errors && r.checks.every(function (c) { return atMost(c.utilisation, 1); });
    return r;
  }

  // Lightest nominal wall, in steps of 0.01 mm, that passes all three checks with the
  // other inputs held (the top tension too). Stop at 40 % OD or the 250 mm checked-wall limit.
  // Require a complete validate(x) case before substituting any trial wall.
  function lightestWall(x) {
    if (validate(x).length) return null;
    var top = Math.floor(Math.min(x.od_m * 1000 * 0.4, FIXED.allowance_mm + 250) * 100);
    for (var n = Math.round((FIXED.allowance_mm + 1) * 100); n <= top; n += 1) {
      var y = Object.assign({}, x, { wall_mm: n / 100 });
      if (check(y).passes) return n / 100;
    }
    return null;
  }

  function fmt(v, digits) {
    return v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  // The wall as typed: at least 2 decimals, and as many more (up to 10) as the value needs, so that a
  // failing wall just below the lightest passing one never prints as that wall.
  function wallText(w) {
    for (var d = 2; d < 10; d += 1) if (Number(w.toFixed(d)) === w) return fmt(w, d);
    return fmt(w, 10);
  }

  // One sentence: the verdict, its governing check and the lightest wall that passes.
  // Accepted: x that validate() accepts, r = check(x), and lightest = null or a wall that validate()
  // accepts with the other inputs of x. Anything else throws.
  function sentence(x, r, lightest) {
    var bad = validate(x);
    if (bad.length) throw new TypeError('sentence: ' + bad.join(' '));
    if (!r || !r.highest || typeof r.passes !== 'boolean') throw new TypeError('sentence: r must come from check(x).');
    if (lightest !== null && validate(Object.assign({}, x, { wall_mm: lightest })).length) {
      throw new TypeError('sentence: lightest must be null or a valid wall.');
    }
    var h = r.highest;
    var head = r.passes
      ? 'The ' + wallText(x.wall_mm) + ' mm wall passes all three checks; the highest is '
      : 'The ' + wallText(x.wall_mm) + ' mm wall fails; the highest check is ';
    var tail = lightest === null
      ? (x.od_m * 400 > FIXED.allowance_mm + 250 ? ', and no wall within the search limits passes.'
        : ', and no wall up to 40 % of the diameter passes.')
      : ', and the lightest wall that passes, to 0.01 mm, is ' + fmt(lightest, 2) + ' mm.';
    return head + h.name.toLowerCase() + ' at the ' + h.where + ', ' + fmt(h.utilisation, 3) + tail;
  }

  return { GRADES: GRADES, FIXED: FIXED, DEFAULTS: DEFAULTS, validate: validate, check: check,
    componentChecks: componentChecks, lightestWall: lightestWall, sentence: sentence, fmt: fmt, wallText: wallText, burstPressure: burstPressure };
}));
