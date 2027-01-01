// One logarithmic grid for every service. BSEE MAOP points are observations
// only. They never enter the design-pressure lookup.
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./line-pipe-service-v1.js'));
  else root.LinePipeMap = factory(root.LinePipeService);
}(typeof self !== 'undefined' ? self : this, function (service) {
  'use strict';

  const names = {
    pressure: 'pressure containment', collapse: 'collapse', propagation: 'buckle propagation',
    installation: 'installation bending and tension', weight: 'on-bottom weight', unresolved: 'no solution',
  };
  const color = { pressure: '#356498', collapse: '#bb5420', propagation: '#127269',
    installation: '#795598', weight: '#c99725', unresolved: '#667582' };
  const left = 48, top = 12, right = 526, bottom = 249;
  const x = d => left + (right - left) * Math.log(d / 10) / Math.log(300);
  const y = p => bottom - (bottom - top) * Math.log(p) / Math.log(100);
  const round = n => Number(n.toFixed(2));
  const edges = a => [a[0], ...a.slice(1).map((v, i) => (v + a[i]) / 2), a[a.length - 1]].map(round);

  function svg(doc, tag, attrs, text) {
    const element = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    if (text) element.textContent = text;
    return element;
  }

  function chart(doc, index, grid, query, records, input) {
    const node = (tag, attrs, text) => svg(doc, tag, attrs, text);
    const map = node('svg', { viewBox: '0 0 554 306', role: 'img',
      'aria-label': input.pipe + '. Largest available wall requirement by depth and project design pressure. Stripes indicate incomplete checks.' });
    const defs = node('defs', {});
    const pattern = node('pattern', { id: 'lp-stripe', width: 7, height: 7, patternUnits: 'userSpaceOnUse' });
    pattern.append(node('path', { d: 'M0 7L7 0', stroke: 'white', 'stroke-opacity': 0.65, 'stroke-width': 1.5 }));
    defs.append(pattern);
    map.append(defs);
    const dx = edges(index.depths_m.map(x));
    const py = edges(index.pressures_mpa.map(y));
    const paths = { open: '' };
    grid.forEach((column, i) => column.forEach(({ driver, open }, j) => {
      const rect = 'M' + dx[i] + ' ' + py[j] + 'H' + dx[i + 1] + 'V' + py[j + 1] + 'H' + dx[i] + 'Z';
      paths[driver] = (paths[driver] || '') + rect;
      if (open) paths.open += rect;
    }));
    map.append(node('rect', { x: left, y: top, width: right - left, height: bottom - top, fill: '#e3e9ef' }));
    for (const driver of Object.keys(color)) {
      if (paths[driver]) map.append(node('path', { d: paths[driver], fill: color[driver], 'data-driver': driver }));
    }
    if (paths.open) map.append(node('path', { d: paths.open, fill: 'url(#lp-stripe)' }));
    const axes = node('g', { 'data-axes': '', 'font-size': 16, fill: '#173454', 'text-anchor': 'middle' });
    axes.append(node('text', { x: 287, y: 298 }, 'Water depth (m)'),
      node('text', { x: 14, y: 135, transform: 'rotate(-90 14 135)', 'font-size': 14 }, 'Project design pressure (MPa)'),
      node('text', { x: 268, y: 35, 'font-size': 14 }, 'Above 50 MPa · records only'));
    for (const d of [10, 30, 100, 300, 1000, 3000]) {
      axes.append(node('text', { x: x(d), y: 269 }, String(d)),
        node('path', { d: 'M' + x(d) + ' ' + top + 'V' + bottom, stroke: '#fff', opacity: 0.34 }));
    }
    for (const p of [1, 2, 5, 10, 20, 50, 100]) {
      axes.append(node('text', { x: 44, y: y(p) + 5, 'text-anchor': 'end', 'font-size': 15 }, String(p)),
        node('path', { d: 'M' + left + ' ' + y(p) + 'H' + right, stroke: '#fff', opacity: 0.34 }));
    }
    map.append(axes);
    if (input.rating >= 1 && input.rating <= 100) {
      const line = 'M' + left + ' ' + y(input.rating) + 'H' + right;
      map.append(node('path', { d: line, stroke: 'white', 'stroke-width': 4 }),
        node('path', { d: line, stroke: '#162b41', 'stroke-dasharray': '7 4', 'stroke-width': 2,
          'data-rating': input.rating }));
    }
    for (const r of records) {
      const depth = r.depth_ft * 0.3048;
      const pressure = r.maop_psi * 0.006894757293;
      const point = node('circle', { cx: x(depth), cy: y(pressure), r: 5, fill: '#132638', stroke: 'white',
        'stroke-width': 1.8, 'data-segment': r.segment });
      point.append(node('title', {}, 'BSEE ' + r.segment + ' · ' + r.product + ' · ' + depth.toFixed(1) +
        ' m · MAOP ' + pressure.toFixed(2) + ' MPa'));
      map.append(point);
    }
    map.append(node('path', { transform: 'translate(' + x(query.depth_m) + ' ' + y(query.pressure_mpa) + ')',
      d: 'M0 -9L9 0L0 9L-9 0Z', fill: '#fff', stroke: '#11263e', 'stroke-width': 2.5 }));
    return map;
  }

  function describe(result) {
    if (result.noPressure) return 'no pressure wall is available for these inputs';
    if (result.wall === null) return 'there is no solution for the specified installation load or weight target';
    const code = result.code && result.code.replace('API-RP-', 'API RP ').replace('ASME-', 'ASME ');
    const driver = names[result.driver] + (code ? ' (' + code + ')' : '');
    const verb = result.driver === 'installation' ? ' require ' : ' requires ';
    return driver + verb + result.wall.toFixed(3) + ' mm' + (result.open ? ', the largest available result' : '');
  }

  function render(doc, index, grade, query, input, result, records) {
    const $ = id => doc.getElementById('lp-' + id);
    const grid = service.grid(index, grade, query, input, result.floors);
    // A bare-pipe section check can exceed every code wall. Keep both
    // results visible so the project rows can be read against this map.
    let comparison = '';
    if (result.driver === 'weight' || result.driver === 'installation') {
      const largest = Math.max(...result.values.filter(Number.isFinite));
      const check = index.checks[result.values.indexOf(largest)];
      comparison = ', while ' + names[check.state] + ' leads the available code checks at ' + largest.toFixed(3) + ' mm';
    }
    $('decision').textContent = 'For the ' + input.pipe + ' at ' + query.pressure_mpa + ' MPa and ' + query.depth_m +
      ' m, ' + describe(result) + comparison + (result.open ? ' (open).' : '.');
    $('map-title').textContent = input.pipe + ' · ' + input.od + ' mm · ' + query.grade;
    $('map').replaceChildren(chart(doc, index, grid, query, records, input));
    $('legend').replaceChildren();
    for (const [key, label] of Object.entries(names)) {
      if (!$('map').querySelector('[data-driver="' + key + '"]')) continue;
      const entry = doc.createElement('span');
      entry.style.borderLeft = '13px solid ' + color[key];
      entry.textContent = label;
      $('legend').append(entry);
    }
    if ($('map').querySelector('[data-rating]')) {
      const rating = doc.createElement('span');
      rating.textContent = '– – rating ' + input.rating + ' MPa';
      $('legend').append(rating);
    }
    $('sample').hidden = !records.length;
    $('count').textContent = records.length + ' installed BSEE segments';
    $('observations').replaceChildren();
    for (const r of records) {
      const row = $('observations').insertRow();
      for (const v of [r.segment, r.product, r.size, r.wall, r.grade, r.depth_ft, r.maop_psi, r.submittal]) {
        row.insertCell().textContent = v ?? '—';
      }
    }
    // Keyboard equivalent to reading a coloured cell. Use the actual grid
    // coordinates, including its irregular spacing near the worked examples.
    const nearest = (axis, v) => axis.reduce((a, b, j) =>
      Math.abs(Math.log(b / v)) < Math.abs(Math.log(axis[a] / v)) ? j : a, 0);
    let i = nearest(index.depths_m, query.depth_m);
    let j = nearest(index.pressures_mpa, query.pressure_mpa);
    function inspect() {
      const cell = grid[i][j];
      $('probe').textContent = index.depths_m[i] + ' m, ' + index.pressures_mpa[j] + ' MPa · ' +
        (cell.wall === null ? describe(cell) : names[cell.driver] + ' sets a wall of ' + cell.wall.toFixed(3) + ' mm') +
        (cell.open ? ' (open).' : '.');
      const map = $('map').firstChild;
      map.querySelector('[data-cursor]')?.remove();
      map.append(svg(doc, 'circle', { 'data-cursor': '', cx: x(index.depths_m[i]), cy: y(index.pressures_mpa[j]),
        fill: 'none', stroke: '#fff', r: 10, 'stroke-width': 2, 'stroke-dasharray': '3 2' }));
    }
    $('probe').textContent = '';
    $('map').onkeydown = e => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!step) return;
      e.preventDefault();
      i = Math.max(0, Math.min(i + step[0], grid.length - 1));
      j = Math.max(0, Math.min(j + step[1], grid[i].length - 1));
      inspect();
    };
    $('map').onclick = e => {
      const map = $('map').firstChild;
      const point = records.find(r => r.segment === Number(e.target.closest('[data-segment]')?.dataset.segment));
      if (point) {
        // Identical source coordinates must stay together. A reference point
        // never selects a design load, even in the calculated part of the map.
        const matches = records.filter(r => r.depth_ft === point.depth_ft && r.maop_psi === point.maop_psi);
        map.querySelector('[data-cursor]')?.remove();
        $('probe').textContent = 'BSEE ' + matches.map(r => r.segment + ' (' + r.product + ')').join(', ') +
          ' · max depth ' + point.depth_ft + ' ft · MAOP ' + point.maop_psi + ' psi.';
        return;
      }
      const p = new doc.defaultView.DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
      if (p.x < left || p.x > right || p.y < y(50) || p.y > bottom) return;
      i = nearest(index.depths_m, 10 * 300 ** ((p.x - left) / (right - left)));
      j = nearest(index.pressures_mpa, 100 ** ((bottom - p.y) / (bottom - top)));
      inspect();
    };
  }

  return { render, names };
}));
