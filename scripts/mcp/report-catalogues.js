'use strict';

// Where an input lies in a catalogue that the repositories already hold.
//
// - Pipe size: named schedules and walls listed by both distributors in
//   digitalmodel src/digitalmodel/materials/line_pipe.py,
//   copied into catalogues/line-pipe-sizes.json.
// - Steel grade: API 5L (46th edition) SI minima held in digitalmodel
//   src/digitalmodel/materials/grades.py, copied into catalogues/api-5l-grades.json.
// - Weld detail class: the DNV-RP-C203 (October 2011) curve parameters that the
//   S-N tool itself holds (mcp-server/tools/sn-fatigue-life.js, ported from
//   digitalmodel.fatigue.c203_sn_tables).
//
// No chain or sling catalogue that cites a public standard was found, and no tool
// takes a chain or sling size, so those tools get no catalogue plot.
//
// Matching tolerances are choices of this report, stated in the text it prints:
// a pipe dimension matches when it agrees within 0.051 mm (a value given to the
// nearest 0.1 mm), and a strength matches when it agrees within 0.5 MPa.
const pipeSizes = require('./catalogues/line-pipe-sizes.json');
const apiGrades = require('./catalogues/api-5l-grades.json');
const { number } = require('./report-answer');

const MM_PER_IN = 25.4;
const SIZE_TOLERANCE_MM = 0.051;
const STRENGTH_TOLERANCE_MPA = 0.5;

// Which inputs hold the pipe size and strength, by tool. A pile is not line pipe and is left out.
const PIPE_FIELDS = {
  pipe_burst: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  submerged_pipe_weight: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  pipe_collapse: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  corrosion_capacity: { od: 'outside_diameter_in', wt: 'wall_thickness_in', unit: 'in' },
  propagating_buckle: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  ovality_collapse: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  pipe_bending_external_pressure: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  pipe_combined_loading: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  pipe_pressure_containment_dnv: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  slay_strain: { od: 'outside_diameter_m', wt: 'wall_thickness_m', unit: 'm' },
  pipe_wall_thickness: { od: 'outside_diameter_mm', unit: 'mm' },
};
const GRADE_FIELDS = {
  pipe_burst: ['smys_mpa', 'smts_mpa'],
  pipe_collapse: ['smys_mpa'],
  corrosion_capacity: [null, 'smts_psi'],
  propagating_buckle: ['smys_mpa'],
  ovality_collapse: ['smys_mpa'],
  pipe_bending_external_pressure: ['smys_mpa'],
  pipe_combined_loading: ['smys_mpa', 'smts_mpa'],
  pipe_pressure_containment_dnv: ['smys_mpa', 'smts_mpa'],
  slay_strain: ['smys_mpa'],
  pipe_wall_thickness: ['smys_mpa', 'smts_mpa'],
};
const MPA_PER_PSI = apiGrades.mpa_per_ksi / 1000;

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
const f1 = v => Number(v.toFixed(1));
const mm = v => number(v, false);
const toMm = { m: 1000, in: MM_PER_IN, mm: 1 };

// ---------------------------------------------------------------- pipe size

// One point per tabulated size; schedules with the same wall share a point.
const SIZES = (() => {
  const byKey = new Map();
  for (const s of pipeSizes.sizes) {
    const key = `${s.nps}|${s.wt_in}`;
    if (!byKey.has(key)) byKey.set(key, { nps: s.nps, od: s.od_in * MM_PER_IN, wt: s.wt_in * MM_PER_IN, schedules: [] });
    if (s.schedule !== null) byKey.get(key).schedules.push(s.schedule);
  }
  return [...byKey.values()];
})();
const npsText = nps => `NPS ${String(nps).replace(/^0\./, '.')}`;
const scheduleText = s => s.schedules.join(' / ') || 'no schedule';
const sizeName = s => `${npsText(s.nps)} ${scheduleText(s)}`;
const distributors = Object.keys(pipeSizes.source.unnamed_walls.charts).join(' and ');
const PIPE_SOURCE = `${pipeSizes.source.module} at ${pipeSizes.source.commit.slice(0, 9)}. `
  + `Named sizes follow ASME B36.10M. ${distributors} list the walls without a schedule. `
  + 'Conformity to a particular ASME edition is not established';

