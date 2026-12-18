const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const riser = require('../../assets/js/drilling-riser-operations');

const root = path.resolve(__dirname, '../..');
const slug = 'drilling-riser-analysis-operations-and-limits';
const html = fs.readFileSync(path.join(root, 'dist/blog', `${slug}.html`), 'utf8');
const dataDir = path.join(root, 'assets/articles/drilling-riser-analysis/data');
const model = JSON.parse(fs.readFileSync(path.join(dataDir, 'generic-gulf-of-mexico.json'), 'utf8'));
const page = new JSDOM(html).window.document;
const article = page.querySelector('article');
const embedded = JSON.parse(page.getElementById('riser-data').textContent);
const text = article.textContent.replace(/\s+/g, ' ');
const OPERATIONS = ['transit', 'position', 'run', 'drill', 'connected', 'disconnect', 'hang', 'return', 'loop'];

// The page with the script started, as a reader sees it.
function live(hash = '') {
  const dom = new JSDOM(html, { url: `https://example.test/blog/${slug}.html${hash}` });
  Object.defineProperty(dom.window.document, 'readyState', { value: 'complete' });
  riser.start(dom.window.document);
  return dom.window;
}
const shown = doc => Array.from(doc.querySelectorAll('.op-panel')).filter(p => !p.hidden).map(p => p.id);

test('generated figures and tables match the data files', () => {
  const result = spawnSync(process.env.UV_BIN || 'uv', ['run', '--no-project', 'python', 'scripts/drilling_riser_series.py', '--check'],
    { cwd: root, encoding: 'utf8' });
  expect({ status: result.status, stderr: result.status ? result.stderr : '' }).toEqual({ status: 0, stderr: '' });
});

test('every operation has its four parts and a cited public example without the script', () => {
  expect(Array.from(article.querySelectorAll('.op-panel'), p => p.id)).toEqual(OPERATIONS.map(o => `op-${o}`));
  for (const panel of article.querySelectorAll('.op-panel')) {
    expect(panel.hidden).toBe(false);
    expect(Array.from(panel.querySelectorAll('h4'), h => h.textContent))
      .toEqual(['What governs', 'What to watch', 'If position cannot be held', 'On the public record']);
    expect(panel.querySelector('.op-case a[href^="#ref-"]')).not.toBeNull();
  }
});

test('the selector shows one panel and follows clicks, arrow keys and the address', () => {
  const window = live();
  const doc = window.document;
  expect(shown(doc)).toEqual(['op-transit']);
  const tab = doc.querySelector('a[href="#op-hang"]');
  tab.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  expect(shown(doc)).toEqual(['op-hang']);
  expect(tab.getAttribute('aria-selected')).toBe('true');
  tab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  expect(shown(doc)).toEqual(['op-return']);
  expect(shown(live('#op-loop').document)).toEqual(['op-loop']);
});

