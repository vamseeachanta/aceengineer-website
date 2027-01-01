#!/usr/bin/env node
/**
 * check-capability-provenance.js — the numbers on a capability page must come from the
 * registry and its Hugging Face snapshots, not from the page source (#103).
 *
 * Reads the built pages under dist/capabilities/ and fails when:
 *   - a table, chart or inline script carries a block of figures that does not match
 *     what the committed snapshot (data/hf-cache/) renders to;
 *   - a Dataset `distribution.contentUrl` names a dataset that is not in the registry,
 *     is not the one registered for that page, or has no committed snapshot;
 *   - a live, dataset-backed capability has no page, or its page has no contentUrl.
 *
 * Offline: a snapshot is written only from a successful datasets-server response, so it
 * is the evidence that the dataset exists. `npm run validate:capabilities:online`
 * resolves the registered datasets against Hugging Face itself.
 *
 * Run it on a snapshot build (the default). A build made with HF_FETCH=1 can carry newer
 * rows than the snapshots and is not a valid input.
 *
 *   npm run build && npm run check:provenance
 */
const fs = require('fs');
const path = require('path');
const { parseDocument, DomUtils } = require('htmlparser2');
const { loadRegistry, isDatasetBacked } = require('./validate-capabilities');
const { hydrateRegistry, readSnapshot } = require('./hf-fetch');
const {
  renderTable, renderChartFor, hfDatasetUrl, detailFileName,
} = require('./render-capabilities');
const { toPayload, SNAPSHOT: DRILLDOWN_SNAPSHOT } = require('./build-drilldown');

const repoRoot = path.resolve(__dirname, '..');
const SNAPSHOT_DIR = path.join(repoRoot, 'data', 'hf-cache');

// A block with this many figures or more is data and needs a source. Below it are
// things like a two-row legend or the analytics tag, which holds six numbers.
const MAX_UNSOURCED_FIGURES = 10;

// Count the numeric part of 10mm or 1.5e3Pa just as in 10 mm or 1.5e3 Pa.
// Keep the leading boundary so digits inside identifiers and colour codes stay out.
const NUMBER = /(?<![\w.#])[-+]?(?:\d[\d,]*\.?\d*|\.\d+)(?:e[-+]?\d+)?(?![\d_#])/gi;
const countNumbers = text => (text.match(NUMBER) || []).length;
const collapse = text => text.replace(/\s+/g, ' ').trim();
const elements = (dom, name) => DomUtils.getElementsByTagName(name, dom, true);
const textOf = node => collapse(DomUtils.textContent(node));
// As textOf, but a line break or block element separates the figures either side of it,
// as the reader sees them: "100<br>1" is two figures, not 1001. The block elements are those
// the HTML rendering section's user-agent style sheet displays as other than inline.
const SEPARATORS = new Set([
  'br', 'hr', 'p', 'div', 'pre', 'blockquote', 'address', 'center', 'dialog', 'figure',
  'figcaption', 'footer', 'header', 'main', 'form', 'fieldset', 'legend', 'listing', 'plaintext',
  'xmp', 'search', 'article', 'aside', 'nav', 'section', 'hgroup', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'details', 'summary', 'ul', 'ol', 'menu', 'dir', 'li', 'dl', 'dt', 'dd', 'table',
  'caption', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'colgroup', 'col', 'optgroup', 'option',
]);
function spacedText(node) {
  const parts = [];
  (function walk(n) {
    if (n.type === 'text') parts.push(n.data);
    else if (n.type === 'comment') parts.push(' ');
    else {
      if (SEPARATORS.has(n.name)) parts.push(' ');
      (n.children || []).forEach(walk);
      if (SEPARATORS.has(n.name)) parts.push(' ');
    }
  }(node));
  return collapse(parts.join(''));
}
// SVG label text: every element inside a text element may carry its own x, y, dx or dy
// (SVG 2, 11.2.1), so each element boundary separates figures: ten positioned tspans are ten.
// A list of more than one value in x, y, dx or dy places successive characters one by one,
// through the element's descendants too, so under such a list every character stands alone:
// x="4 11 38 45 ..." on "1011..." draws separate figures, and each digit counts as one.
const POSITIONS = ['x', 'y', 'dx', 'dy'];
const listed = n => POSITIONS.some(a => ((n.attribs || {})[a] || '').trim().split(/[\s,]+/).length > 1);
function svgText(node) {
  const parts = [];
  (function walk(n, split) {
    if (n.type === 'text') parts.push(split ? [...n.data].join(' ') : n.data);
    else {
      const inner = split || listed(n);
      parts.push(' ');
      (n.children || []).forEach(c => walk(c, inner));
      parts.push(' ');
    }
  }(node, false));
  return collapse(parts.join(''));
}

// A span changes which headings apply even when all the cell text stays the same.
function tableSignature(table) {
  return JSON.stringify(elements(table, 'tr').map(tr =>
    DomUtils.getChildren(tr).filter(n => n.name === 'td' || n.name === 'th')
      .map(cell => [cell.attribs.colspan, cell.attribs.rowspan, spacedText(cell)])));
}

// What a chart draws: every element in it, with its name, all its attributes and its text,
// in document order. A moved label (x, y, dx, dy, a transform or a style on it or a group,
// a tspan), a rescaled mark, an animation child (SVG 1.1, 19.2.12-19.2.16) or an added element of any
// kind changes the signature, so only the chart the registry renders matches.
function chartSignature(svg) {
  const walk = n => {
    if (n.type === 'text') return collapse(n.data) || null;
    if (!n.name) return null; // comments and directives draw nothing
    const attribs = Object.entries(n.attribs || {}).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0));
    return [n.name, attribs, (n.children || []).map(walk).filter(c => c !== null)];
  };
  return JSON.stringify(walk(svg));
}
// SVG graphics elements that draw a mark (SVG 1.1, 1.6 "graphics element"); text is counted by its labels.
const MARKS = ['rect', 'circle', 'ellipse', 'line', 'path', 'polyline', 'polygon', 'use', 'image'];