function pipeSize(tool, inputs) {
  const fields = PIPE_FIELDS[tool];
  if (!fields || !Number.isFinite(inputs[fields.od])) return null;
  const od = inputs[fields.od] * toMm[fields.unit];
  const wt = fields.wt && Number.isFinite(inputs[fields.wt]) ? inputs[fields.wt] * toMm[fields.unit] : null;
  const close = (a, b) => Math.abs(a - b) <= SIZE_TOLERANCE_MM;
  const sameOd = SIZES.filter(s => close(s.od, od));
  const exact = wt === null ? null : sameOd.find(s => close(s.wt, wt)) || null;
  const distance = s => Math.hypot((s.od - od) / od, wt === null ? 0 : (s.wt - wt) / wt);
  const nearest = SIZES.reduce((a, b) => (distance(b) < distance(a) ? b : a));
  const standard = wt === null ? sameOd.length > 0 : Boolean(exact);
  const given = wt === null ? `${mm(od)} mm outside diameter` : `${mm(od)} × ${mm(wt)} mm`;
  let words;
  if (exact) words = `${sizeName(exact)}, ${Number(exact.od.toFixed(2))} × ${mm(exact.wt)} mm.`;
  else if (wt === null && sameOd.length) words = `The outside diameter is ${npsText(sameOd[0].nps)}, ${mm(sameOd[0].od)} mm.`;
  else if (sameOd.length) {
    const walls = sameOd.slice().sort((a, b) => Math.abs(a.wt - wt) - Math.abs(b.wt - wt));
    words = `The ${mm(wt)} mm wall is not in the catalogue for ${npsText(sameOd[0].nps)} `
      + `(nearest ${scheduleText(walls[0])}, ${mm(walls[0].wt)} mm).`;
  } else {
    words = `No tabulated outside diameter matches ${mm(od)} mm (nearest ${sizeName(nearest)}, ${mm(nearest.od)} × ${mm(nearest.wt)} mm).`;
  }
  const nps = (exact || sameOd[0] || nearest).nps;
  const neighbours = SIZES.filter(s => s.nps === nps).sort((a, b) => a.wt - b.wt);
  return { od, wt, standard, odStandard: sameOd.length > 0, words, given, nps, neighbours, source: PIPE_SOURCE };
}

function logTicks(lo, hi) {
  const ticks = [];
  for (let p = Math.floor(Math.log10(lo)) - 1; p <= Math.ceil(Math.log10(hi)); p++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** p;
      if (v >= lo * 0.999 && v <= hi * 1.001) ticks.push(Number(v.toPrecision(6)));
    }
  }
  return ticks;
}

