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

const NUMBER = /(?<![\w.#])[-+]?(?:\d[\d,]*\.?\d*|\.\d+)(?:e[-+]?\d+)?(?![\w#])/gi;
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

// Cell text by row, so markup and styling changes do not matter but any changed figure does.
function tableSignature(table) {
  return JSON.stringify(elements(table, 'tr').map(tr =>
    DomUtils.getChildren(tr).filter(n => n.name === 'td' || n.name === 'th').map(spacedText)));
}

// What a chart states: its labels, bar lengths and plotted points. A label's place is its
// absolute x/y shifted by its relative dx/dy (SVG 2, 11.2.1), and any tspan, own
// transform or enclosing group transform that moves it.
const POSITION = ['x', 'y', 'dx', 'dy', 'rotate', 'transform'];
function groupTransforms(node) {
  const out = [];
  for (let p = node.parent; p && p.name !== 'svg'; p = p.parent) out.push((p.attribs && p.attribs.transform) || '');
  return out.join('|');
}
const placeOf = node => [...POSITION.map(a => node.attribs[a]), groupTransforms(node)];
// A mark's geometry and every transform that scales or moves it (CSS Transforms 1, 3):
// translate(80 0) scale(.5 1) keeps a bar's left edge but halves its length.
const markOf = (node, attrs) => [...attrs.map(a => node.attribs[a] || ''),
  node.attribs.transform || '', groupTransforms(node)];
function chartFigures(svg) {
  return [
    ...elements(svg, 'text').map(t => [textOf(t), ...placeOf(t),
      ...elements(t, 'tspan').map(s => [textOf(s), ...placeOf(s)])]),
    ...elements(svg, 'rect').map(r => markOf(r, ['x', 'y', 'width', 'height'])),
    ...['polyline', 'polygon'].flatMap(n => elements(svg, n)).map(p => markOf(p, ['points'])),
    ...elements(svg, 'circle').map(c => markOf(c, ['cx', 'cy'])),
    ...elements(svg, 'path').map(p => markOf(p, ['d'])),
  ];
}

// Tables and charts the registry is entitled to put on a capability's page.
function expectedBlocks(cap) {
  const tables = new Set();
  const charts = new Set();
  for (const table of (cap && cap.tables) || []) {
    if (!table.data) continue;
    const dom = parseDocument(renderChartFor(table) + renderTable(table));
    elements(dom, 'table').forEach(t => tables.add(tableSignature(t)));
    elements(dom, 'svg').forEach(s => charts.add(JSON.stringify(chartFigures(s))));
  }
  return { tables, charts };
}

// A Schema.org term may be written short ("Dataset"), compact ("schema:Dataset") or as the
// full IRI ("https://schema.org/Dataset"); JSON-LD 1.1, 3.5 allows each.
const SCHEMA_IRI = /^(?:https?:\/\/schema\.org\/|schema:)/;
const schemaTerm = value => (typeof value === 'string' ? value.replace(SCHEMA_IRI, '') : value);
function schemaValue(node, term) {
  const key = Object.keys(node).find(k => schemaTerm(k) === term);
  return key === undefined ? undefined : node[key];
}

function jsonLdDatasets(dom, page, errors) {
  const datasets = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if ([].concat(node['@type']).map(schemaTerm).includes('Dataset')) datasets.push(node);
    Object.values(node).forEach(visit);
  }

  for (const script of elements(dom, 'script')) {
    if (script.attribs.type !== 'application/ld+json') continue;
    let doc;
    try {
      doc = JSON.parse(DomUtils.textContent(script));
    } catch (err) {
      errors.push(`${page}: JSON-LD does not parse (${err.message})`);
      continue;
    }
    visit(doc);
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
    const labels = countNumbers(elements(svg, 'text').map(textOf).join(' '));
    const marks = elements(svg, 'rect').length + elements(svg, 'circle').length;
    const points = ['polyline', 'polygon'].flatMap(n => elements(svg, n))
      .reduce((n, p) => n + countNumbers((p.attribs.points || '').replace(/,/g, ' ')), 0);
    const figures = Math.max(labels, marks, points);
    if (figures >= MAX_UNSOURCED_FIGURES && !expected.charts.has(JSON.stringify(chartFigures(svg)))) {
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
  const urls = datasets.flatMap(d => [].concat(schemaValue(d, 'distribution') || []))
    .filter(d => d && typeof d === 'object').map(d => schemaValue(d, 'contentUrl'))
    .filter(u => u !== undefined);
  if (cap && cap.status === 'live' && !urls.length) {
    errors.push(`${page}: live capability declares no Dataset distribution.contentUrl`);
  }
  for (const url of urls) {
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
// The template places every label and bar by absolute x and y only. Anything that moves or
// scales an element after that (dx, dy, rotate, a transform on it or a group, a tspan, a
// nested viewport, a reused element or a style rule) would put a value where the checks below
// do not look (SVG 2, 11.2.1; CSS Transforms 1, 3), so the chart is refused.
const HUB_MOVERS = ['dx', 'dy', 'rotate', 'transform', 'textLength', 'lengthAdjust', 'style'];
const HUB_FORBIDDEN = ['tspan', 'textPath', 'svg', 'use', 'style', 'foreignObject', 'a', 'switch'];
function hubPlacedPlainly(svg) {
  if (HUB_FORBIDDEN.some(name => elements(svg.children || [], name).length)) return false;
  return DomUtils.findAll(n => HUB_MOVERS.some(a => n.attribs && a in n.attribs), svg.children || []).length === 0 &&
    !HUB_MOVERS.some(a => a in svg.attribs);
}
function hubChartMatches(svg, rows) {
  if (!hubPlacedPlainly(svg)) return false;
  const PX_PER_DAY = 3; // bar scale used by the template
  const ZERO_BAR_PX = 3; // a zero delta is drawn as a stub
  // delta_days must be dc_days_wed − dc_days_article in integer days, or the title is not
  // what the snapshot says. Number.isInteger refuses NaN, null, text and booleans.
  const derived = r => r.delta_days === null ||
    ([r.dc_days_wed, r.dc_days_article, r.delta_days].every(Number.isInteger) &&
     r.delta_days === r.dc_days_wed - r.dc_days_article);
  if (!Array.isArray(rows) || !rows.every(r => r && typeof r === 'object' && derived(r))) return false;
  const deltas = new Map(rows.filter(r => r.delta_days !== null).map(r => [r.development, r.delta_days]));
  // The accessible description lists the signed differences, then the names with zero difference.
  const description = (svg.attribs['aria-label'] || '').match(/^Delta bars: (.+); (.+) all zero\.$/);
  if (!description) return false;
  const stated = description[1].replace(' days', '').split(', ');
  for (const name of description[2].split(/, | and /)) stated.push(`${name} +0`);
  const expected = [...deltas].map(([name, days]) => `${name} +${days}`);
  if (JSON.stringify(stated.sort()) !== JSON.stringify(expected.sort())) return false;

  const lines = new Map();
  for (const text of elements(svg, 'text')) {
    const y = Number(text.attribs.y);
    lines.set(y, [...(lines.get(y) || []), text]);
  }
  const bars = elements(svg, 'rect').map(b => ({
    x: Number(b.attribs.x), middle: Number(b.attribs.y) + Number(b.attribs.height) / 2, width: Number(b.attribs.width),
  }));
  const seen = new Set();
  let others = 0;
  let axisChecked = false;
  for (const [y, texts] of lines) {
    const [name, label, title] = texts.map(textOf);
    if (name === '0') {
      if (texts.length !== 3 || title !== HUB_AXIS_TITLE) return false;
      // The template starts the +100 label 10 px to the left of the scale position.
      const origin = Number(texts[0].attribs.x);
      if (label !== '+100 days' || Number(texts[1].attribs.x) + 10 !== origin + 100 * PX_PER_DAY ||
          !bars.every(b => b.x === origin)) return false;
      axisChecked = true;
      continue;
    }
    const bar = bars.find(b => Math.abs(b.middle - y) < 8); // text baseline to bar centre
    const value = label && label.match(/^\+?(-?\d+) ·/);
    if (!bar || !value) return false;
    const delta = Number(value[1]);
    if (bar.width !== (delta === 0 ? ZERO_BAR_PX : delta * PX_PER_DAY)) return false;
    const rest = name.match(/^(\d+) others$/);
    if (rest) {
      if (delta !== 0) return false;
      others = Number(rest[1]);
    } else {
      if (deltas.get(name) !== delta) return false;
      seen.add(name);
    }
  }
  const unnamed = [...deltas].filter(([name]) => !seen.has(name));
  return axisChecked && seen.size > 0 && unnamed.length === others && unnamed.every(([, delta]) => delta === 0);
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