// Tables and charts the registry is entitled to put on a capability's page.
function expectedBlocks(cap) {
  const tables = new Set();
  const charts = new Set();
  for (const table of (cap && cap.tables) || []) {
    if (!table.data) continue;
    const dom = parseDocument(renderChartFor(table) + renderTable(table));
    elements(dom, 'table').forEach(t => tables.add(tableSignature(t)));
    elements(dom, 'svg').forEach(s => charts.add(chartSignature(s)));
  }
  return { tables, charts };
}

// A Schema.org term may be written short ("Dataset"), compact ("schema:Dataset") or as the
// full IRI ("https://schema.org/Dataset"); JSON-LD 1.1, 3.5 allows each.
const SCHEMA_IRI = /^(?:https?:\/\/schema\.org\/|schema:)/;
const schemaTerm = value => (typeof value === 'string' ? value.replace(SCHEMA_IRI, '') : value);
// Every spelling of the term counts: in JSON-LD 1.1 they expand to one IRI and all values stand.
// Unwrapping @set inside an array can leave nested arrays. A null states nothing.
const schemaValues = (node, term) => Object.keys(node).filter(k => schemaTerm(k) === term)
  .map(k => node[k]).flat(Infinity).filter(v => v !== null);

function jsonLdDatasets(dom, page, errors) {
  const datasets = [];
  // JSON.parse visits children first, so each Dataset already has its sets unwrapped.
  // Only @index may accompany @set (JSON-LD 1.1 §§4.3.2, 9.7).
  function visit(_key, node) {
    if (!node || typeof node !== 'object') return node;
    if (Object.hasOwn(node, '@set')) {
      if (Object.keys(node).some(k => k !== '@set' && k !== '@index')) {
        errors.push(`${page}: invalid JSON-LD @set object`);
      }
      return node['@set'];
    }
    if ([].concat(node['@type']).map(schemaTerm).includes('Dataset')) datasets.push(node);
    return node;
  }

  for (const script of elements(dom, 'script')) {
    if (script.attribs.type !== 'application/ld+json') continue;
    try {
      JSON.parse(DomUtils.textContent(script), visit);
    } catch (err) {
      errors.push(`${page}: JSON-LD does not parse (${err.message})`);
    }
  }
  return datasets;
}