function pipePlot(size, id) {
  const left = 40, right = 350, top = 12, bottom = 86, height = 112;
  const ods = SIZES.map(s => s.od).concat(size.od);
  const wts = SIZES.map(s => s.wt).concat(size.wt ?? []);
  const xlo = Math.min(...ods) * 0.85, xhi = Math.max(...ods) * 1.15;
  const ylo = Math.min(...wts) * 0.85, yhi = Math.max(...wts) * 1.15;
  const X = v => left + (right - left) * Math.log(v / xlo) / Math.log(xhi / xlo);
  const Y = v => bottom - (bottom - top) * Math.log(v / ylo) / Math.log(yhi / ylo);
  const parts = [];
  for (const t of logTicks(xlo, xhi)) {
    parts.push(`<line class="grid" x1="${f1(X(t))}" y1="${top}" x2="${f1(X(t))}" y2="${bottom}"/>`
      + `<text class="tick" x="${f1(X(t))}" y="${bottom + 12}" text-anchor="middle">${t}</text>`);
  }
  for (const t of logTicks(ylo, yhi)) {
    parts.push(`<line class="grid" x1="${left}" y1="${f1(Y(t))}" x2="${right}" y2="${f1(Y(t))}"/>`
      + `<text class="tick" x="${left - 4}" y="${f1(Y(t) + 3.5)}" text-anchor="end">${t}</text>`);
  }
  parts.push(`<path class="axis" d="M${left} ${top}V${bottom}H${right}"/>`);
  for (const s of SIZES) {
    const near = s.nps === size.nps;
    parts.push(`<circle class="${near ? 'cat-near' : 'cat'}" cx="${f1(X(s.od))}" cy="${f1(Y(s.wt))}" r="${near ? 2.2 : 1.6}"/>`);
  }
  const cx = X(size.od);
  let label;
  if (size.wt === null) {
    parts.push(`<line class="limit-line" x1="${f1(cx)}" y1="${top}" x2="${f1(cx)}" y2="${bottom}"/>`);
    label = { x: cx, y: top + 10 };
  } else {
    const cy = Y(size.wt);
    parts.push(`<circle class="pick" cx="${f1(cx)}" cy="${f1(cy)}" r="5"/>`);
    label = { x: cx, y: cy - 9 };
    if (label.y < top + 10) label.y = cy + 18;
  }
  const text = `This pipe, ${size.given}`;
  const width = text.length * 5.4;
  const anchor = label.x + 8 + width > right ? 'end' : 'start';
  const tx = anchor === 'end' ? label.x - 8 : label.x + 8;
  parts.push(`<text class="label strong halo" x="${f1(tx)}" y="${f1(label.y)}"${anchor === 'end' ? ' text-anchor="end"' : ''}>${escape(text)}</text>`);
  parts.push(`<text class="axis-title" x="${(left + right) / 2}" y="${height - 4}" text-anchor="middle">Outside diameter (mm, log scale)</text>`);
  parts.push(`<text class="axis-title" x="4" y="${top - 2}">Wall (mm)</text>`);
  return `<svg viewBox="0 0 360 ${height}" role="img" aria-labelledby="${id}"><title id="${id}">Pipe size against the standard sizes</title>\n${parts.join('\n')}</svg>`;
}

// ---------------------------------------------------------------- steel grade

const GRADES = apiGrades.grades;
const GRADE_SOURCE = `API 5L 46th edition, Table 6 (PSL1) and Table 7 (PSL2), SI minima, as held in ${apiGrades.source.module}`;

function strengthsOf(tool, inputs) {
  const [ys, ts] = GRADE_FIELDS[tool] || [];
  const smys = ys && Number.isFinite(inputs[ys]) ? inputs[ys] : null;
  let smts = ts && Number.isFinite(inputs[ts]) ? inputs[ts] : null;
  if (smts !== null && ts.endsWith('_psi')) smts *= MPA_PER_PSI;
  return { smys, smts };
}

