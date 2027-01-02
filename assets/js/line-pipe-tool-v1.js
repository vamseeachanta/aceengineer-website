// Interactive wall picker for content/blog/pipeline-burst-pressure-api-rp-1111.html.
// Lookup: line-pipe-table-v1.js (port of digitalmodel #9696, parity-tested).
// Exact calculation: line-pipe-exact-v1.js (live Deckhand tools, on request only).
// The worked example is rendered into the HTML by
// scripts/articles/line_pipe_tool_static.js, so nothing is downloaded until the
// reader changes an input.
(function (root, factory) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const api = factory(() => (node ? require('./calculator-inputs.js') : root.CalcInputs),
    node ? require('./line-pipe-service-v1.js') : root.LinePipeService,
    node ? require('./line-pipe-map-v1.js') : root.LinePipeMap);
  if (node) module.exports = api;
  else root.LinePipeTool = api;
}(typeof self !== 'undefined' ? self : this, function (calcInputs, service, map) {
  'use strict';

  const DATA = '../assets/data/line-pipe-table-v1/';
  const CODE = { 'API-RP-1111': 'API RP 1111', 'DNV-ST-F101': 'DNV-ST-F101', 'ASME-B31.4': 'ASME B31.4', 'ASME-B31.8': 'ASME B31.8' };
  const STATE = { pressure: 'pressure containment', collapse: 'collapse', propagation: 'buckle propagation' };
  const STATE_SHORT = { pressure: 'Pressure', collapse: 'Collapse', propagation: 'Propagation' };
  const CODES = Object.keys(CODE);
  const STATES = Object.keys(STATE);
  const WORKED = { size: '12', od: '323.85', grade: 'X65 (worked)', pressure: '30', depth: '1500' };
  // A typed diameter names a listed size when it rounds to the size's shown value
  // (three decimals): half of 0.001 mm.
  const SAME_OD_MM = 0.0005;
  // Input domain. Each field is text (or a number) read by the repository's
  // CalcInputs.check: plain decimal numbers only, so a comma, a thousands
  // separator, NaN, Infinity, hex, dates, times and booleans are refused. Range
  // limits beyond these are the table's, reported by the lookup.
  const SPECS = {
    od: { label: 'Outside diameter', unit: 'mm', minExclusive: 0 },
    pressure: { label: 'Project design pressure', unit: 'MPa', min: 0 },
    density: { label: 'Fluid density', unit: 'kg/m³', min: 0, maxExclusive: 7850 },
    ca: { label: 'Corrosion allowance', unit: 'mm', min: 0 },
    tension: { label: 'Lay tension', unit: 'kN', min: 0 },
    moment: { label: 'Bending moment', unit: 'kN·m', min: 0 },
    weight: { label: 'Submerged mass', unit: 'kg/m', min: 0 },
    rating: { label: 'Pressure rating', unit: 'MPa', minExclusive: 0 },
    depth: { label: 'Water depth', unit: 'm', min: 0 },
  };
  const COMMA = ' Use a point for decimals and no thousands separator, for example 10000 or 30.5.';

  const mm = v => v.toFixed(3);
  const num = v => String(Number(v.toPrecision(6)));
  const nps = v => 'NPS ' + num(v);
  const wallName = w => (w.labels.length ? w.labels.join(' / ') : 'no schedule name');

  // One field through CalcInputs.check. Returns {value} or {error}.
  function parse(raw, field) {
    const out = calcInputs().check(raw, SPECS[field], false);
    if (out.error && /,/.test(String(raw))) out.error += COMMA;
    return out;
  }

  // Read the form. Returns {query} or {problem: [field, sentence]}.
  function readInputs(values, index) {
    const od = parse(values.od, 'od');
    if (od.error) return { problem: ['od', od.error] };
    if (typeof values.grade !== 'string' || !values.grade) return { problem: ['grade', 'Choose a grade.'] };
    const p = parse(values.pressure, 'pressure');
    if (p.error) return { problem: ['pressure', p.error] };
    const d = parse(values.depth, 'depth');
    if (d.error) return { problem: ['depth', d.error] };
    const query = { grade: values.grade, pressure_mpa: p.value, depth_m: d.value };
    const size = index && index.sizes.find(s => String(s.nps) === values.size && Math.abs(s.od_mm - od.value) <= SAME_OD_MM);
    if (size) query.nps = size.nps; else query.od_mm = od.value;
    return { query };
  }

  function outsideSentence(answer, index) {
    const p = index.pressures_mpa;
    const d = index.depths_m;
    const ods = index.sizes.map(s => s.od_mm);
    if (!index.grades[answer.grade]) return 'Grade ' + answer.grade + ' is not in the table.';
    if (answer.pressure_mpa < p[0] || answer.pressure_mpa > p[p.length - 1]) {
      return 'Project design pressure of ' + num(answer.pressure_mpa) + ' MPa is outside the table, which covers ' + num(p[0]) + ' to ' + num(p[p.length - 1]) + ' MPa.';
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
    const read = 'For ' + num(answer.od_mm) + ' mm, ' + answer.grade + ', ' + num(answer.pressure_mpa) + ' MPa and ' + num(answer.depth_m) + ' m: ';
    const between = answer.interpolated.includes('diameter');
    let mark = 'Listed size';
    if (between) mark = 'Interpolated between ' + nps(answer.between[0]) + ' and ' + nps(answer.between[1]);
    else if (answer.interpolated.length) mark = 'Interpolated between grid loads at a listed size';
    const rows = checks.map((check, i) => ({
      code: check.code, state: check.state, proxy: check.api_proxy, required: answer.required_mm[i],
      note: answer.required_mm[i] === null ? nullReason(answer.reasons[i]) : '',
    }));
    const gov = answer.governing || answer.governing_supported;
    let sentence;
    if (!gov) {
      sentence = read + 'No check has a result here, so no wall is given.';
    } else {
      const first = gov[0];
      const codes = gov.map(i => CODE[checks[i].code]).join(' and ');
      const what = STATE[checks[first].state] + ' under ' + codes;
      if (answer.governing) {
        sentence = read + 'Governing check: ' + what + ', ' + mm(answer.required_mm[first]) + ' mm required.';
      } else {
        const open = checks.map((c, i) => (answer.required_mm[i] === null && !c.api_proxy ? CODE[c.code] + ' ' + STATE[c.state] : null)).filter(Boolean);
        sentence = read + 'Governing check not established: ' + open.join(' and ') + ' has no result. Of the others, ' + what +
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
        // At a listed wall each pressure utilisation is linear in design
        // pressure. P/max(u) is the lowest capacity under the four strategies.
        const pressure = answer.utilisation.filter((_, i) => checks[i].state === 'pressure').map(row => row[j]);
        const capacity = pressure.some(u => u === null) ? null : answer.pressure_mpa / Math.max(...pressure);
        return { mm: w.mm, name: wallName(w), byCode, passing: answer.passing[j], capacity };
      });
      if (answer.lightest !== null) {
        const w = answer.walls[answer.lightest];
        lightest = 'Lightest listed wall that passes the pressure, collapse and propagation checks: ' + mm(w.mm) + ' mm (' + wallName(w) + ').';
      } else if (!walls.length) {
        lightest = 'The catalogue lists no walls for ' + nps(answer.nps) + ', so only the required walls are given.';
      } else {
        const open = answer.passing.indexOf(null);
        const firstOpen = open >= 0 && answer.passing.slice(0, open).every(p => p === false);
        lightest = firstOpen
          ? 'No listed wall can be recommended: ' + mm(walls[open].mm) + ' mm passes the pressure, collapse and propagation checks that have a result, but a check there is outside its range.'
          : 'No listed wall passes the pressure, collapse and propagation checks. The thickest is ' + mm(walls[walls.length - 1].mm) + ' mm.';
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

  // Keep the shared, build-time range and its accessible text in sync.
  // Losing any of the four results invalidates the four-code median.
  function updateRange(range, rows) {
    const pressure = rows.filter(r => r.state === 'pressure');
    range.hidden = pressure.length !== 4 || pressure.some(r => !Number.isFinite(r.required));
    if (range.hidden) return;
    const [low, a, b, high] = pressure.map(r => r.required).sort((x, y) => x - y);
    const median = (a + b) / 2;
    const [left, right] = range.querySelectorAll('.ap-axis span');
    left.textContent = mm(low) + ' mm';
    right.textContent = mm(high) + ' mm';
    const row = range.querySelector('[data-ap-tip]');
    row.querySelector('strong').nextSibling.textContent =
      ' · ' + mm(low) + '–' + mm(high) + ' mm · Median ' + mm(median) + ' mm';
    row.querySelector('.ap-source').textContent =
      pressure.map(r => CODE[r.code] + ' ' + mm(r.required)).join(' · ') + ' mm · digitalmodel, 2027';
    row.querySelector('.ap-track b').style.left = (high === low ? 50 : 100 * (median - low) / (high - low)) + '%';
    const bar = row.querySelector('.ap-track i');
    bar.style.left = bar.style.right = high === low ? '50%' : '0%';
  }

  function renderInto(doc, view) {
    const $ = id => doc.getElementById('lp-' + id);
    const mark = $('mark');
    mark.textContent = view.mark;
    mark.className = 'lp-mark lp-' + view.kind.replace(/ .*/, '');
    $('answer').textContent = view.rows ? '' : view.sentence;
    $('catalogue').hidden = !view.rows || !view.sentence;
    $('catalogue').textContent = view.rows ? [view.sentence, view.lightest].filter(Boolean).join(' ') : '';
    const results = $('results');
    results.hidden = $('details').hidden = !view.rows;
    // Static generation renders just the result and the appendix fragments.
    if ($('range')) updateRange($('range'), view.rows || []);
    if (view.rows) {
      if (!view.walls && view.sentence) $('req-notes').after($('catalogue'));
      else $('walls-box').querySelector('summary').after($('catalogue'));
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
          const limit = el(doc, 'td', w.capacity === null ? 'open' : mm(w.capacity));
          limit.setAttribute('data-capacity', '');
          tr.append(th, el(doc, 'td', w.name), limit);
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
    const order = CODES;
    out.results.slice().sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)).forEach(r => {
      const name = CODE[r.code] + ' ' + STATE[r.state];
      const at = r.error ? '' : ', utilisation ' + r.utilisation.toFixed(6) + ' at ' + (r.base_mm ?? r.wall_mm).toFixed(4) + ' mm' + (r.base_mm ? ' before loss reserve' : '');
      let text;
      if (r.error) text = name + ' (' + r.tool + '): no result. ' + r.error;
      else if (r.converged) {
        text = name + ': ' + (Math.ceil(r.wall_mm * 1000 - 1e-6) / 1000).toFixed(3) + ' mm (' + r.tool +
          (r.tool === 'pipe_wall_thickness' && !r.base_mm ? ', wall given directly' : at) + ').';
      } else if (r.utilisation < 1) {
        // Passes at the wall where the search stopped (the tool's smallest wall or
        // the call limit): the required wall is that or less.
        text = name + ': ' + mm(r.wall_mm) + ' mm or less (' + r.tool + at + '; not solved further).';
      } else {
        text = name + ': no wall found within the tool\'s limits (' + r.tool + ', utilisation ' + r.utilisation.toFixed(3) + ' at the largest wall tried).';
      }
      list.append(el(doc, 'li', text));
    });
    return list;
  }

  function renderService(doc, index, grade, query, input, answer, records) {
    const $ = id => doc.getElementById('lp-' + id);
    const view = describe(answer, index);
    if (!view.rows) return renderInto(doc, view);
    const result = service.screen(index, grade, query, input, answer);
    const generic = service.presets.generic;
    const original = !result.noPressure && input.pipe === generic.pipe && !input.rating &&
      ['density', 'ca', 'tension', 'moment', 'weight', 'safety', 'arrestors'].every(k => input[k] === generic[k]);
    if (!original) {
      view.walls = null;
      view.sentence = view.lightest = '';
      view.rows.forEach((r, i) => {
        r.required = result.values[i];
        const reason = result.reasons[i];
        r.note = !reason ? '' : /^(unsupported|failed|crosses|no result at)/.test(reason) ? nullReason(reason) : reason;
      });
    }
    if (input.component === 'inner' && !result.interpolated) {
      view.mark = 'Listed size';
      view.exactOffer = false;
      view.kind = 'listed';
    }
    if (result.interpolated) {
      view.exactOffer = true;
      if (answer.status === 'listed') view.mark = 'Interpolated for safety class';
      view.kind = 'interpolated';
    }
    renderInto(doc, view);
    map.render(doc, index, grade, query, { ...input, od: answer.od_mm }, result, records);
    const limitations = [];
    if (!input.rating) limitations.push('Pressure rating unknown.');
    else if (query.pressure_mpa > input.rating) limitations.push('Project design pressure exceeds the entered rating of ' + input.rating + ' MPa.');
    else limitations.push('Project design pressure is within the entered rating of ' + input.rating + ' MPa for pressure alone.');
    if (input.component) limitations.push('There is no method here for coupled pipe-in-pipe loads, lay stress or assembly weight.');
    else limitations.push('Combined pressure, tension and depth are unverified.');
    if (input.arrestors) limitations.push('Arrestor design remains open.');
    if (result.propagationOutside) limitations.push('DNV propagation is out of range at the largest wall.');
    if (result.open) limitations.push('No final wall can be selected.');
    $('limits').textContent = limitations.join(' ');
    const floor = t => t === null ? 'no solution' : mm(t) + ' mm';
    $('floors').textContent = input.component ? 'The pressure screen covers this component alone. Density does not affect it.' :
      'Installation ' + (input.tension || input.moment ? 'needs ' + floor(result.floors.installation) : 'loads omitted') +
      '. The submerged weight target needs ' + floor(result.floors.weight) + '.';
  }

  function attach(doc, win) {
    const $ = id => doc.getElementById('lp-' + id);
    const form = $('form');
    if (!form || !win.LinePipeTable || !win.CalcInputs || !service || !map) return;
    // A summary is already visible when closed, so native fragment navigation
    // can leave its contents hidden. Keep the browser's scrolling and history.
    const article = form.closest('article');
    function reveal(hash) {
      let target = doc.getElementById(hash.slice(1));
      if (!article.contains(target)) return;
      while (target !== article) {
        if (target.tagName === 'DETAILS') target.open = true;
        target = target.parentElement;
      }
    }
    article.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#"]');
      if (link) reveal(link.hash);
    });
    win.addEventListener('hashchange', () => reveal(win.location.hash));
    reveal(win.location.hash);

    const fields = { size: $('size'), od: $('od'), grade: $('grade'), pressure: $('pressure'), depth: $('depth') };
    const options = ['density', 'ca', 'safety', 'arrestors', 'tension', 'moment', 'weight', 'rating', 'annulus'];
    for (const key of options) fields[key] = $(key);
    const use = $('use');
    let examples;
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

    function loadPreset(key) {
      const preset = service.presets[key];
      use.value = key;
      $('settings').hidden = $('out').hidden = false;
      $('retry').hidden = true;
      $('context').textContent = preset.note;
      for (const k of ['size', 'grade', 'pressure', 'depth', ...options]) fields[k].value = preset[k] ?? '';
      fields.od.value = fields.size.selectedOptions[0].dataset.od;
      fields.arrestors.value = preset.arrestors ? 'separate' : 'wall';
      fields.annulus.value = 'dry';
      fields.annulus.closest('label').hidden = !preset.component;
      fields.arrestors.closest('label').hidden = preset.component === 'inner';
      $('lay').hidden = Boolean(preset.component);
      $('pressure-label').textContent = preset.component === 'carrier' ? 'Project design pressure · annulus (MPa)' :
        preset.component === 'inner' ? 'Project design pressure · bore (MPa)' : 'Project design pressure (MPa)';
    }

    function clear() {
      pending = lastPipe = null;
      $('exact-out').replaceChildren();
      $('prompt').value = $('copied').textContent = status.textContent = '';
      $('range').hidden = $('details').hidden = $('results').hidden = $('exact').hidden = true;
      $('answer').textContent = '';
      mark(null, '');
    }

    use.addEventListener('change', () => {
      if (use.value === 'unknown' && $('retry').hidden) {
        clear();
        $('out').hidden = $('settings').hidden = true;
        $('retry').hidden = false;
        $('context').textContent = '';
        use.value = '';
        return;
      }
      loadPreset(use.value === 'unknown' ? 'generic' : use.value);
      update();
    });

    async function update() {
      clear();
      if (!use.value) return;
      const ticket = (pending = {});
      const input = { ...service.presets[use.value] };
      const fail = (field, sentence) => {
        mark(field, field ? sentence : '');
        renderInto(doc, { kind: 'invalid', mark: 'No answer', sentence });
      };
      if (input.component && fields.annulus.value !== 'dry') {
        return fail(null, 'There is no method for a flooded annulus or coupled pipe-in-pipe response. No wall is given.');
      }
      const raw = values();
      for (const k of options) {
        if (!SPECS[k] || (k === 'rating' && !raw[k].trim())) continue;
        if (input.component && ['tension', 'moment', 'weight'].includes(k)) continue;
        const parsed = parse(raw[k], k);
        if (parsed.error) return fail(k, parsed.error);
        input[k] = parsed.value;
      }
      input.safety = raw.safety;
      input.arrestors = raw.arrestors === 'separate';
      let gradeData;
      let records = [];
      try {
        status.textContent = index ? '' : 'Loading the table…';
        gradeData = await ensure(raw.grade);
      } catch (e) {
        if (ticket !== pending) return;
        status.textContent = 'The table could not be loaded (' + e.message + '), so no answer is shown for these inputs. Reload the page to try again.';
        return fail(null, status.textContent);
      }
      if (ticket !== pending) return;
      status.textContent = '';
      if (use.value !== 'generic') {
        try {
          if (!examples) examples = await get('../assets/data/line-pipe-bsee-v1.json');
          if (!Array.isArray(examples[use.value])) throw new Error('Missing service records');
          records = examples[use.value];
        } catch {
          if (ticket !== pending) return;
          status.textContent = 'BSEE points are unavailable. The wall calculation uses your inputs alone.';
        }
        if (ticket !== pending) return;
      }
      const read = readInputs(raw, index);
      if (read.problem) return fail(...read.problem);
      const answer = win.LinePipeTable.lookup(index, gradeData, read.query);
      if (input.ca >= answer.od_mm / 2) return fail('ca', 'Corrosion allowance leaves no bore. Enter a smaller loss.');
      renderService(doc, index, gradeData, read.query, input, answer, records);
      const g = index.grades[read.query.grade];
      lastPipe = g ? { ...input, od_mm: answer.od_mm, grade: read.query.grade, smys_mpa: g.smys_mpa, smts_mpa: g.smts_mpa,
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
      const v = parse(fields.od.value, 'od').value;
      const opt = [...fields.size.options].find(o => o.dataset.od && Math.abs(Number(o.dataset.od) - v) <= SAME_OD_MM);
      fields.size.value = opt ? opt.value : 'other';
      update();
    });
    for (const k of ['grade', 'pressure', 'depth', ...options]) {
      fields[k].addEventListener(fields[k].tagName === 'SELECT' ? 'change' : 'input', update);
    }
    form.addEventListener('submit', e => { e.preventDefault(); update(); });
    // The FA examples reuse the generic assumptions. No BSEE overlay or
    // inferred service-specific loads belong to these published inputs.
    for (const button of article.querySelectorAll('button[data-fa-size]')) {
      button.hidden = false;
      button.addEventListener('click', () => {
        loadPreset('generic');
        fields.size.value = button.dataset.faSize;
        fields.od.value = fields.size.selectedOptions[0].dataset.od;
        fields.grade.value = button.dataset.grade;
        fields.pressure.value = button.dataset.pressure;
        fields.depth.value = '90';
        $('context').textContent = 'FA starting values with generic assumptions. The map also checks bare steel for flotation. The code comparison excludes flotation.';
        fields.pressure.focus();
        update();
      });
    }
    $('reset').addEventListener('click', () => {
      loadPreset('generic');
      update();
    });
    $('run').addEventListener('click', async () => {
      if (!lastPipe || !win.LinePipeExact) return;
      const pipe = lastPipe;
      const out = $('exact-out');
      const button = $('run');
      button.disabled = true;
      out.replaceChildren(el(doc, 'p', 'Calling the Deckhand tools…'));
      try {
        const result = await win.LinePipeExact.exact(win.LinePipeExact.httpCaller(win.fetch.bind(win)), pipe, pipe.starts);
        if (pipe !== lastPipe) return;
        out.replaceChildren(
          el(doc, 'p', 'Exact pressure checks for the ' + pipe.pipe + ', ' + num(pipe.od_mm) + ' mm, ' + pipe.grade + ', ' +
            num(pipe.pressure_mpa) + ' MPa, ' + num(pipe.depth_m) + ' m (' + result.calls + ' tool calls, rounded up to 0.001 mm).'),
          exactView(doc, result),
          el(doc, 'p', pipe.component === 'inner' || pipe.arrestors ? 'Propagation excluded from this case.' :
            'No live tool covers DNV-ST-F101 propagation. A missing check stays open.', 'note'));
      } catch (e) {
        if (pipe !== lastPipe) return;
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
    loadPreset('generic');
    // Keep the pre-rendered example download-free until interaction.
    const activate = async e => {
      if ($('map').onkeydown || (e.type === 'keydown' && !e.key.startsWith('Arrow'))) return;
      e.preventDefault();
      const task = update();
      const ticket = pending;
      await task;
      if (pending !== ticket || $('results').hidden) return;
      if (e.type === 'keydown') $('map').focus({ preventScroll: true });
      $('map')['on' + e.type]?.(e);
    };
    $('map').addEventListener('click', activate);
    $('map').addEventListener('keydown', activate);
    form.hidden = false;
    const nojs = $('nojs');
    if (nojs) nojs.hidden = true;
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined' && !(typeof module === 'object' && module.exports)) {
    const start = () => attach(document, window);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }

  return { describe, renderInto, renderService, readInputs, exactView, attach, parse, WORKED, DATA, SAME_OD_MM };
}));
