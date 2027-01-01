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

    function ownValues(x) { return x.grade === 'own'; }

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
      $('rw-you-title').textContent = 'Your riser: ' + E.fmt(x.depth_m, 0) + ' m, wall/D ' + E.fmt(ratio, 4)
        + (off ? ' (outside the chart, drawn at its edge)' : '');
      $('rw-offchart').textContent = off ? 'Your riser lies outside the chart and is drawn at its edge.' : '';
    }

    function run() {
      var x = read();
      var errors = E.validate(x);
      var rows = $('rw-rows');
      if (errors.length) {
        $('rw-answer').textContent = 'No result: ' + errors.join(' ');
        rows.innerHTML = '';
        $('rw-lightest').textContent = '';
        if (you) you.style.display = 'none';
        return;
      }
      var r = E.check(x);
      var lightest = E.lightestWall(x);
      $('rw-answer').textContent = E.sentence(x, r, lightest);
      var html = '';
      r.checks.forEach(function (c) {
        var ok = c.utilisation <= 1 * (1 + 1e-9);
        html += '<tr' + (c === r.highest ? ' class="pick"' : '') + '><td>' + c.name + '</td><td class="t">' + c.where
          + '</td><td>' + E.fmt(c.utilisation, 3) + '</td><td class="t">' + (ok ? 'passes' : 'fails') + '</td></tr>';
      });
      rows.innerHTML = html;
      $('rw-lightest').textContent = (ownValues(x) ? 'Own values: ' : 'Assumed grade values: ') + 'SMYS ' + E.fmt(x.smys, 2) + ' and SMTS ' + E.fmt(x.smts, 2) + ' MPa; checked wall ' + E.fmt(r.checked_wall_mm, 2) + ' mm (1.0 mm allowance off, no mill under-tolerance); D/t '
        + E.fmt(r.d_over_t, 2) + '; burst pressure ' + E.fmt(r.burst.burst_pressure_mpa, 2) + ' MPa; collapse pressure '
        + E.fmt(r.collapse.collapse_pressure_mpa, 2) + ' MPa; yield tension ' + E.fmt(r.combined.yield_tension_kn, 0)
        + ' kN. Lightest passing wall: ' + (lightest === null ? 'none up to 40 % of D' : E.fmt(lightest, 2) + ' mm')
        + ', with the same tension.';
      place(x);
    }

    fill(E.DEFAULTS);
    form.addEventListener('input', run);
    form.addEventListener('change', run);
    form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
    $('rw-reset').addEventListener('click', function () { fill(E.DEFAULTS); run(); });
    run();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());