function steelGrade(tool, inputs) {
  const { smys, smts } = strengthsOf(tool, inputs);
  if (smys === null && smts === null) return null;
  const close = (a, b) => b != null && Math.abs(a - b) <= STRENGTH_TOLERANCE_MPA;
  const parts = [];
  let matched = null;
  let unusual = false;
  let smtsOff = false; // SMTS is not a listed SI minimum of the grade that SMYS matched
  if (smys !== null) {
    const si = GRADES.find(g => close(smys, g.smys_mpa));
    const ksi = GRADES.find(g => close(smys, g.grade_ksi * apiGrades.mpa_per_ksi));
    if (si) [matched, parts[0]] = [si, `SMYS ${number(smys, false)} MPa is the API 5L ${si.grade} minimum.`];
    else if (ksi) {
      matched = ksi;
      parts[0] = `SMYS ${number(smys, false)} MPa is API 5L ${ksi.grade} by its grade number (${ksi.grade_ksi} ksi); the SI minimum is ${ksi.smys_mpa} MPa.`;
    } else {
      unusual = true;
      const near = GRADES.reduce((a, b) => (Math.abs(b.smys_mpa - smys) < Math.abs(a.smys_mpa - smys) ? b : a));
      parts[0] = `SMYS ${number(smys, false)} MPa is not an API 5L grade minimum (nearest ${near.grade}, ${near.smys_mpa} MPa).`;
    }
  }
  const yieldGrade = matched?.grade; // A tensile strength alone cannot identify the yield grade.
  if (smts !== null) {
    const level = g => (close(smts, g.smts_psl2_mpa) ? 'PSL2' : close(smts, g.smts_psl1_mpa) ? 'PSL1' : null);
    const own = matched && level(matched);
    const any = GRADES.find(g => level(g));
    if (own) parts.push(`SMTS ${number(smts, false)} MPa is its ${own} minimum.`);
    else if (!matched && any) {
      matched = any;
      parts.push(`SMTS ${number(smts, false)} MPa is the API 5L ${any.grade} ${level(any)} minimum.`);
    } else if (matched) {
      const listed = [matched.smts_psl1_mpa && `${matched.smts_psl1_mpa} MPa PSL1`, matched.smts_psl2_mpa && `${matched.smts_psl2_mpa} MPa PSL2`]
        .filter(Boolean).filter((v, k, all) => all.indexOf(v) === k);
      const same = matched.smts_psl1_mpa === matched.smts_psl2_mpa ? [`${matched.smts_psl2_mpa} MPa`] : listed;
      // The catalogue holds only the SI minima, so another value is marked (review of #474).
      [unusual, smtsOff] = [true, true];
      parts.push(`SMTS ${number(smts, false)} MPa differs from its SI minimum (${same.join(', ')}); `
        + 'the catalogue holds no other value to compare with.');
    } else {
      unusual = true;
      parts.push(`SMTS ${number(smts, false)} MPa is not an API 5L minimum either.`);
    }
  }
  const axis = smys !== null ? 'smys_mpa' : 'smts_psl2_mpa';
  const value = smys !== null ? smys : smts;
  const ref = g => g[axis] ?? g.smts_psl1_mpa;
  const order = GRADES.filter(g => ref(g) != null).sort((a, b) => ref(a) - ref(b));
  const at = order.reduce((best, g, k) => (Math.abs(ref(g) - value) < Math.abs(ref(order[best]) - value) ? k : best), 0);
  const lo = Math.max(0, Math.min(at - 2, order.length - 5));
  const neighbours = order.slice(lo, lo + 5);
  return {
    smys, smts, matched, yieldGrade, unusual, smtsOff, words: parts.join(' '), source: GRADE_SOURCE,
    axis: smys !== null ? 'SMYS' : 'SMTS', value, neighbours, ref,
  };
}

function gradePlot(grade, id) {
  const left = 14, right = 346, axisY = 30, height = 64;
  const values = grade.neighbours.map(grade.ref).concat(grade.value);
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = (hi - lo) * 0.08 || 10;
  [lo, hi] = [lo - pad, hi + pad];
  const X = v => left + (right - left) * (v - lo) / (hi - lo);
  const parts = [`<line class="axis" x1="${left}" y1="${axisY}" x2="${right}" y2="${axisY}"/>`];
  grade.neighbours.forEach(g => {
    const x = X(grade.ref(g));
    parts.push(`<line class="tickmark" x1="${f1(x)}" y1="${axisY - 4}" x2="${f1(x)}" y2="${axisY + 4}"/>`
      + `<circle class="${g === grade.matched ? 'cat-near' : 'cat'}" cx="${f1(x)}" cy="${axisY}" r="2.6"/>`
      + `<text class="tick" x="${f1(x)}" y="${axisY + 15}" text-anchor="middle">${escape(g.grade)} ${grade.ref(g)}</text>`);
  });
  const x = X(grade.value);
  parts.push(`<path class="pick-arrow" d="M${f1(x)} ${axisY - 6}l-4 -8h8z"/>`);
  const text = `This pipe, ${number(grade.value, false)} MPa`;
  const w = text.length * 5.4;
  const anchor = x + w / 2 > right ? 'end' : x - w / 2 < left ? 'start' : 'middle';
  parts.push(`<text class="label strong halo" x="${f1(anchor === 'end' ? right : anchor === 'start' ? left : x)}" y="${axisY - 17}" text-anchor="${anchor}">${escape(text)}</text>`);
  parts.push(`<text class="axis-title" x="${(left + right) / 2}" y="${height - 4}" text-anchor="middle">${grade.axis}, API 5L grades nearby (MPa)</text>`);
  return `<svg viewBox="0 0 360 ${height}" role="img" aria-labelledby="${id}"><title id="${id}">${grade.axis} against API 5L grades</title>\n${parts.join('\n')}</svg>`;
}

