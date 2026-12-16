const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const dist = path.resolve(__dirname, '../../dist');
const slug = 'blog/pipeline-burst-pressure-api-rp-1111.html';
const read = file => fs.readFileSync(path.join(dist, file), 'utf8');
const table = JSON.parse(read('assets/data/line-pipe-walls.json'));

async function article(data = table) {
  const dom = new JSDOM(read(slug), {
    url: 'https://www.aceengineer.com/' + slug,
    runScripts: 'outside-only',
  });
  const { window } = dom;
  const get = id => window.document.getElementById('wt-' + id);
  const choose = (id, value) => {
    get(id).value = value;
    get(id).dispatchEvent(new window.Event('change', { bubbles: true }));
  };
  window.fetch = jest.fn(async () => ({ ok: Boolean(data), json: async () => data }));
  const script = window.document.querySelector('script[src$="line-pipe-walls.js"]');
  window.eval(read(new URL(script.src).pathname));
  await new Promise(resolve => setImmediate(resolve));
  expect(window.fetch).toHaveBeenCalledWith('https://www.aceengineer.com/assets/data/line-pipe-walls.json');
  return { get, choose, window };
}

test('the built article exposes the worked example and the entire grid', async () => {
  const { get, window } = await article();
  expect(get('interactive').hidden).toBe(false);
  expect(['nps', 'grade', 'pressure', 'depth'].map(id => get(id).options.length)).toEqual([18, 10, 3, 3]);
  expect(get('answer').textContent).toMatch(/propagation under API RP 1111.*23.009 mm.*SCH 120 \/ XXS.*25.400 mm/);
  expect(get('bars').querySelectorAll('.wt-fill')).toHaveLength(12);
  expect(get('bars').querySelectorAll('.wt-first')).toHaveLength(12);
  expect(get('walls').rows).toHaveLength(11);
  expect(get('walls').querySelector('.wt-lightest th').textContent).toBe('SCH 120 / XXS');
  expect(window.document.querySelector('#appendix').textContent).toMatch(/Reproduce the numbers/);
  window.close();
});

test('controls switch grade basis, governing state, ties and schedule availability', async () => {
  const { get, choose, window } = await article();
  choose('state', 'collapse');
  expect(get('walls').rows[4].cells[2].textContent).toBe('0.872');
  expect(get('walls').rows[4].cells[6].textContent).toBe('Fail');
  choose('grade', 'X65');
  expect(get('answer').textContent).toContain('22.970 mm');
  choose('depth', 500);
  expect(get('answer').textContent).toMatch(/Pressure containment under DNV-ST-F101.*15.357 mm.*SCH 80/);
  choose('grade', 'B');
  choose('nps', 36);
  expect(get('answer').textContent).toMatch(/ASME B31.4 and ASME B31.8.*No listed wall passes/);
  expect(get('bars').querySelector('.wt-first')).toBeNull();
  choose('depth', 10);
  choose('pressure', 5);
  expect(get('answer').textContent).toMatch(/lightest passing wall/);
  get('example').click();
  expect(get('answer').textContent).toContain('23.009 mm');
  expect(get('state').value).toBe('');
  window.close();
});

test('failed checks and a failed download cannot produce a schedule recommendation', async () => {
  const example = table.rows.find(row => row.nps === 12 && row.grade === 'X65 (worked)' &&
    row.pressure_mpa === 30 && row.depth_m === 1500);
  const row = { ...example, governing: null, errors: [{ check: 1, wall_mm: 12.7, error: 'Failed check' }] };
  const failed = await article({ ...table, rows: [row] });
  expect(failed.get('answer').textContent).toMatch(/No wall selected.*API RP 1111.*Failed check/);
  expect(failed.get('walls').querySelector('.wt-lightest')).toBeNull();
  failed.window.close();
  const offline = await article(null);
  expect(offline.get('interactive').hidden).toBe(true);
  expect(offline.get('status').textContent).toContain('could not load');
  offline.window.close();
});

test('published case counts match the shipped grid', () => {
  expect(table.rows).toHaveLength(1620);
  expect(table.rows.filter(row => row.errors.length)).toEqual([]);
  const standard = table.rows.filter(row => row.grade !== 'X65 (worked)');
  expect(standard).toHaveLength(1458);
  const counts = table.depths_m.map(depth => {
    const rows = standard.filter(row => row.depth_m === depth);
    const states = rows.map(row => table.checks[row.governing[0]].state);
    return ['pressure', 'collapse', 'propagation'].map(state => states.filter(s => s === state).length)
      .concat(rows.filter(row => row.passing.includes(true)).length);
  });
  expect(counts).toEqual([[396, 0, 90, 383], [144, 0, 342, 324], [0, 0, 486, 324]]);
});
