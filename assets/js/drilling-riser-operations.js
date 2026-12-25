/* Drilling riser operations article: operation selector, envelope check and
 * disconnect timeline. The page is complete without this script; the script hides
 * the panels that are not selected and turns two figures into tools.
 * Results are precomputed by digitalmodel; this file only interpolates them. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else {
    root.DrillingRiser = factory();
    if (root.document) root.DrillingRiser.start(root.document);
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var CHECKS = {
    lower: 'Lower flex joint angle',
    upper: 'Upper flex joint angle',
    stroke: 'Stroke',
    conductor: 'Conductor bending',
    stress: 'Riser stress'
  };
  var MODES = { drilling: 'Drilling', connected: 'Connected, not drilling', survival: 'Survival' };

  // Accepted inputs: a finite JS number inside the axis. Number.isFinite refuses NaN,
  // infinities, null, undefined, booleans, strings, dates, BigInt and objects without coercion.
  function bracket(axis, value) {
    if (!Number.isFinite(value)) return null;
    if (value < axis[0] || value > axis[axis.length - 1]) return null;
    var i = 1;
    while (i < axis.length - 1 && axis[i] < value) i += 1;
    return i;
  }

  // Angles are linear in offset and in current squared, so the current axis is
  // interpolated on speed squared.
  function interpolate(table, currents, offsets, current, offset) {
    var i = bracket(currents, current);
    var j = bracket(offsets, offset);
    if (i === null || j === null) return null;
    var a = currents[i - 1] * currents[i - 1];
    var b = currents[i] * currents[i];
    var u = (current * current - a) / (b - a);
    var v = (offset - offsets[j - 1]) / (offsets[j] - offsets[j - 1]);
    return (1 - u) * ((1 - v) * table[i - 1][j - 1] + v * table[i - 1][j])
      + u * ((1 - v) * table[i][j - 1] + v * table[i][j]);
  }

  function response(data, depth, profile, current, offset) {
    var grid = data.depths[depth].grid[profile];
    function at(name) {
      return interpolate(grid[name], data.grid_currents_m_s, data.grid_offsets_pct, current, offset);
    }
    return {
      lower: at('lower_angle_deg'), upper: at('upper_angle_deg'), stroke: at('stroke_out_m'),
      conductor: at('conductor_moment_mnm'), stress: at('stress_ratio')
    };
  }

  // A state is five finite numbers. Any other state (for example from outside the grid)
  // has no utilisation: null, never a pass.
  function utilisation(data, state, mode) {
    if (!state || !Object.keys(CHECKS).every(function (key) { return Number.isFinite(state[key]); })) return null;
    var c = data.criteria[mode];
    function angle(value) {
      var mean = Math.abs(value);
      return Math.max(mean / c.mean_angle_limit_deg,
        (mean + c.wave_angle_allowance_deg) / c.max_angle_limit_deg);
    }
    return {
      lower: angle(state.lower), upper: angle(state.upper),
      stroke: (state.stroke + c.heave_allowance_m) / c.stroke_limit_m,
      conductor: state.conductor / (c.conductor_fraction_of_yield * data.conductor_yield_moment_mnm),
      stress: state.stress / c.stress_fraction_of_yield
    };
  }

  function governing(use) {
    if (!use) return null;
    return Object.keys(use).reduce(function (a, b) { return use[b] > use[a] ? b : a; });
  }

  function offsetAt(track, step, time) {
    var i = Math.min(Math.floor(time / step), track.length - 2);
    return track[i] + (time / step - i) * (track[i + 1] - track[i]);
  }

  function circles(scenario, sequence, preparation) {
    var end = scenario.disconnect_time_s;
    var red = end - sequence;
    if (red <= 0) return { status: 'not_enough_time', end: end };
    var yellow = Math.max(0, red - preparation);
    return {
      status: red < preparation ? 'no_preparation_time' : 'ok', end: end, red: red, yellow: yellow,
      redOffset: offsetAt(scenario.track_offset_m, scenario.track_step_s, red),
      yellowOffset: offsetAt(scenario.track_offset_m, scenario.track_step_s, yellow)
    };
  }

  function startSelector(doc) {
    var box = doc.getElementById('operations');
    if (!box) return;
    var list = box.querySelector('.op-tabs');
    var tabs = Array.prototype.slice.call(list.querySelectorAll('a'));
    var panels = tabs.map(function (tab) { return doc.getElementById(tab.getAttribute('href').slice(1)); });
    list.setAttribute('role', 'tablist');
    list.setAttribute('aria-label', 'Operation');
    box.classList.add('is-live');

    function select(index, focus) {
      tabs.forEach(function (tab, i) {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
      if (focus) tabs[index].focus();
    }
    tabs.forEach(function (tab, i) {
      var item = tab.parentElement;
      if (item !== list) item.setAttribute('role', 'presentation');
      tab.setAttribute('role', 'tab');
      tab.id = tab.id || 'tab-' + panels[i].id;
      tab.setAttribute('aria-controls', panels[i].id);
      panels[i].setAttribute('role', 'tabpanel');
      panels[i].setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', function (event) {
        event.preventDefault();
        select(i, false);
      });
      tab.addEventListener('keydown', function (event) {
        var move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
        var next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
          : move ? (i + move + tabs.length) % tabs.length : null;
        if (next === null) return;
        event.preventDefault();
        select(next, true);
      });
    });
    var wanted = doc.defaultView ? doc.defaultView.location.hash.slice(1) : '';
    var first = panels.findIndex(function (panel) { return panel.id === wanted; });
    select(first < 0 ? 0 : first, false);
  }

  function text(node, value) { node.textContent = value; }

  function startCheck(doc, data) {
    var form = doc.getElementById('envelope-check');
    if (!form) return;
    form.hidden = false;
    var out = doc.getElementById('envelope-check-result');
    var body = out.querySelector('tbody');

    function update() {
      var depth = form.elements.depth.value;
      var profile = form.elements.profile.value;
      var current = Number(form.elements.current.value);
      var offset = Number(form.elements.offset.value);
      text(doc.getElementById('check-current'), current.toFixed(2) + ' m/s (' + (current * 1.944).toFixed(1) + ' kt)');
      text(doc.getElementById('check-offset'), offset.toFixed(1) + ' % (' + Math.round(offset * depth / 100) + ' m)');
      var state = response(data, depth, profile, current, offset);
      var uses = Object.keys(MODES).map(function (mode) { return utilisation(data, state, mode); });
      body.textContent = '';
      Object.keys(CHECKS).forEach(function (key) {
        var row = body.insertRow();
        var head = doc.createElement('th');
        head.scope = 'row';
        text(head, CHECKS[key]);
        row.appendChild(head);
        uses.forEach(function (use) {
          var cell = row.insertCell();
          text(cell, use ? use[key].toFixed(2) + (use[key] > 1 ? ' over' : '') : 'n/a');
          cell.className = use && use[key] > 1 ? 'over' : '';
        });
      });
      text(out.querySelector('.verdict'), Object.keys(MODES).map(function (mode, i) {
        var worst = governing(uses[i]);
        if (worst === null) return MODES[mode] + ': outside the data, no check';
        return MODES[mode] + ': ' + (uses[i][worst] > 1 ? 'outside, ' : 'inside, ')
          + CHECKS[worst].toLowerCase() + ' at ' + uses[i][worst].toFixed(2);
      }).join('. ') + '.');
      doc.querySelectorAll('.env-point').forEach(function (mark) {
        var on = mark.getAttribute('data-panel') === depth + '-' + profile;
        mark.setAttribute('visibility', on ? 'visible' : 'hidden');
        if (!on) return;
        var box = mark.getAttribute('data-box').split(' ').map(Number);
        mark.setAttribute('cx', box[0] + (offset + 10) / 20 * box[2]);
        mark.setAttribute('cy', box[1] + box[3] - current / 2.25 * box[3]);
      });
    }
    form.addEventListener('input', update);
    form.addEventListener('submit', function (event) { event.preventDefault(); });
    update();
  }

  function startTimeline(doc, data) {
    var form = doc.getElementById('timeline-check');
    if (!form) return;
    form.hidden = false;
    function update() {
      var sequence = Number(form.elements.sequence.value);
      var preparation = Number(form.elements.preparation.value);
      text(doc.getElementById('check-sequence'), sequence + ' s');
      text(doc.getElementById('check-preparation'), preparation + ' s');
      doc.querySelectorAll('.tl-row').forEach(function (row) {
        var scenario = data.depths[row.getAttribute('data-depth')].station_loss[row.getAttribute('data-scenario')];
        var result = circles(scenario, sequence, preparation);
        var x0 = Number(row.getAttribute('data-x0'));
        var scale = Number(row.getAttribute('data-scale'));
        function bar(name, from, to) {
          var rect = row.querySelector('.' + name);
          rect.setAttribute('x', x0 + from * scale);
          rect.setAttribute('width', Math.max(0, (to - from) * scale));
        }
        var label = row.querySelector('.tl-note');
        if (result.status === 'not_enough_time') {
          bar('tl-free', 0, 0); bar('tl-yellow', 0, 0); bar('tl-red', 0, result.end);
          text(label, 'Limit reached in ' + Math.round(result.end) + ' s, before the sequence ends');
          return;
        }
        bar('tl-free', 0, result.yellow); bar('tl-yellow', result.yellow, result.red); bar('tl-red', result.red, result.end);
        text(label, 'Yellow ' + Math.round(result.yellowOffset) + ' m, red ' + Math.round(result.redOffset)
          + ' m, limit ' + Math.round(scenario.disconnect_offset_m) + ' m at ' + Math.round(result.end) + ' s');
      });
    }
    form.addEventListener('input', update);
    form.addEventListener('submit', function (event) { event.preventDefault(); });
    update();
  }

  function start(doc) {
    function run() {
      startSelector(doc);
      var source = doc.getElementById('riser-data');
      if (!source) return;
      var data = JSON.parse(source.textContent);
      startCheck(doc, data);
      startTimeline(doc, data);
    }
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', run);
    else run();
  }

  return {
    interpolate: interpolate, response: response, utilisation: utilisation,
    governing: governing, circles: circles, start: start
  };
}));