// ---------------------------------------------------------------- weld detail class

const WELD_CYCLES = 2e6;

function weldClass(tool, toolDef, inputs) {
  if (tool !== 'sn_fatigue_life' || !toolDef.codeValues) return null;
  const classes = toolDef.inputSchema.properties.detail_class.enum;
  const environment = inputs.environment;
  const strength = c => {
    const v = toolDef.codeValues.ours({ ...inputs, detail_class: c, code_values: undefined });
    const knee = v.slope_change_cycles;
    const second = v.m2 != null && knee != null && WELD_CYCLES > knee;
    const [m, logA] = second ? [v.m2, v.log10_a2] : [v.m1, v.log10_a1];
    return 10 ** ((logA - Math.log10(WELD_CYCLES)) / m);
  };
  const rows = classes.map(c => ({ name: c, strength: strength(c) }));
  const own = rows.find(r => r.name === inputs.detail_class);
  const rank = rows.indexOf(own) + 1;
  const words = `Class ${own.name} is number ${rank} of the ${rows.length} DNV-RP-C203 (2011) classes, from the highest strength down; `
    + `stress range at 2 × 10⁶ cycles ${number(own.strength, false)} MPa in ${String(environment).replaceAll('_', ' ')}.`;
  return { rows, own, words, source: `DNV-RP-C203 (October 2011) Tables 2-1 to 2-3, as held in mcp-server/tools/sn-fatigue-life.js (ported from digitalmodel.fatigue.c203_sn_tables); the 2 × 10⁶ cycle value is calculated from those curve parameters` };
}

function weldPlot(weld, id) {
  const left = 34, right = 350, top = 14, bottom = 104, height = 132;
  const max = Math.max(...weld.rows.map(r => r.strength)) * 1.1;
  const step = max > 150 ? 50 : 20;
  const Y = v => bottom - (bottom - top) * v / max;
  const band = (right - left) / weld.rows.length;
  const parts = [];
  for (let t = 0; t <= max; t += step) {
    parts.push(`<line class="grid" x1="${left}" y1="${f1(Y(t))}" x2="${right}" y2="${f1(Y(t))}"/>`
      + `<text class="tick" x="${left - 4}" y="${f1(Y(t) + 3.5)}" text-anchor="end">${t}</text>`);
  }
  weld.rows.forEach((r, k) => {
    const x = left + band * k + band * 0.2;
    const own = r === weld.own;
    parts.push(`<rect class="${own ? 'pick-bar' : 'cat-bar'}" x="${f1(x)}" y="${f1(Y(r.strength))}" width="${f1(band * 0.6)}" height="${f1(bottom - Y(r.strength))}"/>`
      + `<text class="tick${own ? ' strong-tick' : ''}" x="${f1(x + band * 0.3)}" y="${bottom + 11}" text-anchor="middle">${escape(r.name)}</text>`);
  });
  parts.push(`<path class="axis" d="M${left} ${top}V${bottom}H${right}"/>`);
  const ox = left + band * weld.rows.indexOf(weld.own) + band * 0.5;
  const text = `Class ${weld.own.name}, ${number(weld.own.strength, false)} MPa`;
  const w = text.length * 5.4;
  const anchor = ox + w / 2 > right ? 'end' : ox - w / 2 < left ? 'start' : 'middle';
  const tx = anchor === 'end' ? right : anchor === 'start' ? left : ox;
  const [x0, x1] = anchor === 'end' ? [tx - w, tx] : anchor === 'start' ? [tx, tx + w] : [tx - w / 2, tx + w / 2];
  // Above every bar that the label spans, so that it covers none of them.
  const under = weld.rows.filter((r, k) => left + band * (k + 0.8) > x0 && left + band * (k + 0.2) < x1).map(r => r.strength);
  parts.push(`<text class="label strong halo" x="${f1(tx)}" y="${f1(Math.max(top + 8, Y(Math.max(...under)) - 5))}" text-anchor="${anchor}">${escape(text)}</text>`);
  parts.push(`<text class="axis-title" x="${(left + right) / 2}" y="${height - 4}" text-anchor="middle">Detail class (stress range at 2 × 10⁶ cycles, MPa)</text>`);
  return `<svg viewBox="0 0 360 ${height}" role="img" aria-labelledby="${id}"><title id="${id}">Detail class among the DNV-RP-C203 classes</title>\n${parts.join('\n')}</svg>`;
}

