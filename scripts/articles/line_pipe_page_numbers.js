// Every count the line pipe article quotes, computed from the web table
// (assets/data/line-pipe-table-v1, from digitalmodel #9696) with the page's own
// lookup. tests/js/line-pipe-tool.test.js checks the article text against it.
// Usage: node scripts/articles/line_pipe_page_numbers.js  (prints JSON)
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { lookup } = require('../../assets/js/line-pipe-table-v1.js');

const dir = path.resolve(__dirname, '../../assets/data/line-pipe-table-v1');
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

function numbers() {
  const index = read('index.json');
  const gradeNames = Object.keys(index.grades);
  const catalogue = gradeNames.filter(g => !g.includes('worked'));
  const data = Object.fromEntries(gradeNames.map(g => [g, read(index.grades[g].file)]));
  const withWalls = index.sizes.filter(s => s.walls.length);
  const OLD_P = [5, 15, 30];
  const OLD_D = [10, 500, 1500];
  const byDepth = {};
  for (const depth of OLD_D) {
    const row = { cases: 0, pressure: 0, propagation: 0, collapse: 0, open: 0, recommended: 0, none: 0, recommendation_open: 0 };
    for (const grade of catalogue) {
      for (const size of withWalls) {
        for (const pressure of OLD_P) {
          const a = lookup(index, data[grade], { grade, pressure_mpa: pressure, depth_m: depth, nps: size.nps });
          row.cases += 1;
          if (a.governing) row[index.checks[a.governing[0]].state] += 1; else row.open += 1;
          if (a.lightest !== null) row.recommended += 1;
          else if (a.passing.includes(null)) row.recommendation_open += 1;
          else row.none += 1;
        }
      }
    }
    byDepth[depth] = row;
  }
  const total = {};
  for (const row of Object.values(byDepth)) for (const [k, v] of Object.entries(row)) total[k] = (total[k] || 0) + v;
  // The whole grid: every catalogue grade, every size with walls, every grid load.
  let gridCases = 0;
  let gridRecommended = 0;
  for (const grade of catalogue) {
    for (const size of withWalls) {
      for (const pressure of index.pressures_mpa) {
        for (const depth of index.depths_m) {
          const a = lookup(index, data[grade], { grade, pressure_mpa: pressure, depth_m: depth, nps: size.nps });
          gridCases += 1;
          if (a.lightest !== null) gridRecommended += 1;
        }
      }
    }
  }
  // Where the governing check is open, which check needs the most wall (Table 2 grid).
  const supported = {};
  let collapseLargest = 0;
  for (const depth of OLD_D) {
    const tally = {};
    for (const grade of catalogue) {
      for (const size of withWalls) {
        for (const pressure of OLD_P) {
          const a = lookup(index, data[grade], { grade, pressure_mpa: pressure, depth_m: depth, nps: size.nps });
          const top = a.governing_supported || [];
          if (top.some(i => index.checks[i].state === 'collapse')) collapseLargest += 1;
          const key = top.length ? index.checks[top[0]].code + ' ' + index.checks[top[0]].state : 'none';
          tally[key] = (tally[key] || 0) + 1;
        }
      }
    }
    supported[depth] = tally;
  }
  const pick = (grade, pressure, depth, n) => {
    const a = lookup(index, data[grade], { grade, pressure_mpa: pressure, depth_m: depth, nps: n });
    const gov = a.governing || a.governing_supported;
    return {
      governing: gov.map(i => index.checks[i].code + ' ' + index.checks[i].state),
      wall: Math.round(a.required_mm[gov[0]] * 1000) / 1000,
      lightest: a.lightest === null ? null : [a.walls[a.lightest].mm, a.walls[a.lightest].labels.join(' / ')],
    };
  };
  const examples = {
    nps12_b_30_10: pick('B', 30, 10, 12),
    nps12_x80_30_10: pick('X80', 30, 10, 12),
    nps12_x42_5_500: pick('X42', 5, 500, 12),
    nps12_x42_15_500: pick('X42', 15, 500, 12),
    nps10_x60_30_500: pick('X60', 30, 500, 10),
    nps12_x65_30_1500: pick('X65', 30, 1500, 12),
    nps12_x65_15_500: pick('X65', 15, 500, 12),
  };
  const worked = lookup(index, data['X65 (worked)'], { grade: 'X65 (worked)', pressure_mpa: 30, depth_m: 1500, nps: 12 });
  const named = index.sizes.reduce((n, s) => n + s.walls.filter(w => w.labels.length).length, 0);
  const bytes = f => fs.statSync(path.join(dir, f)).size;
  return {
    sizes: index.sizes.length,
    sizes_with_walls: withWalls.length,
    sizes_without_walls: index.sizes.filter(s => !s.walls.length).map(s => s.nps),
    nps_min: index.sizes[0].nps,
    nps_max: index.sizes[index.sizes.length - 1].nps,
    walls: index.sizes.reduce((n, s) => n + s.walls.length, 0),
    walls_named: named,
    grades: gradeNames.length,
    catalogue_grades: catalogue.length,
    pressures: index.pressures_mpa.length,
    depths: index.depths_m.length,
    pressure_range: [index.pressures_mpa[0], index.pressures_mpa[index.pressures_mpa.length - 1]],
    depth_range: [index.depths_m[0], index.depths_m[index.depths_m.length - 1]],
    table_cases: index.sizes.length * gradeNames.length * index.pressures_mpa.length * index.depths_m.length,
    grid_test: { points: index.grid_test.points, largest_pct: Math.round(index.grid_test.largest.error * 1e4) / 100,
      refused_where_direct_answers: index.grid_test.refused_where_direct_answers },
    table2: { by_depth: byDepth, total },
    grid: { cases: gridCases, recommended: gridRecommended },
    largest_where_open: supported,
    collapse_largest_cases: collapseLargest,
    examples,
    worked: {
      required_mm: worked.required_mm.map(t => (t === null ? null : Math.round(t * 1000) / 1000)),
      governing: worked.governing,
      lightest: worked.lightest,
      walls: worked.walls.map(w => [w.mm, w.labels.join(' / ')]),
      passing: worked.passing,
    },
    largest_grade_file_bytes: Math.max(...gradeNames.map(g => bytes(index.grades[g].file))),
    index_bytes: bytes('index.json'),
  };
}

module.exports = { numbers };
if (require.main === module) console.log(JSON.stringify(numbers(), null, 1));