/**
 * Check one built page. `registry` is hydrated from snapshots; `page` is its path below
 * dist/capabilities/. `sourcedScriptData` lists exact strings an inline script may embed
 * because they were generated from a snapshot. `hubChart(svg)`, when given, must accept the
 * page's one hand-drawn hub chart (aria-label "Delta bars: ..."), whatever its figure count.
 * Returns an array of error strings.
 */
function checkPage({ page, html, registry, sourcedScriptData = [], hubChart = null }) {
  const errors = [];
  const dom = parseDocument(html);
  const caps = (registry.capabilities || []).filter(isDatasetBacked);
  const cap = caps.find(c => c.status !== 'withheld' && detailFileName(c) === page);
  const expected = expectedBlocks(cap);
  const fix = 'publish the data to Hugging Face and register it in config/capabilities.yaml';

  for (const table of elements(dom, 'table')) {
    const figures = elements(table, 'td').concat(elements(table, 'th'))
      .reduce((sum, cell) => sum + countNumbers(spacedText(cell)), 0);
    if (figures >= MAX_UNSOURCED_FIGURES && !expected.tables.has(tableSignature(table))) {
      errors.push(`${page}: table "${textOf(table).slice(0, 60)}" has ${figures} figures ` +
        `that do not match a registered snapshot; ${fix}`);
    }
  }

  // The hand-drawn hub chart is checked whatever its figure count: a wrong scale label
  // takes it below the generic threshold, so the threshold must not decide.
  const designated = hubChart ? elements(dom, 'svg').filter(isHubChart) : [];
  if (hubChart && (designated.length !== 1 || !hubChart(designated[0]))) {
    errors.push(`${page}: the hub delta chart (${designated.length} found) does not match ` +
      `the dc_development_summary snapshot; ${fix}`);
  }

  for (const svg of elements(dom, 'svg')) {
    if (designated.includes(svg)) continue;
    const labels = countNumbers(elements(svg, 'text').map(svgText).join(' '));
    const marks = MARKS.reduce((n, name) => n + elements(svg, name).length, 0);
    const points = ['polyline', 'polygon'].flatMap(n => elements(svg, n))
      .reduce((n, p) => n + countNumbers((p.attribs.points || '').replace(/,/g, ' ')), 0);
    const figures = Math.max(labels, marks, points);
    if (figures >= MAX_UNSOURCED_FIGURES && !expected.charts.has(chartSignature(svg))) {
      errors.push(`${page}: chart with ${figures} figures does not match ` +
        `a registered snapshot; ${fix}`);
    }
  }

  for (const script of elements(dom, 'script')) {
    if (script.attribs.type === 'application/ld+json') continue;
    let code = DomUtils.textContent(script);
    for (const data of sourcedScriptData) code = code.replace(data, () => '');
    // Only bracketed data counts: a page's own code may use numbers freely.
    for (const block of dataLiterals(code)) {
      const figures = countNumbers(block.replace(/,/g, ' '));
      if (figures >= MAX_UNSOURCED_FIGURES) {
        errors.push(`${page}: inline script embeds ${figures} figures ` +
          `("${collapse(block).slice(0, 50)}"); ${fix}`);
      }
    }
  }

  const datasets = jsonLdDatasets(dom, page, errors);
  // A null distribution entry states nothing (JSON-LD 1.1 treats null as no value); check the rest.
  const urls = datasets.flatMap(d => schemaValues(d, 'distribution'))
    .filter(d => typeof d === 'object').flatMap(d => schemaValues(d, 'contentUrl'));
  if (cap && cap.status === 'live' && !urls.length) {
    errors.push(`${page}: live capability declares no Dataset distribution.contentUrl`);
  }
  for (const url of urls) {
    if (typeof url !== 'string') {
      errors.push(`${page}: Dataset distribution.contentUrl must be a string`);
      continue;
    }
    const owners = caps.filter(c => hfDatasetUrl(c.hf_dataset) === url);
    if (!owners.length) {
      errors.push(`${page}: contentUrl ${url} is not a dataset in config/capabilities.yaml`);
    } else if (cap && !owners.includes(cap)) {
      errors.push(`${page}: contentUrl ${url} is not this page's dataset (${cap.hf_dataset})`);
    } else if (!owners.some(c => (c.tables || []).some(t => t.data))) {
      errors.push(`${page}: contentUrl ${url} has no snapshot in data/hf-cache, so nothing ` +
        `shows the dataset exists; run npm run refresh:hf`);
    }
  }
  return errors;
}