// ---------------------------------------------------------------- the report parts

/** The catalogue findings for one saved result: each with words, source, plot and appendix rows. */
function catalogues(tool, toolDef, inputs) {
  const found = [];
  const size = pipeSize(tool, inputs);
  if (size) {
    found.push({
      key: 'pipe', mark: 'Not standard',
      // A tabulated outside diameter with an untabulated wall marks the wall only.
      keys: (size.odStandard ? [PIPE_FIELDS[tool].wt] : [PIPE_FIELDS[tool].od, PIPE_FIELDS[tool].wt]).filter(Boolean), title: size.standard ? (size.wt === null ? 'Standard outside diameter' : 'Standard size') : 'Not a standard size', unusual: !size.standard,
      words: size.words, source: size.source, svg: id => pipePlot(size, id), height: 112,
      appendix: {
        title: `Standard sizes at ${npsText(size.nps)}`,
        headings: ['Schedule', 'Outside diameter (mm)', 'Wall (mm)', 'D/t'],
        rows: size.neighbours.map(s => [scheduleText(s), s.od.toFixed(2), s.wt.toFixed(2), number(s.od / s.wt, false)]),
      },
    });
  }
  const grade = steelGrade(tool, inputs);
  if (grade) {
    found.push({
      key: 'grade', mark: 'Not API 5L',
      yieldGrade: grade.yieldGrade,
      // With SMYS on a grade and SMTS off it, only the tensile strength is marked.
      keys: (grade.smtsOff ? [GRADE_FIELDS[tool][1]] : GRADE_FIELDS[tool]).filter(Boolean),
      title: grade.smtsOff ? `SMTS not an API 5L ${grade.matched.grade} minimum`
        : grade.unusual ? 'Not an API 5L grade' : `API 5L ${grade.matched.grade}`,
      unusual: grade.unusual,
      words: grade.words, source: grade.source, svg: id => gradePlot(grade, id), height: 64,
      appendix: {
        title: 'API 5L grades nearby',
        headings: ['Grade', 'SMYS (MPa)', 'SMTS PSL1 (MPa)', 'SMTS PSL2 (MPa)'],
        rows: grade.neighbours.map(g => [g.grade, g.smys_mpa, g.smts_psl1_mpa ?? 'Not listed', g.smts_psl2_mpa ?? 'Not listed']),
      },
    });
  }
  const weld = weldClass(tool, toolDef, inputs);
  if (weld) {
    const at = weld.rows.indexOf(weld.own);
    const near = weld.rows.slice(Math.max(0, Math.min(at - 2, weld.rows.length - 5)), Math.max(0, Math.min(at - 2, weld.rows.length - 5)) + 5);
    found.push({
      key: 'weld', keys: ['detail_class'], title: `Detail class ${weld.own.name}`, unusual: false,
      words: weld.words, source: weld.source, svg: id => weldPlot(weld, id), height: 132,
      appendix: {
        title: 'DNV-RP-C203 detail classes nearby',
        headings: ['Class', 'Stress range at 2 × 10⁶ cycles (MPa)'],
        rows: near.map(r => [r.name, number(r.strength, false)]),
      },
    });
  }
  return found;
}

module.exports = {
  catalogues, pipeSize, steelGrade, weldClass, PIPE_FIELDS, GRADE_FIELDS,
  SIZE_TOLERANCE_MM, STRENGTH_TOLERANCE_MPA, pipeSizes, apiGrades,
};
