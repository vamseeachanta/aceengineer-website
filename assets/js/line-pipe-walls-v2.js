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

  // Results outside an equation's stated range are null with an unsupported entry.
  const outside = (row, i, wallMm) => row.unsupported.some(u => u.check === i && u.wall_mm === wallMm);
  const stateNames = { pressure: 'Pressure containment', collapse: 'External collapse',
    propagation: 'Buckle propagation' };

  function conclusion(row, checks, walls) {
    if (row.errors.length) {
      return 'Incomplete checks. No wall selected. ' + row.errors.map(error => {
        const check = checks[error.check];
        const where = error.wall_mm == null ? 'sizing' : error.wall_mm + ' mm';
        return [names[check.code], check.state, where, error.error].join(' · ');
      }).join(' | ');
    }
    const governing = row.governing || row.governing_supported;
    const codes = governing.map(i => names[checks[i].code]).join(' and ');
    const first = governing[0];
    const sizing = stateNames[checks[first].state] + ' under ' + codes;
    let text;
    if (row.governing) {
      text = sizing + ' governs at ' + mm(row.required_mm[first]) + ' mm. ';
    } else {
      const open = row.unsupported.filter(u => u.wall_mm === null)
        .map(u => names[checks[u.check].code] + ' ' + checks[u.check].state + ' (' + u.reason + ')');
      text = 'Governing check not established: ' + open.join('; ') + '. Of the other checks, ' +
        sizing + ' requires the most wall, ' + mm(row.required_mm[first]) + ' mm. ';
    }
    if (row.lightest !== null) {
      const wall = walls[row.lightest];
      return text + 'The lightest passing wall is ' + schedule(wall) + ' at ' + mm(wall.mm) + ' mm.';
    }
    const open = row.passing.indexOf(null);
    if (open < 0) {
      return text + 'No listed wall passes. The thickest listed wall is ' + mm(walls.at(-1).mm) + ' mm.';
    }
    const wall = walls[open];
    return text + 'No wall recommended. ' + schedule(wall) + ' at ' + mm(wall.mm) +
      ' mm passes every check with a result, but a check there is outside its range of application.';
  }

  function chart(row, checks, walls) {
    const plot = byId('bars');
    const maximum = Math.ceil(Math.max(walls.at(-1).mm, ...row.required_mm.filter(v => v !== null)) / 5) * 5;
    const percent = value => (100 * value / maximum) + '%';
    const selected = row.errors.length || row.lightest === null ? -1 : row.lightest;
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
        element(governing ? 'strong' : 'span',
          value !== null ? mm(value) : outside(row, i, null) ? 'Out of range' : 'Error'));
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
        const shown = checks.flatMap((c, i) =>
          c.code === code && (!state || state === c.state) ? [i] : []);
        const values = shown.map(i => row.utilisation[i][j]);
        const known = values.filter(v => v !== null);
        const unsupported = shown.some(i => outside(row, i, wall.mm));
        let text = 'Error';
        if (known.length) {
          const peak = Math.max(...known);
          text = Math.abs(peak - 1) < 0.001 ? peak.toFixed(5) : peak.toFixed(3);
        }
        if (unsupported) text = known.length ? text + ' †' : '†';
        else if (known.length < values.length) text = 'Error';
        tr.append(element('td', text));
      }
      const pass = row.passing[j];
      const open = checks.some((c, i) => outside(row, i, wall.mm)) ? 'Open †' : 'Error';
      tr.append(element('td', pass === null ? open : pass ? 'Pass' : 'Fail'));
      if (!row.errors.length && j === row.lightest) tr.className = 'wt-lightest';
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
      byId('answer').classList.toggle('wt-incomplete', Boolean(row.errors.length) || row.lightest === null);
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
      // The earlier article template has numbered captions but no table ids.
      const table = [...document.querySelectorAll('table')].find(t => t.caption?.textContent.startsWith('Table 3.'));
      const link = element('a', 'Table 3');
      if (table) {
        table.id ||= 'table3';
        link.href = '#' + table.id;
      }
      byId('status').replaceChildren('The interactive table could not load. See the worked results in ',
        link, ' or download the JSON.');
    });
})();