// The scoped style reset cancels the browser rule for [hidden], so the page needs its own.
test('hidden panels are hidden by the page style', () => {
  expect(html).toMatch(/#ae-riser-series \[hidden\]\{display:none !important\}/);
});

test('interpolation returns the stored results and agrees with the envelope edges', () => {
  const depth = '1500';
  const state = riser.response(embedded, depth, 'loop_current', 1.0, 2);
  const column = model.grid_offsets_pct.indexOf(2);
  const row = model.grid_currents_m_s.indexOf(1);
  expect(state.lower).toBeCloseTo(model.depths[depth].envelopes.loop_current.grid.lower_angle_deg[row][column], 9);
  for (const d of ['1500', '3000']) for (const profile of ['background', 'loop_current']) for (const mode of ['drilling', 'connected']) {
    model.currents_m_s.forEach((speed, i) => {
      const edge = model.depths[d].envelopes[profile].windows[mode][i];
      if (speed > 2 || edge.high_pct === null) return;
      const use = riser.utilisation(embedded, riser.response(embedded, d, profile, speed, edge.high_pct), mode);
      expect(Math.abs(use[riser.governing(use)] - 1)).toBeLessThan(0.03);
    });
  }
  expect(riser.interpolate([[1, 2], [3, 4]], [0, 1], [0, 1], 2, 0)).toBeNull();
});

test('watch circles repeat the stored values and react to the sequence time', () => {
  for (const d of ['1500', '3000']) for (const [name, row] of Object.entries(model.depths[d].station_loss)) {
    const now = riser.circles(embedded.depths[d].station_loss[name], 60, 60);
    expect(Math.abs(now.redOffset - row.red_offset_m)).toBeLessThan(0.3);
    expect(Math.abs(now.yellowOffset - row.yellow_offset_m)).toBeLessThan(0.3);
    expect(riser.circles(embedded.depths[d].station_loss[name], 90, 60).redOffset || 0).toBeLessThan(now.redOffset);
  }
  expect(riser.circles(embedded.depths[1500].station_loss.drive_off, 120, 0).status).toBe('not_enough_time');
});

test('numbers in the text come from the results', () => {
  const at = (d, p, m, u) => model.depths[d].envelopes[p].windows[m][model.currents_m_s.indexOf(u)];
  const closes = (d, p) => model.currents_m_s.find((u, i) => model.depths[d].envelopes[p].windows.drilling[i].low_pct === null);
  expect(at(1500, 'background', 'drilling', 0).high_pct.toFixed(1)).toBe('2.4');
  expect(at(3000, 'background', 'drilling', 0).high_pct.toFixed(1)).toBe('2.3');
  expect(at(1500, 'background', 'survival', 0).high_pct.toFixed(1)).toBe('9.4');
  expect(Math.round(at(1500, 'background', 'connected', 0).high_pct)).toBe(7);
  expect(Math.round(at(3000, 'background', 'connected', 0).high_pct)).toBe(5);
  expect([closes(1500, 'loop_current'), closes(3000, 'loop_current')]).toEqual([1.125, 1.5]);
  const [a, b] = [1500, 3000].map(d => model.depths[d].station_loss);
  expect(text).toContain(`reaches its limit ${Math.round(a.winter_storm.disconnect_time_s)} s after thrust is lost in 1,500 m and ${Math.round(b.winter_storm.disconnect_time_s)} s in 3,000 m`);
  expect(text).toContain(`red circle sits at ${Math.round(a.winter_storm.red_offset_m)} m and ${Math.round(b.winter_storm.red_offset_m)} m`);
  expect(text).toContain(`must start ${Math.round(a.drive_off.red_time_s)} s after the fault`);
  const heave = d => { const h = model.depths[d].hang_off; return h.heave_limit_m[h.periods_s.indexOf(8)].toFixed(1); };
  expect([heave(1500), heave(3000)]).toEqual(['2.4', '1.2']);
  const check = model.public_event_check;
  expect(text).toContain(`takes ${check.beam_on.to_136_ft_s} s to reach 136 ft with the weather on the beam and ${check.bow_on.to_136_ft_s} s on the bow`);
  // the checks the text calls non-governing
  const limits = new Set();
  for (const d of Object.values(model.depths)) for (const p of Object.values(d.envelopes)) for (const m of Object.values(p.windows)) for (const w of m) {
    for (const key of ['low_limit', 'high_limit', 'limit']) if (w[key]) limits.add(w[key]);
  }
  expect([...limits].sort()).toEqual(['lower_flex_joint', 'stroke', 'upper_flex_joint']);
});

test('figures have titles, captions and the illustrative label; citations resolve', () => {
  const figures = article.querySelectorAll('figure');
  expect(figures).toHaveLength(3);
  figures.forEach((figure, i) => {
    expect(figure.querySelector(`svg > title#f${i + 1}-t`).textContent).toBe(figure.querySelector('.fig-title').textContent);
    expect(figure.querySelector('figcaption').textContent).toContain('Illustrative; not for use on a rig.');
  });
  for (const link of article.querySelectorAll('a[href^="#"]')) expect(page.getElementById(link.getAttribute('href').slice(1))).not.toBeNull();
});

test('the text names no company, vessel or person, and no unfinished marks', () => {
  const copy = article.cloneNode(true);
  copy.querySelectorAll('[aria-labelledby="references"]').forEach(node => node.remove());
  expect(copy.textContent).not.toMatch(/Shell|\bBP\b|Anadarko|Transocean|Noble|Murphy|Beacon|Ensco|Asgard|Globetrotter|Pontus|Spirit|2H|Chevron/);
  expect(article.innerHTML).not.toMatch(/@@|FIG\d|\[[a-z]{2,}\d*\]/);
  expect(copy.textContent).not.toMatch(/\?/);
});
