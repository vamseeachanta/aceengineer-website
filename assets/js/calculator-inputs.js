/**
 * Input checks and result display shared by the calculator pages (PRO-124).
 *
 * A calculator page describes each numeric input once (id, label, unit, allowed range and an
 * optional unit-slip hint) and calls CalcInputs.read() before it computes. When an input is
 * blank, not a number, or outside the range of the method, the page shows no result and no
 * pass: the old result is cleared, and a message names the field, the value received, what is
 * allowed with its unit and the next step. The wording follows the MCP tools
 * (mcp-server/validate.js): "Input refused. <field>: received <value>. Enter <range>."
 *
 * The message box has role="alert", so a screen reader reads it when it appears, and each
 * refused input is marked aria-invalid and points at the message with aria-describedby.
 *
 * A verdict is shown in words (PASS or FAIL), not by colour alone, and a utilisation that would
 * round to the limit beside a fail gets one more digit (CalcInputs.ratioText).
 *
 * Classic script: exposes window.CalcInputs; also exported for Jest.
 */

'use strict';

(function (root) {
  var MAX_SHOWN_TEXT = 40;

  function plain(value) {
    return String(Number(value.toPrecision(7)));
  }

  function withUnit(text, unit) {
    return unit ? text + ' ' + unit : text;
  }

  /** The allowed range as one phrase, for example "a number greater than 0 and at most 5 m". */
  function rangeText(spec) {
    var unit = spec.unit || '';
    var kind = spec.integer ? 'a whole number' : 'a number';
    var low = spec.min !== undefined ? ['at least', spec.min]
      : spec.minExclusive !== undefined ? ['greater than', spec.minExclusive] : null;
    var high = spec.max !== undefined ? ['at most', spec.max]
      : spec.maxExclusive !== undefined ? ['less than', spec.maxExclusive] : null;
    if (low && high && low[0] === 'at least' && high[0] === 'at most') {
      return withUnit(kind + ' from ' + low[1] + ' to ' + high[1], unit);
    }
    if (low && high) return withUnit(kind + ' ' + low[0] + ' ' + low[1] + ' and ' + high[0] + ' ' + high[1], unit);
    if (low) return withUnit(kind + ' ' + low[0] + ' ' + low[1], unit);
    if (high) return withUnit(kind + ' ' + high[0] + ' ' + high[1], unit);
    return unit ? kind + ' in ' + unit : kind;
  }

  function outside(value, spec) {
    if (spec.min !== undefined && value < spec.min) return true;
    if (spec.minExclusive !== undefined && value <= spec.minExclusive) return true;
    if (spec.max !== undefined && value > spec.max) return true;
    if (spec.maxExclusive !== undefined && value >= spec.maxExclusive) return true;
    return false;
  }

  /**
   * Checks one raw input. `raw` is the field's text; `badInput` is true when the browser holds
   * text in a number field that it cannot read as a number (the field's value is then "").
   * Returns { value } or { error }.
   */
  function check(raw, spec, badInput) {
    var text = raw === undefined || raw === null ? '' : String(raw).trim();
    var allowed = rangeText(spec);
    var next = ' Enter ' + allowed + '.';
    if (badInput) {
      return { error: spec.label + ': the text entered is not a number.' + next };
    }
    if (text === '') {
      return { error: spec.label + ' is empty.' + next };
    }
    if (!/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(text)) {
      var shown = Array.from(text).length <= MAX_SHOWN_TEXT ? JSON.stringify(text) : 'a text of ' + Array.from(text).length + ' characters';
      return { error: spec.label + ': received ' + shown + ', which is not a number.' + next };
    }
    var value = Number(text);
    if (!Number.isFinite(value)) {
      return { error: spec.label + ': received a number too large to represent.' + next };
    }
    if (spec.integer && !Number.isInteger(value)) {
      return { error: spec.label + ': received ' + withUnit(plain(value), spec.unit) + ', which is not a whole number.' + next };
    }
    if (outside(value, spec)) {
      var message = spec.label + ': received ' + withUnit(plain(value), spec.unit) + '.' + next;
      if (spec.hint) message += ' ' + spec.hint;
      return { error: message };
    }
    return { value: value };
  }

  /**
   * Reads and checks the inputs `specs` from the document. Returns { values, errors }, where
   * values maps id to number and errors is a list of { id, message }. Each spec:
   *   { id, label, unit, min | minExclusive, max | maxExclusive, integer, hint, optional }
   * An optional field that is blank gives undefined and no error.
   */
  function read(specs, doc) {
    doc = doc || root.document;
    var values = {};
    var errors = [];
    specs.forEach(function (spec) {
      var el = doc.getElementById(spec.id);
      if (!el) {
        errors.push({ id: spec.id, message: spec.label + ' is missing from the page. Reload the page.' });
        return;
      }
      var badInput = !!(el.validity && el.validity.badInput);
      if (spec.optional && !badInput && String(el.value).trim() === '') {
        values[spec.id] = undefined;
        return;
      }
      var result = check(el.value, spec, badInput);
      if (result.error) errors.push({ id: spec.id, message: result.error });
      else values[spec.id] = result.value;
    });
    return { values: values, errors: errors };
  }

  /** The message box for a page: an existing element with this id, or one created before `before`. */
  function box(boxId, before, doc) {
    doc = doc || root.document;
    var el = doc.getElementById(boxId);
    if (!el) {
      el = doc.createElement('div');
      el.id = boxId;
      var anchor = typeof before === 'string' ? doc.getElementById(before) : before;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(el, anchor);
      else doc.body.appendChild(el);
    }
    el.className = 'alert alert-danger calc-refusal';
    el.setAttribute('role', 'alert');
    el.setAttribute('tabindex', '-1');
    return el;
  }

  function markFields(specs, errors, boxId, doc) {
    doc = doc || root.document;
    var refused = {};
    errors.forEach(function (e) { refused[e.id] = true; });
    specs.forEach(function (spec) {
      var el = doc.getElementById(spec.id);
      if (!el) return;
      var described = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (id) {
        return id && id !== boxId;
      });
      if (refused[spec.id]) {
        el.setAttribute('aria-invalid', 'true');
        described.push(boxId);
      } else {
        el.removeAttribute('aria-invalid');
      }
      if (described.length) el.setAttribute('aria-describedby', described.join(' '));
      else el.removeAttribute('aria-describedby');
    });
  }

  /**
   * Shows the refusal for `errors` (from read() or a page's own relation checks) in the box,
   * marks the refused fields, and moves keyboard focus to the message.
   */
  function refuse(errors, options) {
    var doc = options.doc || root.document;
    var el = box(options.boxId, options.before, doc);
    while (el.firstChild) el.removeChild(el.firstChild);
    var head = doc.createElement('strong');
    head.textContent = 'Input refused. No result is shown.';
    el.appendChild(head);
    var list = doc.createElement('ul');
    errors.forEach(function (e) {
      var item = doc.createElement('li');
      var field = doc.getElementById(e.id);
      if (field) {
        // Each message links to its field, so a keyboard user can go straight to it.
        var link = doc.createElement('a');
        link.href = '#' + e.id;
        link.textContent = e.message;
        link.addEventListener('click', function (event) {
          event.preventDefault();
          if (typeof field.focus === 'function') field.focus();
        });
        item.appendChild(link);
      } else {
        item.textContent = e.message;
      }
      list.appendChild(item);
    });
    el.appendChild(list);
    el.hidden = false;
    el.style.display = '';
    if (options.specs) markFields(options.specs, errors, options.boxId, doc);
    // Focus moves to the message (it is read once, and on a phone it scrolls into view below the
    // inputs); each message links to its field. A page that checks as the user types passes
    // focus: false so that typing is not interrupted.
    if (options.focus !== false && errors.length && typeof el.focus === 'function') el.focus();
  }

  /** Hides the refusal box and clears the field marks. */
  function accept(options) {
    var doc = options.doc || root.document;
    var el = doc.getElementById(options.boxId);
    if (el) {
      while (el.firstChild) el.removeChild(el.firstChild);
      el.hidden = true;
      el.style.display = 'none';
    }
    if (options.specs) markFields(options.specs, [], options.boxId, doc);
  }

  /**
   * Clears a result display: each id in `textIds` shows "--" (or its data-empty text), the
   * classes in `classIds` lose result-success, result-warning and result-danger, and each id in
   * `hideIds` is hidden. Plotly charts in `chartIds` are purged.
   */
  function clear(spec, doc) {
    doc = doc || root.document;
    (spec.textIds || []).forEach(function (id) {
      var el = doc.getElementById(id);
      if (el) el.textContent = el.getAttribute('data-empty') || '--';
    });
    (spec.classIds || []).forEach(function (id) {
      var el = doc.getElementById(id);
      if (el) el.classList.remove('result-success', 'result-warning', 'result-danger');
    });
    (spec.hideIds || []).forEach(function (id) {
      var el = doc.getElementById(id);
      if (el) el.style.display = 'none';
    });
    (spec.chartIds || []).forEach(function (id) {
      cancelPendingPlot(id);
      var el = doc.getElementById(id);
      if (!el) return;
      if (root.Plotly && typeof root.Plotly.purge === 'function') {
        try { root.Plotly.purge(el); } catch (e) { /* nothing drawn yet */ }
      }
      while (el.firstChild) el.removeChild(el.firstChild);
    });
    (spec.verdictIds || []).forEach(function (id) {
      var el = doc.getElementById(id);
      if (el) el.textContent = '';
    });
  }

  /**
   * Clears the result as soon as any watched input is edited, so that an old result never stands
   * beside an input it was not computed from. A per-field check is not enough: an edit can pass
   * its own range and still break a relation between fields (a corrosion allowance larger than
   * the wall), which only the page's Calculate checks. `onEdit(id)` runs on each edit.
   */
  function watch(specs, onEdit, doc) {
    doc = doc || root.document;
    specs.forEach(function (spec) {
      var el = doc.getElementById(spec.id);
      if (!el || el.getAttribute('data-calc-watch') === '1') return;
      el.setAttribute('data-calc-watch', '1');
      el.addEventListener('input', function () { onEdit(spec.id); });
    });
  }

  /**
   * A ratio as text with `digits` decimals. When the check fails but the rounded text does not
   * exceed `limit` (for example 1.004 shown as "1.00"), one more digit is shown, and more up to
   * six decimals, so that a fail never reads as a value at the limit. `scale` turns a ratio into
   * a percentage (100) for pages that show one. With `below` true the check fails when the value
   * is below the limit (a fatigue life under the design life), and digits are added while the
   * rounded text still reaches the limit.
   */
  function ratioText(ratio, passing, digits, limit, scale, below) {
    digits = digits === undefined ? 2 : digits;
    limit = limit === undefined ? 1 : limit;
    scale = scale || 1;
    if (!Number.isFinite(ratio)) return ratio > 0 ? 'above any finite limit' : 'not a number';
    var shown = ratio * scale;
    var d = digits;
    var text = shown.toFixed(d);
    var reads = below
      ? function () { return Number(text) >= limit * scale; }
      : function () { return Number(text) <= limit * scale; };
    if (!passing) {
      while (reads() && d < digits + 4) {
        d += 1;
        text = shown.toFixed(d);
      }
    }
    return text;
  }

  /**
   * `text` (a rounded display of `value`), or `value` with more decimals, up to `maxDigits`,
   * when the rounded text reads zero for a value that is not zero, so that the sign can be read
   * beside a verdict that depends on it (an NPV of -0.004 $M beside NOT VIABLE).
   */
  function nonZeroText(value, text, maxDigits) {
    if (value === 0 || !Number.isFinite(value) || Number(String(text).replace(/[^0-9.eE+-]/g, '')) !== 0) return text;
    var d = 1;
    var shown = value.toFixed(d);
    while (Number(shown) === 0 && d < maxDigits) {
      d += 1;
      shown = value.toFixed(d);
    }
    return shown;
  }

  /** "PASS" or "FAIL" with the criterion, as text in `el`, so that the verdict does not rest on colour. */
  function verdict(el, passing, criterion) {
    if (!el) return;
    el.textContent = (passing ? 'PASS' : 'FAIL') + (criterion ? ' (' + criterion + ')' : '');
    el.setAttribute('data-verdict', passing ? 'pass' : 'fail');
  }

  // A calculation can finish while the deferred chart library is downloading.
  // Edits and recalculations must also invalidate any drawing still waiting for it.
  var pendingPlots = new Map();

  function cancelPendingPlot(id) {
    if (!pendingPlots.has(id)) return;
    root.document.removeEventListener('DOMContentLoaded', pendingPlots.get(id));
    pendingPlots.delete(id);
  }

  function plotWhenReady(id, traces, layout, config) {
    cancelPendingPlot(id);
    if (root.Plotly) return root.Plotly.newPlot(id, traces, layout, config);
    function draw() {
      pendingPlots.delete(id);
      if (root.Plotly) root.Plotly.newPlot(id, traces, layout, config);
    }
    pendingPlots.set(id, draw);
    root.document.addEventListener('DOMContentLoaded', draw, { once: true });
  }

  var api = {
    plotWhenReady: plotWhenReady,
    check: check,
    read: read,
    refuse: refuse,
    accept: accept,
    clear: clear,
    watch: watch,
    rangeText: rangeText,
    ratioText: ratioText,
    nonZeroText: nonZeroText,
    verdict: verdict,
  };

  root.CalcInputs = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