// Outermost [...] and {...} literals made of data only: numbers, strings, keys, true,
// false, missing values and nested literals. Ignore comments without counting their numbers.
function dataLiterals(code) {
  const blocks = [];
  const token = /\s+|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[A-Za-z_$][\w$]*(?=\s*:)|true|false|null|NaN|undefined|Number\.(?:NaN|POSITIVE_INFINITY|NEGATIVE_INFINITY)|[-+]?Infinity|void\s+0\b|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|[[\]{},:]/iy;
  for (let start = 0; start < code.length; start++) {
    if (code[start] !== '[' && code[start] !== '{') continue;
    let depth = 0;
    let at = start;
    const parts = [];
    while (at < code.length) {
      token.lastIndex = at;
      const match = token.exec(code);
      if (!match) break;
      at = token.lastIndex;
      // A comment or `void 0` states no figure: keep its place, not its digits.
      parts.push(/^(?:\/|void)/.test(match[0]) ? ' ' : match[0]);
      if (match[0] === '[' || match[0] === '{') depth++;
      if ((match[0] === ']' || match[0] === '}') && --depth === 0) {
        blocks.push(parts.join(''));
        start = at - 1;
        break;
      }
    }
  }
  return blocks;
}

// The drill-down is not a registry table page. Its script data is the dc_bores snapshot
// passed through toPayload, serialised exactly as build-drilldown.js writes it.
function drilldownData(snapshotFile = DRILLDOWN_SNAPSHOT) {
  if (!fs.existsSync(snapshotFile)) return [];
  const payload = toPayload(JSON.parse(fs.readFileSync(snapshotFile, 'utf8')));
  return [JSON.stringify(payload).replace(/<\//g, '<\\/')];
}

// The QA/QC hub draws its delta chart by hand in scripts/templates/dc-qaqc-hub.html. Each
// row is a development name, a bar and a "+N" or "0" label on one line; "N others" stands
// for the rest, all zero. Compare every row with delta_days in the snapshot, and the axis
// title's subtraction with how the snapshot derives delta_days.
const HUB_AXIS_TITLE = 'wed − article, total D&C days';
const isHubChart = svg => /^Delta bars:/.test(svg.attribs['aria-label'] || '');
// The template draws the chart from five element kinds placed by absolute coordinates only.
// Anything else (an animation child, a transform, dx/dy, a style, a class, a tspan, a nested
// viewport, a link) could draw a value where the checks below do not look, so the chart is
// refused. htmlparser2 lowercases names in HTML mode, so the lists are lowercase.
const HUB_ALLOWED = {
  svg: ['viewbox', 'role', 'aria-label', 'xmlns'],
  g: ['stroke', 'stroke-width', 'font-family', 'font-size', 'font-weight', 'fill', 'text-anchor'],
  line: ['x1', 'y1', 'x2', 'y2'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'fill'],
  text: ['x', 'y', 'fill'],
};
const HUB = { origin: 150, axis: { x1: 150, y1: 14, x2: 150, y2: 196 }, barHeight: 13, gap: 8, pxPerDay: 3, zeroBar: 3 };
const tags = node => (node.children || []).filter(n => n.name);
// Text elements take no text-anchor of their own (HUB_ALLOWED); it comes from their group, and
// the svg may not set one, so a text directly in the svg starts at x (SVG 2, text-anchor).
const anchor = text => (text.parent && text.parent.name === 'g' && text.parent.attribs['text-anchor']) || 'start';
function hubPlacedPlainly(svg) {
  const allowed = n => n.name in HUB_ALLOWED &&
    Object.keys(n.attribs).every(a => HUB_ALLOWED[n.name].includes(a));
  const leaf = n => ['line', 'rect', 'text'].includes(n.name) && allowed(n) && tags(n).length === 0;
  // A stroke on a group would widen the bars in it, so only the axis group may carry one.
  const group = n => n.name === 'g' && allowed(n) && tags(n).every(leaf) &&
    (!('stroke' in n.attribs || 'stroke-width' in n.attribs) || tags(n).every(c => c.name === 'line'));
  return allowed(svg) && tags(svg).every(n => leaf(n) || group(n));
}
// A coordinate as the template writes it: a plain decimal. Anything else is NaN and matches nothing.
const coord = (node, name) => (/^-?\d+(?:\.\d+)?$/.test(node.attribs[name] || '') ? Number(node.attribs[name]) : NaN);

// The note after the dot names the row's current reconciliation finding. That finding is the
// status's lead clause, before its first " — ", ";" or "(" ("recovered" in "recovered — +1 bore
// / +52 days vs article (was missing entirely)"); what follows is detail and history. Each lead
// the snapshot uses has one note; any other lead ("no longer open", "missing entirely") or a
// status that is not text has none, so the chart fails until this list is reviewed. Only ASCII
// white space is trimmed, so a lead holding U+00A0 matches no entry.
const HUB_NOTES = {
  exact: 'exact', 'days exact': 'exact', 'exact vs article': 'exact',
  open: 'open', recovered: 'recovered bore', resolved: 'recompletion',
};
const finding = status => (typeof status === 'string' ? status.split(/\s+—\s+|;|\(/)[0].replace(/^[ \t\n\r]+|[ \t\n\r]+$/g, '') : null);
const states = (status, note) => Object.hasOwn(HUB_NOTES, finding(status)) &&
  HUB_NOTES[finding(status)] === note;
// Hub text as drawn. SVG collapses only ASCII space, tab and line breaks (SVG 2 white space,
// CSS Text 3, 4.1); U+00A0 and the other Unicode spaces are kept and move the glyphs after them,
// so a label holding one reads as '', which matches no name, value or note.
const hubText = node => {
  const raw = DomUtils.textContent(node);
  return /[^\S \t\n\r]/.test(raw) ? '' : raw.replace(/[ \t\n\r]+/g, ' ').trim();
};

// Each data row is a development name, a bar and a "+N · note" or "0 · note" label; "N others"
// stands for the rest, all zero. The axis row is "0", "+100 days" and the title.
function hubChartMatches(svg, rows) {
  if (!hubPlacedPlainly(svg)) return false;
  // delta_days must be dc_days_wed − dc_days_article in integer days, or the title is not
  // what the snapshot says. Number.isInteger refuses NaN, null, text and booleans.
  const derived = r => r.delta_days === null ||
    ([r.dc_days_wed, r.dc_days_article, r.delta_days].every(Number.isInteger) &&
     r.delta_days === r.dc_days_wed - r.dc_days_article);
  if (!Array.isArray(rows) || !rows.every(r => r && typeof r === 'object' && derived(r))) return false;
  const deltas = new Map(rows.filter(r => r.delta_days !== null).map(r => [r.development, r.delta_days]));
  const statuses = new Map(rows.map(r => [r.development, r.status]));
  // The accessible description lists the signed differences, then the names with zero difference.
  const description = (svg.attribs['aria-label'] || '').match(/^Delta bars: (.+); (.+) all zero\.$/);
  if (!description) return false;
  const stated = description[1].replace(' days', '').split(', ');
  for (const name of description[2].split(/, | and /)) stated.push(`${name} +0`);
  const expected = [...deltas].map(([name, days]) => `${name} +${days}`);
  if (JSON.stringify(stated.sort()) !== JSON.stringify(expected.sort())) return false;

  const axisLines = elements(svg, 'line');
  if (axisLines.length !== 1 || Object.entries(HUB.axis).some(([a, v]) => coord(axisLines[0], a) !== v)) return false;
  const lines = new Map();
  for (const text of elements(svg, 'text')) {
    const y = coord(text, 'y');
    lines.set(y, [...(lines.get(y) || []), text]);
  }
  const rects = elements(svg, 'rect');
  const used = new Set();
  const seen = new Set();
  let others = 0;
  let axisChecked = false;
  let othersNote = null;
  for (const [y, texts] of lines) {
    if (Number.isNaN(y)) return false;
    if (texts.length === 3) {
      // The template starts the +100 label 10 px to the left of the scale position.
      const [zero, scale, title] = texts;
      if (axisChecked || texts.some(t => anchor(t) !== 'start') ||
          hubText(zero) !== '0' || coord(zero, 'x') !== HUB.origin ||
          hubText(scale) !== '+100 days' || coord(scale, 'x') + 10 !== HUB.origin + 100 * HUB.pxPerDay ||
          hubText(title) !== HUB_AXIS_TITLE) return false;
      axisChecked = true;
      continue;
    }
    if (texts.length !== 2) return false;
    // Exactly one bar per row, centred within 8 px of the text baseline, from the axis.
    const near = rects.filter(r => Math.abs(coord(r, 'y') + HUB.barHeight / 2 - y) < 8);
    if (near.length !== 1 || used.has(near[0])) return false;
    const bar = near[0];
    used.add(bar);
    const width = coord(bar, 'width');
    if (coord(bar, 'x') !== HUB.origin || coord(bar, 'height') !== HUB.barHeight) return false;
    // The name ends 8 px left of the axis; the label starts 8 px right of its bar.
    const name = texts.find(t => coord(t, 'x') === HUB.origin - HUB.gap);
    const label = texts.find(t => coord(t, 'x') === HUB.origin + width + HUB.gap);
    if (!name || !label || name === label || anchor(name) !== 'end' || anchor(label) !== 'start') return false;
    // The note after the dot is words only ("open", "recovered bore", "recompletion", "exact"):
    // lowercase ASCII letters and spaces, so no figure in any script can ride in it unchecked.
    const value = hubText(label).match(/^\+?(-?\d+) · ([a-z]+(?: [a-z]+)*)$/);
    if (!value) return false;
    const note = value[2];
    const delta = Number(value[1]);
    if (width !== (delta === 0 ? HUB.zeroBar : delta * HUB.pxPerDay)) return false;
    const rest = hubText(name).match(/^(\d+) others$/);
    if (rest) {
      if (delta !== 0 || others) return false;
      others = Number(rest[1]);
      othersNote = note;
    } else {
      if (deltas.get(hubText(name)) !== delta || seen.has(hubText(name)) ||
          !states(statuses.get(hubText(name)), note)) return false;
      seen.add(hubText(name));
    }
  }
  const unnamed = [...deltas].filter(([name]) => !seen.has(name));
  return axisChecked && used.size === rects.length && seen.size > 0 &&
    unnamed.length === others && unnamed.every(([, delta]) => delta === 0) &&
    unnamed.every(([name]) => states(statuses.get(name), othersNote));
}

function hubChartCheck(dir = SNAPSHOT_DIR) {
  const snapshot = readSnapshot(dir, 'aceengineer/worldenergydata-explorer', 'dc_development_summary');
  return svg => Boolean(snapshot) && hubChartMatches(svg, snapshot.rows);
}

function htmlFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(file, base);
    return entry.name.endsWith('.html') ? [path.relative(base, file).split(path.sep).join('/')] : [];
  }).sort();
}

