'use strict';

const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const posthtml = require('posthtml');
const { validateBundle, escape } = require('../assets/js/data-chart');

// RFC 4180 (2005), section 2: quoted fields, doubled quotes and CRLF records.
// LF records are also accepted for repository text-file compatibility.
function csvRows(text) {
  const rows = [];
  let row = [], field = '', quoted = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else field += c;
    } else if (c === ',' || c === '\n' || c === '\r') {
      row.push(field); field = ''; closed = false;
      if (c !== ',') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        rows.push(row); row = [];
      }
    } else if (c === '"' && !field && !closed) quoted = true;
    else if (closed || c === '"') throw new Error('Invalid CSV quoting');
    else field += c;
  }
  if (quoted) throw new Error('Unclosed CSV quote');
  if (row.length || field || closed) { row.push(field); rows.push(row); }
  return rows;
}

// Expand the JSON number's shortest round-trip spelling into plain decimal,
// including values that JSON.stringify prints in scientific notation.
const plainDecimal = new Intl.NumberFormat('en-US', { useGrouping: false, maximumSignificantDigits: 21 });

function matchesDecimal(text, value) {
  if (!/^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(text)) return false;
  const [integer, fraction = ''] = text.split('.');
  const significantFraction = fraction.replace(/0+$/, '');
  const normalized = significantFraction ? `${integer}.${significantFraction}` : integer;
  return (normalized === '-0' ? '0' : normalized) === plainDecimal.format(value === 0 ? 0 : value);
}

function validateCsv(bundle, text) {
  const rows = csvRows(text);
  if (JSON.stringify(rows.shift()) !== JSON.stringify(['x', 'value', 'year', 'unit'])) throw new Error('CSV header must be x,value,year,unit');
  if (rows.length !== bundle.series.length) throw new Error('CSV row count differs from JSON');
  rows.forEach((row, i) => {
    const expected = bundle.series[i];
    const matchesX = typeof expected.x === 'number' ? matchesDecimal(row[0], expected.x) : row[0] === expected.x;
    if (row.length !== 4 || !matchesX || !matchesDecimal(row[1], expected.value)
      || !matchesDecimal(row[2], expected.year) || row[3] !== bundle.unit) throw new Error(`CSV differs from JSON at data row ${i + 1}`);
  });
}

const repositoryRoot = path.resolve(__dirname, '..');

function verifySnapshot(source) {
  if (source.snapshot === undefined) return;
  const snapshot = source.snapshot;
  if (typeof snapshot !== 'string' || /[:\\]/.test(snapshot)
    || snapshot.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('source.snapshot requires a repository-relative path');
  }
  const file = fs.realpathSync(path.join(repositoryRoot, snapshot));
  const relative = path.relative(fs.realpathSync(repositoryRoot), file);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error('source.snapshot resolves outside the repository');
  }
  const digest = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (digest !== source.input_sha256) throw new Error('source.snapshot SHA-256 differs from source.input_sha256');
}

function loadChartBundles(directory = path.join(repositoryRoot, 'assets/data/charts')) {
  const bundles = new Map();
  const ids = new Set();
  if (!fs.existsSync(directory)) return bundles;
  for (const file of fs.readdirSync(directory).filter(file => file.endsWith('.json')).sort()) {
    try {
      const bundle = validateBundle(JSON.parse(fs.readFileSync(path.join(directory, file), 'utf8')));
      if (ids.has(bundle.id)) throw new Error('Duplicate chart id');
      ids.add(bundle.id);
      verifySnapshot(bundle.source);
      validateCsv(bundle, fs.readFileSync(path.join(directory, bundle.csv), 'utf8'));
      bundles.set(`/assets/data/charts/${file}`, bundle);
    } catch (error) {
      throw new Error(`Chart bundle ${file}: ${error.message}`);
    }
  }
  return bundles;
}

function renderChart(bundle) {
  validateBundle(bundle);
  const e = escape, id = bundle.id;
  const csvUrl = `/assets/data/charts/${bundle.csv}`;
  const limits = bundle.limits.length ? `<ul>${bundle.limits.map(limit => `<li>${e(limit.label)}: ${e(limit.value)} ${e(bundle.unit)}. ${e(limit.citation)}</li>`).join('')}</ul>` : '<p>No reference limits were supplied. No acceptance check is evaluated.</p>';
  const embedded = JSON.stringify(bundle).replace(/</g, '\\u003c');
  return `<section class="data-chart" data-chart-bundle aria-labelledby="${id}-headline">
<script type="application/json" data-chart-json>${embedded}</script>
<h2 id="${id}-headline">${e(bundle.headline)}</h2>
<p>Source: <a href="${e(bundle.source.url)}">${e(bundle.source.name)}</a>. Source date (${e(bundle.source.date_kind)}): <time datetime="${e(bundle.source.date)}">${e(bundle.source.date)}</time>. Retrieved (UTC): <time datetime="${e(bundle.source.retrieved_at)}">${e(bundle.source.retrieved_at)}</time>.</p>
${bundle.notes ? `<p>${e(bundle.notes)}</p>` : ''}
<p id="${id}-alternative">${e(bundle.text_alternative)}</p>
<p id="${id}-help" data-chart-help hidden>Focus the chart and use Left, Right, Home or End to read points. The table contains the same values.</p>
<div class="data-chart-plot" data-chart-plot hidden role="img" aria-label="${e(bundle.quantity)} against ${e(bundle.x.variable)}" aria-describedby="${id}-alternative ${id}-help ${id}-status"></div>
<button type="button" data-chart-previous hidden aria-label="Previous point: ${e(bundle.quantity)}">Previous point</button>
<button type="button" data-chart-next hidden aria-label="Next point: ${e(bundle.quantity)}">Next point</button>
<p id="${id}-status" data-chart-status role="status" aria-live="polite">Interactive chart requires JavaScript. Use the table below.</p>
${limits}
<p><a href="${e(csvUrl)}" download>Download CSV</a></p>
<div class="data-chart-table"><table>
<caption>${e(bundle.quantity)} by ${e(bundle.x.variable)}. Values as published; no conversion.</caption>
<thead><tr><th scope="col">${e(bundle.x.variable)} (${e(bundle.x.unit)})</th><th scope="col">${e(bundle.quantity)} (${e(bundle.unit)})</th><th scope="col">Year</th></tr></thead>
<tbody>${bundle.series.map(row => `<tr><td>${e(row.x)}</td><td>${e(row.value)}</td><td>${e(row.year)}</td></tr>`).join('')}</tbody>
</table></div>
</section>`;
}

async function expandCharts(html, bundles) {
  if (!/<data-chart\b/i.test(html)) return html;
  const ids = new Set();
  const result = await posthtml([tree => tree.walk(node => {
    if (node.tag !== 'data-chart') return node;
    const url = node.attrs && node.attrs.src;
    const bundle = bundles.get(url);
    if (!bundle) throw new Error('data-chart requires a registered local bundle');
    if (ids.has(bundle.id)) throw new Error('Duplicate chart on page');
    ids.add(bundle.id);
    return { tag: false, content: [renderChart(bundle)] };
  })]).process(html);
  return result.html;
}

module.exports = { validateCsv, loadChartBundles, renderChart, expandCharts };

if (require.main === module) {
  const bundles = loadChartBundles();
  console.log(`Validated ${bundles.size} chart bundle(s).`);
}
