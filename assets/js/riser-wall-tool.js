/**
 * Page tool of the riser wall article: reads the form, runs RiserWallEngine and
 * writes the answer sentence, the result table and the reader's point on Figure 1.
 * The engine holds every equation (assets/js/riser-wall-engine.js).
 */
(function () {
  'use strict';
  var E = window.RiserWallEngine;
  if (!E) return;

  function $(id) { return document.getElementById(id); }

  function init() {
    var form = $('rw-form');
    if (!form) return;
    var grade = $('rw-grade');
    E.GRADES.forEach(function (g) {
      var o = document.createElement('option');
      o.value = g.name;
      o.textContent = g.name + ' (' + g.spec + ', assumed strengths)';
      o.title = 'Assumed: SMYS ' + E.fmt(g.smys, 2) + ' MPa, SMTS ' + E.fmt(g.smts, 2)
        + ' MPa, nominal whole-ksi grade strengths; check against the specification';
      grade.appendChild(o);
    });
    var own = document.createElement('option');
    own.value = 'own';
    own.textContent = 'Own values';
    grade.appendChild(own);

    function fill(x) {
      $('rw-od').value = x.od_m * 1000;
      $('rw-wall').value = x.wall_mm;
      grade.value = x.grade;
      $('rw-smys').value = x.smys;
      $('rw-smts').value = x.smts;
      $('rw-depth').value = x.depth_m;
      $('rw-pressure').value = x.pressure_mpa;
      $('rw-tension').value = x.tension_kn;
    }

    function read() {
      var g = E.GRADES.filter(function (k) { return k.name === grade.value; })[0];
      var ownValues = grade.value === 'own';
      $('rw-own').hidden = !ownValues;
      var num = function (id) { var v = $(id).value.trim(); return v === '' ? NaN : Number(v); };
      return {
        od_m: num('rw-od') / 1000, wall_mm: num('rw-wall'), grade: grade.value,
        smys: ownValues ? num('rw-smys') : g.smys, smts: ownValues ? num('rw-smts') : g.smts,
        depth_m: num('rw-depth'), pressure_mpa: num('rw-pressure'), tension_kn: num('rw-tension'),
      };
    }

    var svg = $('figure-1-svg');
    var you = $('rw-you');
    function place(x) {
      if (!svg || !you) return;
      var d = svg.dataset;
      var px = Number(d.l) + (x.depth_m - Number(d.x0)) / (Number(d.x1) - Number(d.x0)) * (Number(d.r) - Number(d.l));
      var ratio = x.wall_mm / 1000 / x.od_m;
      var py = Number(d.b) - (ratio - Number(d.y0)) / (Number(d.y1) - Number(d.y0)) * (Number(d.b) - Number(d.t));
      var off = px < Number(d.l) || px > Number(d.r) || py < Number(d.t) || py > Number(d.b);
      px = Math.min(Math.max(px, Number(d.l)), Number(d.r));
      py = Math.min(Math.max(py, Number(d.t)), Number(d.b));
      you.setAttribute('transform', 'translate(' + px.toFixed(1) + ' ' + py.toFixed(1) + ')');
      you.style.display = '';
      $('rw-you-title').textContent = 'The riser: ' + E.fmt(x.depth_m, 0) + ' m, wall/D ' + E.fmt(ratio, 4)
        + (off ? ' (outside the chart, drawn at its edge)' : '');
      $('rw-offchart').textContent = off ? 'The riser lies outside the chart and is drawn at its edge.' : '';
    }

    var kind = $('rw-kind');
    var service = $('rw-service');
    var pipe = $('rw-pipe');
    var all = $('rw-all');
    var match = $('rw-match');
    var generic = false;
    var services = ['production', 'export oil', 'export gas', 'water injection', 'gas injection'];
    var pipes = {
      scr: ['flowline'], pip: ['carrier pipe', 'flowline'],
      single: ['outer casing', 'tubing'], dual: ['inner casing', 'outer casing', 'tubing'],
      hybrid: ['riser main tube'], marine: ['riser main tube'], surface: ['riser main tube', 'outer casing', 'inner casing'],
    };

    function options(select, values, selected, ask) {
      select.replaceChildren();
      if (ask) select.add(new Option('Choose use', ''));
      values.forEach(function (v) { select.add(new Option(v[0].toUpperCase() + v.slice(1), v)); });
      if (ask) select.add(new Option('I do not know', 'unknown'));
      select.value = selected;
    }

    function configure() {
      var k = kind.value;
      kind.dataset.configured = k;
      var uses = ['marine', 'surface'].includes(k) ? ['drilling']
        : ['single', 'dual'].includes(k) ? ['production'] : services;
      var choices = pipes[k] || ['not stated'];
      options(service, uses, uses.length === 1 ? uses[0] : '', true);
      options(pipe, choices, choices[0], false);
      pipe.disabled = choices.length === 1;
      service.disabled = !pipes[k];
      $('rw-example').disabled = !pipes[k];
      all.checked = match.checked = false;
      generic = false;
    }

    function example(k) {
      kind.value = k;
      configure();
      var e = document.querySelector('[data-example="' + k + '"]').dataset;
      service.value = e.use;
      pipe.value = e.pipe;
      fill(E.DEFAULTS);
      ['od', 'wall', 'depth', 'pressure', 'tension'].forEach(function (id) { $('rw-' + id).value = e[id]; });
      run();
    }

    // Only the single pressure boundary and the explicit generic fallback
    // have a three-check wall search. The others have no system verdict.
    function loadCase() {
      if (generic) {
        var comparison = ['pip', 'dual', 'hybrid', 'marine', 'surface'].includes(kind.value) || pipe.value === 'tubing';
        return { station: 'pipe top', load: 'Top differential and effective tension. Empty pipe at full depth.',
          keys: comparison ? ['burst', 'collapse', 'combined'] : null };
      }
      var k = kind.value;
      var p = pipe.value;
      var use = service.value;
      var source = use === 'production' ? 'shut-in' : use.includes('injection') ? 'maximum pump' : 'design';
      if (k === 'scr') return { station: 'hang-off',
        load: 'For ' + use + ', use ' + source + ' pressure and effective tension at hang-off. Check empty collapse at the seabed. Verify the pressure profile separately.' };
      if (p === 'tubing') return { keys: ['burst'], station: 'top',
        load: 'Shut-in tubing pressure less annulus pressure. No tubing movement or connection check.' };
      if (k === 'single') return { station: 'top',
        load: 'Use shut-in pressure after a tubing leak and the effective tension carried by the casing. Check empty collapse at the wellhead.' };
      if (k === 'hybrid') return { keys: ['collapse'], station: 'seabed',
        load: 'Check the evacuated steel stem at its base. Buoyancy loss, jumper loads, internal pressure and base bending are omitted.' };
      if (k === 'marine') return { keys: ['burst', 'collapse'], station: 'main tube',
        load: 'Use the net return pressure across the main tube during a kick above the subsea stack. Check empty collapse separately. Mud head, recoil and tensioner response are omitted.' };
      if (p === 'carrier pipe' || p === 'outer casing') return { keys: ['collapse'], station: 'seabed',
        load: 'Check external water pressure against an empty ' + p + '. Annulus pressure, leakage and load sharing are omitted.' };
      if (k === 'pip') return { keys: ['burst'], station: 'hang-off',
        load: 'Use ' + source + ' pressure less annulus pressure on the flowline. Thermal restraint and load transfer are omitted.' };
      if (k === 'dual') return { keys: ['burst', 'combined'], station: 'top',
        load: 'Use the tubing-leak differential and only the inner casing share of effective tension. No annulus model.' };
      return { keys: ['burst', 'combined'], station: 'below stack',
        load: 'Use the net kick pressure and effective tension below the surface stack. Check mud gradients, connections and bending separately.' };
    }

    function chart() {
      var k = generic || all.checked ? 'all' : kind.value;
      var filter = match.checked && !generic;
      var list = $('rw-points');
      list.replaceChildren();
      svg.querySelectorAll('[data-kind]').forEach(function (point) {
        var d = point.dataset;
        var sameUse = d.service === service.value ||
          (d.service === 'export oil and gas' && service.value.startsWith('export '));
        var show = (k === 'all' || d.kind === k) && (!filter || (sameUse && d.pipe === pipe.value));
        point.toggleAttribute('hidden', !show);
        if (show) {
          var li = document.createElement('li');
          li.textContent = point.querySelector('title').textContent;
          list.appendChild(li);
        }
      });
      var label = k === 'all' ? 'All kinds' : kind.selectedOptions[0].text;
      if (filter) label += ' · ' + service.value + ' · ' + pipe.value;
      $('rw-chart-name').textContent = label;
      var count = list.children.length;
      var tableLink = $('rw-count').querySelector('a');
      var before = count ? count + (count === 1 ? ' pipe record' : ' pipe records') + ' plotted. See '
        : 'No plotted records for this selection. Open ';
      var after = count ? ' for sources.' : ' to check what is missing.';
      $('rw-count').replaceChildren(before, tableLink, after);
      $('rw-show').hidden = !count;
      $('f1-d').replaceChildren(label + '. ' + before, tableLink.cloneNode(true), after);
      $('rw-source').href = k === 'all' ? '#rw-fleet' : '#fleet-' + k;
    }

    function run() {
      var ready = generic || Boolean(pipes[kind.value] && service.value && service.value !== 'unknown');
      var rows = $('rw-rows');
      rows.replaceChildren();
      $('rw-lightest').textContent = $('rw-answer').textContent = $('rw-offchart').textContent = '';
      you.style.display = 'none';
      $('rw-continue').hidden = ready;
      var message = !ready ? 'Which riser and what is it used for? Choose a kind and use, or continue without them.'
        : generic ? 'Using the generic chart and generic checks for one pipe. These omit annulus loads, shared tension, kick response, bending, fatigue and installation.' : '';
      // Both input and change fire on a selection. Announce the retry only once.
      if ($('rw-ask').textContent !== message) $('rw-ask').textContent = message;
      if (generic) {
        all.checked = true;
        match.checked = false;
      }
      all.disabled = match.disabled = generic;
      $('figure-1').hidden = !ready && !pipes[kind.value];
      $('rw-results').hidden = !ready;
      if (!$('figure-1').hidden) chart();
      var c = ready ? loadCase() : {};
      $('rw-load').textContent = c.load || '';
      $('rw-pressure').disabled = !!c.keys && !c.keys.includes('burst');
      $('rw-tension').disabled = !!c.keys && !c.keys.includes('combined');
      var x = read();
      if (!ready) return;
      // Inactive fields cannot block a check or affect its result.
      if ($('rw-pressure').disabled) x.pressure_mpa = 0;
      if ($('rw-tension').disabled) x.tension_kn = 0;
      var errors = E.validate(x);
      if (errors.length) {
        $('rw-answer').textContent = 'No result: ' + errors.join(' ');
        return;
      }
      var r = c.keys ? E.componentChecks(x, c.keys, c.station) : E.check(x, c.station);
      var lightest = c.keys ? null : E.lightestWall(x);
      $('rw-answer').textContent = c.keys
        ? 'No system method is available, and the highest index for the ' + pipe.value + ' is '
          + r.highest.name.toLowerCase() + ' at ' + E.fmt(r.highest.utilisation, 3) + '.'
        : E.sentence(x, r, lightest);
      r.checks.forEach(function (check) {
        var row = rows.insertRow();
        row.dataset.check = check.key;
        if (check === r.highest) row.className = 'pick';
        var status = c.keys ? 'index only' : check.utilisation <= 1 + 1e-9 ? 'passes' : 'fails';
        [check.name, check.where, E.fmt(check.utilisation, 3), status].forEach(function (value, i) {
          var cell = row.insertCell();
          if (i % 2) cell.className = 't';
          cell.textContent = value;
        });
      });
      var detail = (x.grade === 'own' ? 'Own values: ' : 'Assumed grade values: ') + 'SMYS ' + E.fmt(x.smys, 2)
        + ' and SMTS ' + E.fmt(x.smts, 2) + ' MPa; checked wall ' + E.fmt(r.checked_wall_mm, 2)
        + ' mm (1.0 mm allowance off, no mill under-tolerance); D/t ' + E.fmt(r.d_over_t, 2);
      if (r.burst) detail += '; burst pressure ' + E.fmt(r.burst.burst_pressure_mpa, 2) + ' MPa';
      if (r.collapse) detail += '; collapse pressure ' + E.fmt(r.collapse.collapse_pressure_mpa, 2) + ' MPa';
      if (r.combined) detail += '; yield tension ' + E.fmt(r.combined.yield_tension_kn, 0) + ' kN';
      if (!c.keys) detail += '. Lightest passing wall: ' + (lightest === null ? 'none in range' : E.fmt(lightest, 2) + ' mm')
        + ', with the same tension';
      $('rw-lightest').textContent = detail + '.';
      place(x);
    }

    function update(e) {
      if (e.target === kind && kind.value !== kind.dataset.configured) configure();
      if ([kind, service, pipe].includes(e.target)) {
        if (generic) all.checked = false;
        generic = false;
      }
      run();
    }
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!$('rw-continue').hidden) generic = true;
      run();
    });
    $('rw-reset').addEventListener('click', function () { example('single'); });
    $('rw-example').addEventListener('click', function () { example(kind.value); });
    all.addEventListener('change', chart);
    match.addEventListener('change', chart);
    $('rw-show').addEventListener('click', function () {
      var list = $('rw-points');
      list.hidden = !list.hidden;
      this.setAttribute('aria-expanded', String(!list.hidden));
      this.textContent = list.hidden ? 'Read point values' : 'Hide point values';
    });
    $('rw-source').addEventListener('click', function () { $('fold-fleet').open = true; });
    example('single');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());
