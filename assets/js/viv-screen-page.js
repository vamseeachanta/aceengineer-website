/* Page script for the VIV article tool. Reads the form, runs window.VivScreen, writes the answer
   sentence, one chart and the table. No network, no innerHTML. */
(function () {
  'use strict';
  var V = window.VivScreen, C = window.CalcInputs;
  var form = document.getElementById('viv-form');
  if (!V || !C || !form) return;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (id) { return document.getElementById(id); };

  // Each worked case is the form as served (every input at its value in the page source) with
  // the geometry, tension or speed of the case on top, so that a button gives the worked case
  // whatever was edited before it.
  var PRESETS = {
    'riser-worked': { kind: 'riser' },
    'riser-tension': { kind: 'riser', 'r-tension': '5000' },
    'span-seabed': { kind: 'span' },
    'span-260': { kind: 'span', 's-speed': '0.80' },
  };

  // The first group must start with a nonzero digit. Leave 0,025 intact for CalcInputs.check
  // to refuse, since removing the comma could turn a small gap into 25 metres.
  var THOUSANDS = /^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/;
  function reading(raw, spec) {
    var t = String(raw === undefined || raw === null ? '' : raw).trim();
    if (THOUSANDS.test(t)) t = t.replace(/,/g, '');
    var r = C.check(t, spec);
    if (r.error) throw new Error(r.error + (t.indexOf(',') >= 0 ? ' Use a point for decimals.' : ''));
    return r.value;
  }

  // Accepted domain of every field: finite decimal text (optionally with thousands commas) inside
  // the stated range. Blank, NaN, Infinity, hexadecimal, dates, times, true or false, a decimal
  // comma and a missing field are refused with a message and no result.
  var UNIT = { 'r-od': 'm', 'r-wall': 'm', 'r-length': 'm', 'r-tension': 'kN', 'r-e': 'MPa', 'r-steel': 'kg/m³',
    'r-contents': 'kg/m³', 'r-nu': 'm²/s', 'r-life': 'years', 's-od': 'm', 's-wall': 'm', 's-length': 'm',
    's-speed': 'm/s', 's-e': 'MPa', 's-steel': 'kg/m³', 's-contents': 'kg/m³', 's-gap': 'm' };
  // id and label identify a form control. Its bounds come from the engine.
  function num(id, bounds, label) {
    var el = $(id);
    if (!el) throw new Error(label + ' is missing from the page. Reload the page.');
    return reading(el.value, Object.assign({ label: label, unit: UNIT[id] || '' }, bounds));
  }

  // One speed, or one "depth speed" pair per line (or separated by ;), depths from the top down.
  function profile(text) {
    var parts = String(text === undefined || text === null ? '' : text).trim().split(/[\n;]+/)
      .map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) throw new Error('Current: give at least one speed.');
    var depth = Object.assign({ label: 'Current: depth', unit: 'm' }, V.ranges.depth);
    var speed = Object.assign({ label: 'Current: speed', unit: 'm/s' }, V.ranges.speed);
    var pts = parts.map(function (line) {
      var xs = line.split(/\s+/);
      if (parts.length === 1 && xs.length === 1) return [0, reading(xs[0], speed)];
      if (xs.length !== 2) throw new Error('Current: give one speed, or one depth and speed pair per line ("depth speed").');
      return [reading(xs[0], depth), reading(xs[1], speed)];
    });
    for (var i = 1; i < pts.length; i += 1) {
      if (pts[i][0] <= pts[i - 1][0]) throw new Error('Current: list each depth once, from the top down.');
    }
    if (Math.max.apply(null, pts.map(function (p) { return p[1]; })) === 0) throw new Error('Current: the speeds cannot all be zero.');
    return pts;
  }

  function f(v, d) { return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  // A number without rounding it to a whole value (37.5, 200, 0.4), up to six decimals.
  function exact(v) { return v.toLocaleString('en-US', { maximumFractionDigits: 6 }); }
  // Decimals for a current and its onset speeds: 3 (those of the onset speeds), and more, up to 6,
  // while the current and an onset it differs from would print alike, so that a printed pair
  // never reads the wrong way round (0.2691 below an onset of 0.26914 is not "0.269 at 0.269").
  function speedDigits(u, onsets) {
    var d = 3;
    while (d < 6 && onsets.some(function (o) { return u !== o && f(u, d) === f(o, d); })) d += 1;
    return d;
  }
  // How far below onset, in per cent with one decimal; more decimals while it would print as 0.0.
  function pctBelow(u, onset) {
    var v = 100 * (1 - u / onset);
    return C.nonZeroText(v, v.toFixed(1), 6);
  }
  // Format the validated riser result once for the sentence and the table. Life can be
  // null (no estimate), Infinity (zero damage), or a finite number of years.
  function years(r) {
    var v = r.lifeYears, required = r.requiredYears, passing = r.answer !== 'act';
    var req = exact(required);
    var out = { life: 'not given', required: req + ' years', withinTolerance: false };
    if (v === null) return out;
    if (v > 1e6) {
      out.life = Number.isFinite(v) ? 'more than 1,000,000 years' : 'unlimited';
      return out;
    }

    // ratioText adds digits for a failing life. Fractional requirements can need more
    // precision on either side of the limit, including a life that passes under T10.
    var d = v < 10 ? 2 : v < 100 ? 1 : 0;
    var t = C.nonZeroText(v, C.ratioText(v, passing, d, required, 1, true), 8);
    d = (t.split('.')[1] || '').length;
    while (d < 6 && (passing ? Number(t) < required : Number(t) >= required)) {
      d += 1;
      t = v.toFixed(d);
    }
    // Keep the original numbers when rounding obscures the comparison or the engine
    // accepts a small shortfall within its relative tolerance.
    var shownRequired = Number(req.replace(/,/g, ''));
    out.withinTolerance = passing && v < required;
    if (out.withinTolerance || (passing ? Number(t) < shownRequired : Number(t) >= shownRequired)) {
      out.life = v + ' years';
      out.required = required + ' years';
    } else {
      out.life = f(Number(t), d) + ' years';
    }
    return out;
  }

  function svg(name, attrs, text) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // One chart: reduced velocity across, the ranges in which shaking starts shaded, the case drawn on top.
  function chart(zones, caseLo, caseHi, xmax, caseLabel, title) {
    var X0 = 30, X1 = 580, x = function (v) { return X0 + (X1 - X0) * Math.min(v, xmax) / xmax; };
    var s = svg('svg', { viewBox: '0 0 600 236', role: 'img', 'aria-label': title, 'class': 'viv-chart' });
    s.appendChild(svg('title', {}, title));
    s.appendChild(svg('rect', { x: X0, y: 40, width: X1 - X0, height: 100, fill: '#fff', stroke: '#9aa9b4' }));
    // A label near either edge is anchored to that edge so that it stays inside the chart.
    var place = function (mid) { return mid > 470 ? [X1, 'end'] : mid < 130 ? [X0, 'start'] : [mid, 'middle']; };
    zones.forEach(function (z) {
      var mid = x((z.lo + Math.min(z.hi, xmax)) / 2);
      s.appendChild(svg('rect', { x: x(z.lo), y: 40, width: Math.max(0, x(z.hi) - x(z.lo)), height: 100, fill: z.fill, 'fill-opacity': z.op || 1 }));
      if (z.label) { var at = place(mid); s.appendChild(svg('text', { x: at[0], y: 32 - (z.dy || 0), 'text-anchor': at[1], 'class': 'label' }, z.label)); }
      if (z.inner) s.appendChild(svg('text', { x: mid, y: 130, 'text-anchor': 'middle' }, z.inner));
    });
    var step = xmax <= 5 ? 0.5 : xmax <= 10 ? 1 : 2;
    for (var t = 0; t <= xmax + 1e-9; t += step) {
      s.appendChild(svg('path', { d: 'M' + x(t) + ' 140v5', stroke: '#536a7a' }));
      s.appendChild(svg('text', { x: x(t), y: 162, 'text-anchor': 'middle' }, String(Math.round(t * 10) / 10)));
    }
    s.appendChild(svg('text', { x: 305, y: 188, 'text-anchor': 'middle', 'class': 'label' }, 'Reduced velocity U / (f D), dimensionless'));
    var y0 = 80, mark = function (y, lo, hi) {
      if (hi - lo > 1e-9) s.appendChild(svg('path', { d: 'M' + lo + ' ' + y + 'H' + hi, stroke: '#0b2f5c', 'stroke-width': 9 }));
      else s.appendChild(svg('circle', { cx: lo, cy: y, r: 8, fill: '#0b2f5c', stroke: '#fff', 'stroke-width': 2 }));
    };
    mark(y0, x(caseLo), x(caseHi));
    if (caseHi > xmax) s.appendChild(svg('path', { d: 'M' + (X1 - 2) + ' ' + (y0 - 10) + 'l10 10 -10 10Z', fill: '#0b2f5c' }));
    mark(218, X0 + 4, caseHi - caseLo > 1e-9 ? X0 + 34 : X0 + 4);
    s.appendChild(svg('text', { x: X0 + 46, y: 224, 'class': 'label' }, caseLabel + (caseHi > xmax ? ' (runs past ' + xmax + ')' : '')));
    return s;
  }

  function rows(tbody, list) {
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    list.forEach(function (r) {
      var tr = document.createElement('tr'), th = document.createElement('th'), td = document.createElement('td');
      th.scope = 'row'; th.textContent = r[0]; td.textContent = r[1];
      tr.appendChild(th); tr.appendChild(td); tbody.appendChild(tr);
    });
  }

  var WORD = { clear: 'Clear', closer: 'Needs a closer look', act: 'Act' };

  function riser() {
    var bounds = V.ranges.riser;
    var D = num('r-od', bounds.od_m, 'Outside diameter');
    var a = {
      od_m: D,
      wall_m: num('r-wall', Object.assign({ maxExclusive: D / 2 }, bounds.wall_m), 'Wall thickness'),
      length_m: num('r-length', bounds.length_m, 'Length between pins'),
      tension_kn: num('r-tension', bounds.tension_kn, 'Effective tension'),
      profile: profile($('r-current').value),
      youngs_modulus_mpa: num('r-e', bounds.youngs_modulus_mpa, "Young's modulus"),
      steel_kg_m3: num('r-steel', bounds.steel_kg_m3, 'Steel density'),
      contents_kg_m3: num('r-contents', bounds.contents_kg_m3, 'Contents density'),
      ca: num('r-ca', bounds.ca, 'Added mass coefficient'),
      damping: num('r-damping', bounds.damping, 'Damping'),
      nu_m2_s: num('r-nu', bounds.nu_m2_s, 'Kinematic viscosity'),
      exposure: num('r-exposure', bounds.exposure, 'Share of the year with this current'),
      design_life_years: num('r-life', bounds.design_life_years, 'Design life'),
      dff: num('r-dff', bounds.dff, 'Design fatigue factor'),
      power_in: num('r-powerin', bounds.power_in, 'Power-in fraction'),
    };
    var r = V.riserScreen(a), s = r.shown;
    // Use the same precision in the answer, chart and table, even just below the band edge.
    var vrDigits = 2;
    while (s.vrHigh < 1 && f(s.vrHigh, vrDigits) === f(1, vrDigits)) vrDigits += 1;
    var vrHigh = f(s.vrHigh, vrDigits), vrRange = f(s.vrLow, vrDigits) + ' to ' + vrHigh;
    var comparison = years(r), life = comparison.life, req = comparison.required;
    // No mode passes the power-in fraction: the screen counts no damage and estimates no life.
    var noneCounted = r.longPath && r.dominantMode === null && r.lifeYears !== null;
    var noneText = 'no cross-flow mode passes the power-in fraction of ' + exact(a.power_in) + ', so the screen counts no damage and gives no fatigue life';
    var text;
    if (r.answer === 'act') {
      text = 'Act: the screen gives a cross-flow fatigue life of ' + life + ' against the ' + req
        + ' required, in mode ' + r.dominantMode + '. Reduce the response (for example strakes over the length where mode '
        + r.dominantMode + ' draws energy, or more tension) and confirm with a full multimode VIV analysis.';
    } else if (r.answer === 'clear') {
      // A clear with a locked mode always has a counted dominant mode (page rule P1).
      text = r.lockIn ? 'Clear: the cross-flow life of ' + life + ' meets the ' + req + ' required and no in-line lock-in is flagged.'
        : 'Clear: no mode of this riser locks in at this current; at the fastest current, mode 1 has a reduced velocity of '
          + vrHigh + ', below the lowest band edge of 1.';
    } else {
      var why = {
        T1: 'the riser is too short (100 diameters or less) for the long-riser estimate, so the screen needs a modal stress the page does not have',
        T4: 'more than 200 modes would be needed to reach a reduced velocity below 1',
        T5: 'the Reynolds number is outside 300 to 10 million',
        T6: 'in-line lock-in is flagged and this screen does not assess in-line fatigue',
        T7: 'the dominant mode locks in where the response curve gives no amplitude',
        T10: 'the dominant mode meets the life' + (comparison.withinTolerance ? ' within numerical tolerance' : '')
          + ' but uses more than 0.10 of the allowable damage',
      }[r.reasons[0]] || {
        P1: 'the tool passes it, but that lock-in is not assessed',
        P2: 'the tool passes it, but ' + r.ilC205Count + (r.ilC205Count === 1 ? ' mode reaches' : ' modes reach')
          + ' the DNV-RP-C205 pure in-line range 1.0 to 4.5 (Ks ' + f(r.ks, 3) + ', at most 1.8), which the tool does not assess',
      }[r.pageRules[0]] || 'the screen raises rule ' + r.reasons.join(', ');
      text = 'Needs a closer look: ' + r.lockIn + ' of ' + r.modesChecked + (r.modesChecked === 1 ? ' mode' : ' modes')
        + ' can lock in, and ' + why
        + (noneCounted ? '. ' + noneText.charAt(0).toUpperCase() + noneText.slice(1)
          : r.longPath && r.lifeYears !== null ? '. The cross-flow estimate for mode ' + r.dominantMode + ' is ' + life + ' against ' + req : '')
        + '. Assess it with a full VIV analysis before closing the point.';
    }
    var label = 'Mode ' + s.mode + (s.vrHigh - s.vrLow > 1e-9 ? ', slowest to fastest current' : ' at this current');
    var c = chart([
      { lo: 3, hi: 16, fill: '#ccebe7', label: 'Cross-flow 3 to 16' },
      { lo: 4, hi: 8, fill: '#9fd6cd', inner: 'Screen amplitude curve 4 to 8, not verified' },
      { lo: 1.0, hi: 3.5, fill: '#f5c98f', op: 0.75, label: 'In-line 1 to 3.5', dy: 14 },
    ], s.vrLow, s.vrHigh, 20, label,
      'Reduced velocity of mode ' + s.mode + ' from ' + vrRange
      + ', against the screen\'s lock-in bands: in-line 1 to 3.5, cross-flow 3 to 16, and its amplitude curve 4 to 8 (not verified; DNV-RP-C205 puts the largest response normally at 5 to 9).');
    var table = [
      ['Answer', WORD[r.answer] + ' (tool verdict ' + r.status + (r.reasons.length ? ', rule ' + r.reasons.join(', ') : '')
        + (r.pageRules.length ? '; page rule ' + r.pageRules.join(', ') : '') + ')'],
      ['Path', r.longPath ? 'Long riser (longer than 100 diameters), power-in fraction ' + a.power_in : 'Short riser (100 diameters or less)'],
      ['Modes checked', String(r.modesChecked)],
      ['Modes that can lock in', r.lockIn + ' (cross-flow ' + r.cfCount + ', in-line ' + r.ilCount + ')'],
      ['Mode shown on the chart', 'Mode ' + s.mode + ', ' + f(s.f, 4) + ' Hz, reduced velocity ' + vrRange],
      ['Stress range, dominant mode', noneCounted ? 'none: no mode passes the power-in fraction'
        : r.stressRangeMpa === null ? 'not given' : f(r.stressRangeMpa, 2) + ' MPa (mode ' + r.dominantMode + ')'],
      ['Cross-flow fatigue life', (noneCounted ? 'not estimated: no mode passes the power-in fraction of ' + exact(a.power_in) : life)
        + ' against ' + req + ' (design life × DFF)' + (comparison.withinTolerance ? ', within numerical tolerance' : '')],
      ['Mass per metre and mass ratio', f(r.mass, 2) + ' kg/m with contents and added mass; ' + f(r.massRatio, 3)],
      ['Reynolds number at the fastest current', f(r.reynolds, 0)],
    ];
    return { kind: r.answer, text: text, chart: c, table: table };
  }

  function span() {
    var bounds = V.ranges.span;
    var D = num('s-od', bounds.od_m, 'Outside diameter');
    var a = {
      od_m: D,
      wall_m: num('s-wall', Object.assign({ maxExclusive: D / 2 }, bounds.wall_m), 'Wall thickness'),
      length_m: num('s-length', bounds.length_m, 'Span length'),
      speed_m_s: num('s-speed', bounds.speed_m_s, 'Current speed at the pipe'),
      youngs_modulus_mpa: num('s-e', bounds.youngs_modulus_mpa, "Young's modulus"),
      steel_kg_m3: num('s-steel', bounds.steel_kg_m3, 'Steel density'),
      contents_kg_m3: num('s-contents', bounds.contents_kg_m3, 'Contents density'),
      gap_m: num('s-gap', bounds.gap_m, 'Gap to the seabed'),
      structural_damping: num('s-zs', bounds.structural_damping, 'Structural damping'),
      hydro_damping: num('s-zh', bounds.hydro_damping, 'Hydrodynamic damping'),
      gamma_on_il: num('s-gil', bounds.gamma_on_il, 'In-line onset factor'),
      gamma_on_cf: num('s-gcf', bounds.gamma_on_cf, 'Cross-flow onset factor'),
      gamma_k: num('s-gk', bounds.gamma_k, 'Safety factor on Ks'),
    };
    var r = V.spanScreen(a), u = a.speed_m_s;
    var d = speedDigits(u, [r.onsetSpeedIL, r.onsetSpeedCF]);
    var U = f(u, d), IL = f(r.onsetSpeedIL, d), CF = f(r.onsetSpeedCF, d);
    var text;
    if (r.answer === 'act') {
      text = 'Act: cross-flow vibration starts at ' + CF + ' m/s and this current is ' + U
        + ' m/s. Shorten the span with an extra support, fit strakes, or show by a DNV-RP-F105 fatigue assessment that the span lasts.';
    } else if (r.ilOnset) {
      text = 'Needs a closer look: in-line vibration starts at ' + IL + ' m/s and this current of ' + U
        + ' m/s is past it; it is ' + pctBelow(u, r.onsetSpeedCF) + ' % below cross-flow onset at ' + CF + ' m/s. Assess in-line fatigue by DNV-RP-F105 before closing the point.';
    } else if (r.nearIL) {
      text = 'Needs a closer look: the current of ' + U + ' m/s is only ' + pctBelow(u, r.onsetSpeedIL)
        + ' % below in-line onset at ' + IL + ' m/s. Confirm the current at pipe level and how often it occurs.';
    } else {
      text = 'Clear: the current of ' + U + ' m/s is ' + pctBelow(u, r.onsetSpeedIL)
        + ' % below in-line onset at ' + IL + ' m/s, so the span does not start to shake in-line or cross-flow.';
    }
    var xmax = Math.min(20, Math.max(3, Math.ceil(1.3 * Math.max(r.vr, r.onsetVrCF))));
    var c = chart([
      { lo: 0, hi: r.onsetVrIL, fill: '#e3f2e1', label: 'No vibration' },
      { lo: r.onsetVrIL, hi: r.onsetVrCF, fill: '#f5c98f', op: 0.75, label: 'In-line', dy: 14 },
      { lo: r.onsetVrCF, hi: xmax, fill: '#ccebe7', label: 'Cross-flow and in-line' },
    ], r.vr, r.vr, xmax, 'This span at ' + U + ' m/s',
      'Reduced velocity ' + f(r.vr, 3) + ' against in-line onset ' + f(r.onsetVrIL, 3) + ' and cross-flow onset ' + f(r.onsetVrCF, 3) + '.');
    var table = [
      ['Answer', WORD[r.answer]],
      ['Natural frequency, pinned ends', f(r.fn, 4) + ' Hz'],
      ['Effective mass, with contents and added mass', f(r.mass, 2) + ' kg/m'],
      ['Stability parameter Ks', f(r.ks, 3)],
      ['Reduced velocity of this case', f(r.vr, 3)],
      ['In-line onset', 'reduced velocity ' + f(r.onsetVrIL, 3) + ', current ' + IL + ' m/s'],
      ['Cross-flow onset', 'reduced velocity ' + f(r.onsetVrCF, 3) + ', current ' + CF + ' m/s'],
    ];
    return { kind: r.answer, text: text, chart: c, table: table };
  }

  function kind() { return form.querySelector('input[name="viv-case"]:checked').value; }

  function run() {
    var k = kind(), out = $('viv-answer'), box = $('viv-chart'), body = $('viv-table');
    $('riser-fields').hidden = k !== 'riser';
    $('span-fields').hidden = k !== 'span';
    while (box.firstChild) box.removeChild(box.firstChild);
    try {
      var res = k === 'riser' ? riser() : span();
      out.textContent = res.text;
      out.className = 'viv-answer viv-' + res.kind;
      box.appendChild(res.chart);
      rows(body, res.table);
      $('viv-result').hidden = false;
    } catch (err) {
      out.textContent = err.message;
      out.className = 'viv-answer viv-error';
      rows(body, []);
    }
  }

  Array.prototype.forEach.call(form.querySelectorAll('[data-preset]'), function (b) {
    b.addEventListener('click', function () {
      var p = PRESETS[b.getAttribute('data-preset')];
      form.querySelector('input[name="viv-case"][value="' + p.kind + '"]').checked = true;
      Array.prototype.forEach.call($(p.kind + '-fields').querySelectorAll('input, textarea'), function (el) {
        el.value = el.defaultValue;
      });
      for (var id in p) if (id !== 'kind') $(id).value = p[id];
      run();
    });
  });
  form.addEventListener('input', run);
  form.addEventListener('change', run);
  form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
  run();

  // A link to a section inside a closed fold opens the fold.
  function openTo(hash) {
    if (!hash || hash.length < 2) return;
    var t = document.getElementById(decodeURIComponent(hash.slice(1)));
    for (var p = t; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true;
  }
  window.addEventListener('hashchange', function () { openTo(location.hash); });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (a) openTo(a.getAttribute('href'));
  });
  openTo(location.hash);
})();
