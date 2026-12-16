// Display the exported checks. All sizing and pass decisions come from digitalmodel.
(() => {
  'use strict';

  const byId = id => document.getElementById('wt-' + id);
  const names = {
    'API-RP-1111': 'API RP 1111',
    'DNV-ST-F101': 'DNV-ST-F101',
    'ASME-B31.4': 'ASME B31.4',
    'ASME-B31.8': 'ASME B31.8',
  };
  const states = { pressure: 'Pressure', collapse: 'Collapse', propagation: 'Propagation' };
  const mm = value => value.toFixed(3);
  const schedule = wall => wall.labels.join(' / ');
  const inputs = ['nps', 'grade', 'pressure', 'depth'].map(byId);

  function element(tag, text, style) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (style) node.className = style;
    return node;
  }

  function conclusion(row, checks, walls) {
    if (row.errors.length) {
      return 'Incomplete checks. No wall selected. ' + row.errors.map(error => {
        const check = checks[error.check];
        const where = error.wall_mm == null ? 'sizing' : error.wall_mm + ' mm';
        return [names[check.code], check.state, where, error.error].join(' · ');
      }).join(' | ');
    }
    const codes = row.governing.map(i => names[checks[i].code]).join(' and ');
    const first = row.governing[0];
    const state = { pressure: 'Pressure containment', collapse: 'External collapse',
      propagation: 'Buckle propagation' }[checks[first].state];
    const wall = walls[row.passing.indexOf(true)];
    const result = wall
      ? 'The lightest passing wall is ' + schedule(wall) + ' at ' + mm(wall.mm) + ' mm.'
      : 'No listed wall passes. The thickest listed wall is ' + mm(walls.at(-1).mm) + ' mm.';
    return state + ' under ' + codes + ' governs at ' + mm(row.required_mm[first]) + ' mm. ' + result;
  }

  function chart(row, checks, walls) {
    const plot = byId('bars');
    const maximum = Math.ceil(Math.max(walls.at(-1).mm, ...row.required_mm) / 5) * 5;
    const percent = value => (100 * value / maximum) + '%';
    const selected = row.errors.length ? -1 : row.passing.indexOf(true);
    const axis = element('div', null, 'wt-axis');
    for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
      const tick = element('span', fraction * maximum);
      tick.style.left = percent(fraction * maximum);
      axis.append(tick);
    }
    plot.replaceChildren(axis);
    checks.forEach((check, i) => {
      const value = row.required_mm[i];
      const label = states[check.state] + (check.api_proxy ? '*' : '');
      const bar = element('div', null, 'wt-row');
      const track = element('div', null, 'wt-track');
      track.setAttribute('aria-hidden', 'true');
      if (value !== null) {
        const fill = element('span', null, 'wt-fill wt-' + check.state);
        fill.style.width = percent(value);
        track.append(fill);
      }
      walls.forEach((wall, j) => {
        const tick = element('span', null, j === selected ? 'wt-tick wt-first' : 'wt-tick');
        tick.style.left = percent(wall.mm);
        tick.title = schedule(wall) + ' · ' + mm(wall.mm) + ' mm';
        track.append(tick);
      });
      const governing = row.governing_by_code[check.code]?.includes(i);
      bar.append(element('span', names[check.code], 'wt-code'), element('span', label), track,
        element(governing ? 'strong' : 'span', value === null ? 'Error' : mm(value)));
      plot.append(bar);
    });
  }

  function wallTable(row, checks, walls) {
    const body = byId('walls');
    const state = byId('state').value;
    body.replaceChildren();
    walls.forEach((wall, j) => {
      const tr = element('tr');
      const label = element('th', schedule(wall));
      label.scope = 'row';
      tr.append(label, element('td', mm(wall.mm)));
      for (const code of Object.keys(names)) {
        const values = checks.flatMap((c, i) =>
          c.code === code && (!state || state === c.state) ? [row.utilisation[i][j]] : []);
        const peak = Math.max(...values);
        const value = Math.abs(peak - 1) < 0.001 ? peak.toFixed(5) : peak.toFixed(3);
        tr.append(element('td', values.includes(null) ? 'Error' : value));
      }
      const pass = row.passing[j];
      tr.append(element('td', pass === null ? 'Error' : pass ? 'Pass' : 'Fail'));
      if (!row.errors.length && j === row.passing.indexOf(true)) tr.className = 'wt-lightest';
      body.append(tr);
    });
  }

  function start(data) {
    const options = [Object.keys(data.pipes), Object.keys(data.grades), data.pressures_mpa, data.depths_m];
    inputs.forEach((input, i) => {
      for (const value of options[i]) input.add(new Option(value, value));
    });

    function render() {
      const [size, grade, pressure, depth] = inputs.map(input => input.value);
      const row = data.rows.find(r => r.nps === Number(size) && r.grade === grade &&
        r.pressure_mpa === Number(pressure) && r.depth_m === Number(depth));
      const pipe = data.pipes[size];
      const steel = data.grades[grade];
      byId('basis').textContent = 'OD ' + pipe.od_mm + ' mm · SMYS ' + steel.smys_mpa +
        ' MPa · SMTS ' + steel.smts_mpa + ' MPa';
      byId('answer').textContent = conclusion(row, data.checks, pipe.walls);
      byId('answer').classList.toggle('wt-incomplete', Boolean(row.errors.length) || !row.passing.includes(true));
      chart(row, data.checks, pipe.walls);
      wallTable(row, data.checks, pipe.walls);
    }

    function example() {
      const defaults = [12, 'X65 (worked)', 30, 1500];
      inputs.forEach((input, i) => { input.value = defaults[i]; });
      byId('state').value = '';
      render();
    }

    byId('example').addEventListener('click', example);
    byId('interactive').addEventListener('change', render);
    example();
    byId('interactive').hidden = false;
    byId('status').hidden = true;
  }

  fetch(byId('data').href)
    .then(response => {
      if (!response.ok) throw new Error('Table unavailable');
      return response.json();
    })
    .then(start)
    .catch(() => {
      byId('status').textContent = 'The interactive table could not load. See the worked results in Table 3 or download the JSON.';
    });
})();
