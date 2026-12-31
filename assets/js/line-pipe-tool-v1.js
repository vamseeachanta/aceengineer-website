// Interactive wall picker for content/blog/pipeline-burst-pressure-api-rp-1111.html.
// Lookup: line-pipe-table.js (port of digitalmodel #9696, parity-tested).
// Exact calculation: line-pipe-exact.js (live Deckhand tools, on request only).
// The worked example is rendered into the HTML by
// scripts/articles/line_pipe_tool_static.js, so nothing is downloaded until the
// reader changes an input.
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LinePipeTool = api;
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DATA = '../assets/data/line-pipe-table-v1/';
  const CODE = { 'API-RP-1111': 'API RP 1111', 'DNV-ST-F101': 'DNV-ST-F101', 'ASME-B31.4': 'ASME B31.4', 'ASME-B31.8': 'ASME B31.8' };
  const STATE = { pressure: 'pressure containment', collapse: 'collapse', propagation: 'buckle propagation' };
  const STATE_SHORT = { pressure: 'Pressure', collapse: 'Collapse', propagation: 'Propagation' };
  const CODES = Object.keys(CODE);
  const STATES = Object.keys(STATE);
  const WORKED = { size: '12', od: '323.85', grade: 'X65 (worked)', pressure: '30', depth: '1500' };

  const mm = v => v.toFixed(3);
  const num = v => String(Number(v.toPrecision(6)));
  const nps = v => 'NPS ' + num(v);
  const wallName = w => (w.labels.length ? w.labels.join(' / ') : 'no schedule name');

  function parse(text) {
    const s = String(text == null ? '' : text).trim().replace(',', '.');
    if (s === '') return { empty: true };
    if (!/^[+]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return { wrong: true };
    return { value: Number(s) };
  }

  // Read the form. Returns {query} or {problem: [field, sentence]}.
  function readInputs(values, index) {
    const od = parse(values.od);
    const p = parse(values.pressure);
    const d = parse(values.depth);
    if (od.empty) return { problem: ['od', 'Choose a size or type an outside diameter in mm.'] };
    if (od.wrong || !(od.value > 0)) return { problem: ['od', 'The outside diameter must be a positive number of millimetres.'] };
    if (!values.grade) return { problem: ['grade', 'Choose a grade.'] };
    if (p.empty) return { problem: ['pressure', 'Type a design pressure in MPa.'] };
    if (p.wrong) return { problem: ['pressure', 'The design pressure must be a number of MPa.'] };
    if (d.empty) return { problem: ['depth', 'Type a water depth in metres.'] };
    if (d.wrong) return { problem: ['depth', 'The water depth must be a number of metres.'] };
    const query = { grade: values.grade, pressure_mpa: p.value, depth_m: d.value };
    const size = index && index.sizes.find(s => String(s.nps) === values.size && Math.abs(s.od_mm - od.value) <= 1e-6);
    if (size) query.nps = size.nps; else query.od_mm = od.value;
    return { query };
  }

  function outsideSentence(answer, index) {
    const p = index.pressures_mpa;
    const d = index.depths_m;
    const ods = index.sizes.map(s => s.od_mm);
    if (!index.grades[answer.grade]) return 'Grade ' + answer.grade + ' is not in the table.';
    if (answer.pressure_mpa < p[0] || answer.pressure_mpa > p[p.length - 1]) {
      return 'A design pressure of ' + num(answer.pressure_mpa) + ' MPa is outside the table, which covers ' + num(p[0]) + ' to ' + num(p[p.length - 1]) + ' MPa.';
    }
    if (answer.depth_m < d[0] || answer.depth_m > d[d.length - 1]) {
      return 'A water depth of ' + num(answer.depth_m) + ' m is outside the table, which covers ' + num(d[0]) + ' to ' + num(d[d.length - 1]) + ' m.';
    }
    return 'An outside diameter of ' + num(answer.od_mm) + ' mm is outside the table, which covers ' + num(ods[0]) + ' mm (NPS 2) to ' +
      num(ods[ods.length - 1]) + ' mm (NPS 48).';
  }

  function nullReason(reason) {
    if (!reason) return '';
    if (reason.startsWith('unsupported')) return 'outside the range of its equation (15 < D/t2 < 45)';
    if (reason.startsWith('failed')) return 'no solution in the search range';
    if (reason.startsWith('crosses')) return 'not interpolated: ' + reason.replace('crosses', 'the answer crosses');
    return 'not interpolated: ' + reason;
  }

  // Everything the page shows for one answer, as plain data (tested in Node).
  function describe(answer, index) {
    if (answer.status === 'invalid') return { kind: 'invalid', mark: 'No answer', sentence: answer.reason };
    if (answer.status === 'outside the table') {
      return { kind: 'outside', mark: 'Outside the table', sentence: outsideSentence(answer, index) + ' No number is given.', exactOffer: true };
    }
    const checks = index.checks;
    const between = answer.interpolated.includes('diameter');
    let mark = 'Listed size';
    if (between) mark = 'Interpolated between ' + nps(answer.between[0]) + ' and ' + nps(answer.between[1]);
    else if (answer.interpolated.length) mark = 'Listed size, required walls interpolated between grid loads';
    const rows = checks.map((check, i) => ({
      code: check.code, state: check.state, proxy: check.api_proxy, required: answer.required_mm[i],
      note: answer.required_mm[i] === null ? nullReason(answer.reasons[i]) : '',
    }));
    const gov = answer.governing || answer.governing_supported;
    let sentence;
    if (!gov) {
      sentence = 'No check has a result here, so no wall is given.';
    } else {
      const first = gov[0];
      const codes = gov.map(i => CODE[checks[i].code]).join(' and ');
      const what = STATE[checks[first].state] + ' under ' + codes;
      if (answer.governing) {
        sentence = 'Governing check: ' + what + ', ' + mm(answer.required_mm[first]) + ' mm required.';
      } else {
        const open = checks.map((c, i) => (answer.required_mm[i] === null && !c.api_proxy ? CODE[c.code] + ' ' + STATE[c.state] : null)).filter(Boolean);
        sentence = 'Governing check not established: ' + open.join(' and ') + ' has no result. Of the others, ' + what +
          ' needs the most wall, ' + mm(answer.required_mm[first]) + ' mm.';
      }
    }
    let walls = null;
    let lightest = null;
    if (answer.walls) {
      walls = answer.walls.map((w, j) => {
        const byCode = CODES.map(code => {
          const us = checks.map((c, i) => (c.code === code ? answer.utilisation[i][j] : undefined)).filter(u => u !== undefined);
          return us.some(u => u === null) && !us.some(u => u !== null && u > 1) ? null : Math.max(...us.filter(u => u !== null));
        });
        return { mm: w.mm, name: wallName(w), byCode, passing: answer.passing[j] };
      });
      if (answer.lightest !== null) {
        const w = answer.walls[answer.lightest];
        lightest = 'Lightest listed wall that passes every check: ' + mm(w.mm) + ' mm (' + wallName(w) + ').';
      } else if (!walls.length) {
        lightest = 'The catalogue lists no walls for ' + nps(answer.nps) + ', so only the required walls are given.';
      } else {
        const open = answer.passing.indexOf(null);
        const firstOpen = open >= 0 && answer.passing.slice(0, open).every(p => p === false);
        lightest = firstOpen
          ? 'No listed wall can be recommended: ' + mm(walls[open].mm) + ' mm passes every check with a result, but a check there is outside its range.'
          : 'No listed wall passes every check. The thickest is ' + mm(walls[walls.length - 1].mm) + ' mm.';
      }
    } else {
      lightest = 'Listed walls are checked at table sizes only. Choose ' + nps(answer.between[0]) + ' or ' + nps(answer.between[1]) + ' to see them.';
    }
    return { kind: answer.status, mark, sentence, lightest, lightestIndex: answer.walls ? answer.lightest : null, rows, walls,
      exactOffer: answer.status === 'interpolated' };
  }

  // ---- DOM ----------------------------------------------------------------

  function el(doc, tag, text, cls) {
    const node = doc.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function renderInto(doc, view) {
    const $ = id => doc.getElementById('lp-' + id);
    const mark = $('mark');
    mark.textContent = view.mark;
    mark.className = 'lp-mark lp-' + view.kind.replace(/ .*/, '');
    $('answer').textContent = [view.sentence, view.lightest].filter(Boolean).join(' ');
    const results = $('results');
    results.hidden = !view.rows;
    if (view.rows) {
      const bars = $('bars');
      const values = view.rows.map(r => r.required).filter(v => v !== null);
      const top = Math.max(...values, ...(view.walls || []).map(w => w.mm), 1);
      const scale = Math.ceil(top / 5) * 5;
      bars.replaceChildren();
      for (const code of CODES) {
        const group = el(doc, 'div', null, 'lp-group');
        group.append(el(doc, 'div', CODE[code] + (code.startsWith('ASME') ? '*' : ''), 'lp-code'));
        for (const r of view.rows.filter(x => x.code === code)) {
          const row = el(doc, 'div', null, 'lp-bar-row');
          row.append(el(doc, 'span', STATE_SHORT[r.state], 'lp-state'));
          const track = el(doc, 'span', null, 'lp-track');
          track.setAttribute('aria-hidden', 'true');
          if (r.required !== null) {
            const fill = el(doc, 'span', null, 'lp-fill lp-' + r.state);
            fill.style.width = (100 * r.required / scale).toFixed(2) + '%';
            track.append(fill);
          }
          row.append(track, el(doc, 'span', r.required === null ? 'none' : mm(r.required), 'lp-val'));
          group.append(row);
        }
        bars.append(group);
      }
      $('scale').textContent = 'Bar length: required wall, full width ' + scale + ' mm.';
      const body = $('req');
      body.replaceChildren();
      for (const code of CODES) {
        const tr = el(doc, 'tr');
        const th = el(doc, 'th', CODE[code]);
        th.scope = 'row';
        tr.append(th);
        for (const state of STATES) {
          const r = view.rows.find(x => x.code === code && x.state === state);
          const td = el(doc, 'td', r.required === null ? '—' : mm(r.required) + (r.proxy ? '*' : ''));
          if (r.note) td.title = r.note;
          tr.append(td);
        }
        body.append(tr);
      }
      const notes = view.rows.filter(r => r.note && !r.proxy).map(r => CODE[r.code] + ' ' + STATE[r.state] + ': ' + r.note + '.');
      $('req-notes').textContent = notes.join(' ');
      const wallsBox = $('walls-box');
      wallsBox.hidden = !(view.walls && view.walls.length);
      if (view.walls) {
        const wb = $('walls');
        wb.replaceChildren();
        view.walls.forEach((w, j) => {
          const tr = el(doc, 'tr');
          if (j === view.lightestIndex) tr.className = 'lp-lightest';
          const th = el(doc, 'th', mm(w.mm));
          th.scope = 'row';
          tr.append(th, el(doc, 'td', w.name));
          w.byCode.forEach(u => tr.append(el(doc, 'td', u === null ? 'open' : u.toFixed(3))));
          tr.append(el(doc, 'td', w.passing === true ? 'Passes' : w.passing === false ? 'Fails' : 'Open'));
          wb.append(tr);
        });
      }
    }
    $('exact').hidden = !view.exactOffer;
  }

  function exactView(doc, out) {
    const list = el(doc, 'ul');
    const order = ['API-RP-1111', 'DNV-ST-F101', 'ASME-B31.4', 'ASME-B31.8'];
    out.results.slice().sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)).forEach(r => {
      const text = r.error
        ? CODE[r.code] + ' ' + STATE[r.state] + ' (' + r.tool + '): no result. ' + r.error
        : CODE[r.code] + ' ' + STATE[r.state] + ': ' + (Math.ceil(r.wall_mm * 1000 - 1e-6) / 1000).toFixed(3) + ' mm (' + r.tool +
          (r.tool === 'pipe_wall_thickness' ? ', wall given directly' : ', utilisation ' + r.utilisation.toFixed(6) + ' at ' + r.wall_mm.toFixed(4) + ' mm') +
          (r.converged ? '' : '; not converged') + ').';
      list.append(el(doc, 'li', text));
    });
    return list;
  }

  function attach(doc, win) {
    const $ = id => doc.getElementById('lp-' + id);
    const form = $('form');
    if (!form || !win.LinePipeTable) return;
    const fields = { size: $('size'), od: $('od'), grade: $('grade'), pressure: $('pressure'), depth: $('depth') };
    const status = $('load');
    let index = null;
    const grades = {};
    let pending = null;
    let lastPipe = null;
    const get = url => win.fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    const values = () => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.value]));

    async function ensure(grade) {
      if (!index) index = await get(DATA + 'index.json');
      const entry = index.grades[grade];
      if (entry && !grades[grade]) grades[grade] = await get(DATA + entry.file);
      return entry ? grades[grade] : null;
    }

    function mark(field, message) {
      for (const [k, f] of Object.entries(fields)) f.setAttribute('aria-invalid', String(k === field));
      $('problem').textContent = message || '';
    }

    async function update() {
      const ticket = (pending = {});
      let gradeData;
      try {
        status.textContent = index ? '' : 'Loading the table…';
        gradeData = await ensure(fields.grade.value);
      } catch (e) {
        if (ticket !== pending) return;
        status.textContent = 'The table could not be loaded (' + e.message + '). The worked example below is still valid; reload to try again.';
        return;
      }
      if (ticket !== pending) return;
      status.textContent = '';
      const read = readInputs(values(), index);
      $('exact-out').replaceChildren();
      if (read.problem) {
        mark(read.problem[0], read.problem[1]);
        renderInto(doc, { kind: 'invalid', mark: 'No answer', sentence: read.problem[1] });
        return;
      }
      mark(null, '');
      const answer = win.LinePipeTable.lookup(index, gradeData, read.query);
      const view = describe(answer, index);
      renderInto(doc, view);
      const g = index.grades[read.query.grade];
      const od = read.query.od_mm !== undefined ? read.query.od_mm : index.sizes.find(s => s.nps === read.query.nps).od_mm;
      lastPipe = g ? { od_mm: od, grade: read.query.grade, smys_mpa: g.smys_mpa, smts_mpa: g.smts_mpa,
        pressure_mpa: read.query.pressure_mpa, depth_m: read.query.depth_m, starts: answer.required_mm || [] } : null;
      $('prompt').value = lastPipe && win.LinePipeExact ? win.LinePipeExact.prompt(lastPipe) : '';
      $('ask').textContent = answer.status === 'outside the table'
        ? 'Want the exact calculation for this pipe?'
        : 'Want the exact calculation for this size?';
    }

    fields.size.addEventListener('change', () => {
      const s = fields.size.value;
      if (s !== 'other' && index) {
        const size = index.sizes.find(x => String(x.nps) === s);
        if (size) fields.od.value = String(size.od_mm);
      } else if (s !== 'other') {
        const opt = fields.size.selectedOptions[0];
        if (opt && opt.dataset.od) fields.od.value = opt.dataset.od;
      } else {
        fields.od.focus();
      }
      update();
    });
    fields.od.addEventListener('input', () => {
      const v = parse(fields.od.value).value;
      const opt = [...fields.size.options].find(o => o.dataset.od && Math.abs(Number(o.dataset.od) - v) <= 1e-6);
      fields.size.value = opt ? opt.value : 'other';
      update();
    });
    for (const k of ['grade', 'pressure', 'depth']) fields[k].addEventListener(k === 'grade' ? 'change' : 'input', update);
    form.addEventListener('submit', e => { e.preventDefault(); update(); });
    $('reset').addEventListener('click', () => {
      fields.size.value = WORKED.size; fields.od.value = WORKED.od; fields.grade.value = WORKED.grade;
      fields.pressure.value = WORKED.pressure; fields.depth.value = WORKED.depth;
      update();
    });
    $('run').addEventListener('click', async () => {
      if (!lastPipe || !win.LinePipeExact) return;
      const out = $('exact-out');
      const button = $('run');
      button.disabled = true;
      out.replaceChildren(el(doc, 'p', 'Calling the Deckhand tools…'));
      try {
        const result = await win.LinePipeExact.exact(win.LinePipeExact.httpCaller(win.fetch.bind(win)), lastPipe, lastPipe.starts);
        out.replaceChildren(
          el(doc, 'p', 'Exact walls from the live Deckhand tools for ' + num(lastPipe.od_mm) + ' mm, ' + lastPipe.grade + ', ' +
            num(lastPipe.pressure_mpa) + ' MPa, ' + num(lastPipe.depth_m) + ' m (' + result.calls + ' tool calls, rounded up to 0.001 mm):'),
          exactView(doc, result),
          el(doc, 'p', 'Not covered by a live tool: DNV-ST-F101 propagation. Use the table value, or the developer route under Reproduce it with Deckhand.', 'note'));
      } catch (e) {
        out.replaceChildren(el(doc, 'p', 'The live tools could not be reached (' + e.message + '). Copy the prompt instead.'));
      } finally {
        button.disabled = false;
      }
    });
    $('copy').addEventListener('click', async () => {
      const box = $('prompt');
      try {
        await win.navigator.clipboard.writeText(box.value);
        $('copied').textContent = 'Prompt copied.';
      } catch (e) {
        box.select();
        $('copied').textContent = 'Select the text and copy it.';
      }
    });
    // Prefill the prompt for the worked example without loading the table.
    if (win.LinePipeExact) {
      $('prompt').value = win.LinePipeExact.prompt({ od_mm: 323.85, grade: 'X65 (worked)', smys_mpa: 448.16, smts_mpa: 530.9, pressure_mpa: 30, depth_m: 1500 });
    }
    lastPipe = { od_mm: 323.85, grade: 'X65 (worked)', smys_mpa: 448.16, smts_mpa: 530.9, pressure_mpa: 30, depth_m: 1500, starts: [] };
    form.hidden = false;
    const nojs = $('nojs');
    if (nojs) nojs.hidden = true;
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined' && !(typeof module === 'object' && module.exports)) {
    const start = () => attach(document, window);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }

  return { describe, renderInto, readInputs, attach, parse, WORKED, DATA };
}));
