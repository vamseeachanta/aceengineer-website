// The page's JavaScript lookup against digitalmodel's Python lookup
// (pull request #9696). The fixture is written by
// scripts/articles/line_pipe_parity_cases.py from the Python module.
const fs = require('node:fs');
const path = require('node:path');
const { lookup } = require('../../assets/js/line-pipe-table-v1.js');

const root = path.resolve(__dirname, '../..');
const dataDir = path.join(root, 'assets/data/line-pipe-table-v1');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const index = readJson(path.join(dataDir, 'index.json'));
const fixture = readJson(path.join(__dirname, 'fixtures/line-pipe-table-parity.json'));
const gradeFiles = {};
const gradeData = name => {
  const entry = index.grades[name];
  if (!entry) return null;
  gradeFiles[name] ||= readJson(path.join(dataDir, entry.file));
  return gradeFiles[name];
};
const ask = q => lookup(index, gradeData(q.grade), q);

// Floats may differ in the last bits between Python's and V8's log and exp.
function close(actual, expected, where) {
  if (expected === null || typeof expected !== 'number') {
    expect([where, actual]).toEqual([where, expected]);
  } else {
    expect([where, typeof actual]).toEqual([where, 'number']);
    const diff = Math.abs(actual - expected);
    expect([where, diff <= 1e-9 * Math.max(1, Math.abs(expected))]).toEqual([where, true]);
  }
}

test('the parity set has at least 200 points of every kind', () => {
  const kinds = fixture.cases.map(c => c.answer.status);
  expect(fixture.cases.length).toBeGreaterThanOrEqual(200);
  expect(kinds.filter(k => k === 'listed').length).toBeGreaterThanOrEqual(20);
  expect(kinds.filter(k => k === 'interpolated').length).toBeGreaterThanOrEqual(150);
  expect(kinds.filter(k => k === 'outside the table').length).toBeGreaterThanOrEqual(5);
  const between = fixture.cases.filter(c => (c.answer.interpolated || []).includes('diameter'));
  expect(between.length).toBeGreaterThanOrEqual(100);
});

test('every Python answer is reproduced by the JavaScript lookup', () => {
  for (const [n, { query, answer }] of fixture.cases.entries()) {
    const got = ask(query);
    const where = `case ${n} ${JSON.stringify(query)}`;
    expect([where, got.status]).toEqual([where, answer.status]);
    if (answer.status === 'outside the table') {
      expect([where, got.reason]).toEqual([where, answer.reason]);
      expect(got.required_mm).toBeUndefined();
      continue;
    }
    expect([where, got.interpolated]).toEqual([where, answer.interpolated]);
    expect([where, got.reasons]).toEqual([where, answer.reasons]);
    answer.required_mm.forEach((t, i) => close(got.required_mm[i], t, `${where} required ${i}`));
    expect([where, got.governing]).toEqual([where, answer.governing]);
    expect([where, got.governing_supported]).toEqual([where, answer.governing_supported]);
    expect([where, got.governing_by_code]).toEqual([where, answer.governing_by_code]);
    expect([where, got.passing]).toEqual([where, answer.passing]);
    expect([where, got.lightest]).toEqual([where, answer.lightest]);
    if (answer.walls) expect([where, got.walls]).toEqual([where, answer.walls]);
    if (answer.utilisation) {
      answer.utilisation.forEach((row, c) => row.forEach((u, j) => close(got.utilisation[c][j], u, `${where} u ${c} ${j}`)));
    }
  }
});

test('the web files are the PR #9696 table, split by grade without changing a value', () => {
  expect(index.source.pull_request).toBe('https://github.com/vamseeachanta/digitalmodel/pull/9696');
  expect(index.source.commit).toMatch(/^[0-9a-f]{40}$/);
  expect(Object.keys(index.grades)).toHaveLength(10);
  expect(index.sizes).toHaveLength(28);
  expect(index.sizes.reduce((n, s) => n + s.walls.length, 0)).toBe(300);
  expect(index.pressures_mpa).toHaveLength(21);
  expect(index.depths_m).toHaveLength(28);
  for (const [name, entry] of Object.entries(index.grades)) {
    const file = path.join(dataDir, entry.file);
    // One grade per first use: keep each file small.
    expect([name, fs.statSync(file).size < 120000]).toEqual([name, true]);
    expect(readJson(file).grade).toBe(name);
  }
});

test('empty and wrong input give no number', () => {
  const base = { grade: 'X65', pressure_mpa: 15, depth_m: 500 };
  for (const q of [
    { ...base },
    { ...base, nps: 12, od_mm: 323.85 },
    { ...base, od_mm: Number.NaN },
    { ...base, od_mm: -5 },
    { ...base, nps: 12, pressure_mpa: Number.NaN },
    { ...base, nps: 12, depth_m: '500' },
    { ...base, nps: 12, depth_m: Infinity },
  ]) {
    const got = ask(q);
    expect([JSON.stringify(q), got.status]).toEqual([JSON.stringify(q), 'invalid']);
    expect(got.required_mm).toBeUndefined();
  }
  const unknown = lookup(index, null, { ...base, grade: 'X100', nps: 12 });
  expect(unknown.status).toBe('outside the table');
});