async function checkDist(distDir = path.join(repoRoot, 'dist')) {
  const dir = path.join(distDir, 'capabilities');
  if (!fs.existsSync(dir)) throw new Error(`${dir} is absent; run npm run build first`);
  const registry = await hydrateRegistry(loadRegistry(), { snapshotDir: SNAPSHOT_DIR });
  const pages = htmlFiles(dir);
  const errors = pages.flatMap(page => checkPage({
    page,
    html: fs.readFileSync(path.join(dir, page), 'utf8'),
    registry,
    ...(page === 'dc-drilldown.html' && { sourcedScriptData: drilldownData() }),
    ...(page === 'dc-qaqc-hub.html' && { hubChart: hubChartCheck() }),
  }));
  for (const cap of registry.capabilities.filter(c => c.status === 'live' && isDatasetBacked(c))) {
    if (!pages.includes(detailFileName(cap))) errors.push(`${detailFileName(cap)}: live capability has no built page`);
  }
  return { pages, errors };
}

async function main() {
  const { pages, errors } = await checkDist(process.argv[2]);
  if (errors.length) {
    console.error('check:provenance FAIL');
    errors.forEach(e => console.error(`  - ${e}`));
    process.exit(1);
  }
  console.log(`check:provenance PASS — ${pages.length} capability pages`);
}

if (require.main === module) {
  main().catch(err => { console.error(`check:provenance FAIL — ${err.message}`); process.exit(1); });
}

module.exports = {
  checkPage, checkDist, dataLiterals, drilldownData, hubChartCheck, hubChartMatches, MAX_UNSOURCED_FIGURES, SNAPSHOT_DIR,
};
