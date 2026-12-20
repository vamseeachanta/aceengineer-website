#!/usr/bin/env node
/**
 * render-capabilities.js — render the capability registry into HTML for the website.
 *
 * build.js injects the cards into the capabilities index and renders a detail
 * document per dataset. Both the build and "Refresh to latest" use the same
 * table and chart markup.
 *
 * Data comes from the hydrated registry (C2): each table carries `data` (columns/rows/
 * total_rows) + `data_source` ('live' | 'snapshot' | 'unavailable').
 */

const {
  escapeHtml, hfDatasetUrl, formatCell, humanizeColumn, orderColumns, pickKeys, tableHtml, chartHtml,
  renderBarChart, renderLineChart, MAX_TABLE_ROWS,
} = require('../assets/js/capabilities-refresh');

// Canonical origin — vercel.json 301s the apex to www, so self-referencing URLs
// (og:url, JSON-LD) must already be on www. Kept in sync with build.js SITE_ORIGIN.
const SITE_ORIGIN = 'https://www.aceengineer.com';

const DOMAIN_LABELS = {
  worldenergy: 'World Energy',
  digitalmodel: 'Digital Model',
};

function domainBadge(cap) {
  const label = DOMAIN_LABELS[cap.domain] || cap.domain;
  return `<span class="tier-flag capability-domain" data-domain="${escapeHtml(cap.domain)}">${escapeHtml(label)}</span>`;
}

// Per-table row counts for the little stat strip, e.g. [{count: 10, label: 'fields'}].
function tableStats(cap) {
  return (cap.tables || []).map(t => ({
    count: t.data && typeof t.data.total_rows === 'number' ? t.data.total_rows : null,
    label: t.label || t.config,
    truncated: !!(t.data && t.data.truncated),
  }));
}

// True when at least one table actually has data to show.
function hasData(cap) {
  return (cap.tables || []).some(t => t.data && Array.isArray(t.data.rows) && t.data.rows.length);
}

// Release-backed capabilities are pinned to an immutable release published by this site
// instead of live datasets-server tables (see validate-capabilities.js). They have no
// `tables`, so they must not be mistaken for "data pending publication".
function isReleaseBacked(cap) {
  return cap && cap.backing === 'release' && !!cap.release;
}

// Stat strip figures for a release-backed capability, declared in the registry.
function releaseStats(cap) {
  return ((cap.release && cap.release.stats) || [])
    .filter(s => s && typeof s.count === 'number')
    .map(s => ({ count: s.count, label: s.label, truncated: false }));
}

function renderStats(stats) {
  if (!stats.length) return '';
  const items = stats.map(s =>
    `<li><strong>${s.count.toLocaleString('en-US')}</strong> ${escapeHtml(s.label)}</li>`
  ).join('');
  return `<ul class="list-inline capability-stats">${items}</ul>`;
}

function renderStatStrip(cap) {
  return renderStats(tableStats(cap).filter(s => s.count != null));
}

function experienceLinks(cap) {
  return (cap.experiences || []).map(x =>
    `<a class="link-quiet" href="${escapeHtml(x.url)}">${escapeHtml(x.label)} →</a>`
  ).join('');
}

function renderCard(cap) {
  const released = isReleaseBacked(cap);
  const pending = !released && (cap.status === 'pending' || !hasData(cap));
  let body;
  let actions;
  if (pending) {
    body = '<p class="capability-warning">— data pending publication</p>';
    actions = `<a class="link-quiet" href="${escapeHtml(cap.provenance_url)}">Follow progress →</a>`;
  } else {
    body = (released ? renderStats(releaseStats(cap)) : renderStatStrip(cap)) +
      `<p class="text-muted">${escapeHtml(cap.data_limits)}</p>`;

    // A release links to its public hub and cites the pinned digest. Its upstream dataset is private.
    actions = (released ? '' : experienceLinks(cap)) +
      `<a class="link-quiet" href="${escapeHtml(detailHref(cap))}">View capability →</a>` +
      (released
        ? `<span>Immutable release <code>${escapeHtml(String(cap.release.digest).slice(0, 12))}</code></span>`
        : `<a href="${escapeHtml(hfDatasetUrl(cap.hf_dataset))}" rel="noopener">Dataset on Hugging Face ↗</a>`);
  }

  return `<article class="capability-card">
    <div>${domainBadge(cap)}</div>
    <h3>${escapeHtml(cap.title)}</h3>
    <p>${escapeHtml(cap.summary)}</p>
    ${body}
    <div class="capability-actions">${actions}</div>
  </article>`;
}

// Cross-navigation between the surfaced capabilities, including release hubs.
function renderCapabilityNav(cap, siblings = []) {
  const pages = siblings.filter(s => s && s.id);
  if (!pages.length) return '<a href="/capabilities/">← All capabilities</a>';
  const items = pages.map(s =>
    `<li><a href="${escapeHtml(detailHref(s))}"${s.id === cap.id ? ' aria-current="page"' : ''}>` +
    `${escapeHtml(s.title || s.id)}</a></li>`
  ).join('');
  return `<nav class="capability-nav" aria-label="Capabilities">
    <a class="link-quiet" href="/capabilities/">All capabilities</a>
    <ul>${items}</ul>
  </nav>`;
}

// What the reader is actually looking at. These pages are baked at build time and then
// optionally re-fetched client-side via "Refresh to latest", so — unlike the immutable
// sloshing release — the honest claim is a dated snapshot, not a pinned digest. Says
// which mode the build got its rows from, so a stale or degraded render is visible
// rather than silently indistinguishable from a live one.
function dataSourceMode(cap) {
  const sources = (cap.tables || []).map(t => t.data_source).filter(Boolean);
  if (!sources.length) return null;
  if (sources.some(s => s === 'unavailable')) return 'unavailable';
  if (sources.every(s => s === 'live')) return 'live';
  return 'snapshot';
}

function renderSnapshotStamp(cap, renderedAt) {
  const mode = dataSourceMode(cap);
  if (!mode) return '';
  const when = renderedAt ? ` on ${escapeHtml(renderedAt)}` : '';
  const text = {
    live: `Rendered from a live datasets-server fetch${when}.`,
    snapshot: `Rendered from a cached snapshot${when}. The upstream dataset may have changed.`,
    unavailable: `The dataset could not be reached at build time${when}. Figures may be incomplete.`,
  }[mode];
  const tone = mode === 'unavailable' ? 'capability-warning' : 'text-muted';
  const refresh = hasData(cap) ? ' Use “Refresh to latest” for current data.' : '';
  return `<p class="${tone}"><strong>Snapshot:</strong> ${text}${refresh}</p>`;
}

function detailFileName(cap) {
  return `${cap.id}.html`;
}

// Absolute, root-relative link to a capability's detail page — works whether the card
// is rendered on the homepage (root) or on /capabilities/. Release-backed capabilities
// have no generated detail page; their hub on this site is the canonical destination.
function detailHref(cap) {
  if (isReleaseBacked(cap)) return cap.release.hub_url;
  return `/capabilities/${cap.id}.html`;
}

// Adapt hydrated registry tables to the same renderer used after a live refresh.
function orderedColumns(table) {
  return orderColumns(table.data?.columns || [], table.highlight_columns);
}

function pickChartKeys(table) {
  return pickKeys(table.data?.columns || [], table.highlight_columns);
}

function renderTable(table, dataset) {
  return tableHtml(table.data || {}, table.highlight_columns, dataset);
}

function renderChartFor(table) {
  return chartHtml(table.viz, table.data || {}, table.highlight_columns);
}

function relatedStandards(cap, standards = []) {
  const links = standards.filter(s => cap.related_standards?.includes(s.slug))
    .map(s => `<a class="domain-chip" href="/standards/${escapeHtml(s.slug)}.html">${escapeHtml(s.code)}</a>`);
  if (!links.length) return '';
  return `<section class="capability-standards text-center">
    <h2 class="section-title">Related standards</h2>
    ${links.join(' ')}
  </section>`;
}

// The inner body of a capability detail page (no chrome).
function capabilityDetailBody(cap, siblings = [], options = {}) {
  const tables = (cap.tables || []).map(t => {
    const chart = renderChartFor(t);
    // Data attributes let the optional client-side "Refresh to latest" (C6,
    // assets/js/capabilities-refresh.js) re-fetch this exact table and re-render into
    // [data-cap-render]. Inert without JS — the baked chart+table below is the default.
    const attrs =
      ` data-cap-table data-hf-dataset="${escapeHtml(cap.hf_dataset)}" data-hf-config="${escapeHtml(t.config)}"` +
      ` data-hf-split="train" data-viz="${escapeHtml(t.viz)}"` +
      ` data-highlight="${escapeHtml(JSON.stringify(t.highlight_columns || []))}"`;
    return (
      `<section${attrs}>` +
      `<h2 class="section-label">${escapeHtml(t.label || t.config)}</h2>` +
      `<div data-cap-render>` + chart + renderTable(t, cap.hf_dataset) + `</div>` +
      `</section>`
    );
  }).join('\n');

  const refresh = hasData(cap)
    ? `<div class="hero-cta">
        <button type="button" class="btn btn-primary btn-lg" data-refresh-capabilities>Refresh to latest</button>
        <span data-refresh-status role="status" aria-live="polite"></span>
      </div>`
    : '';

  const provenance = `<div class="callout">
    <p><strong>Source:</strong>
      <a href="${escapeHtml(hfDatasetUrl(cap.hf_dataset))}" rel="noopener">${escapeHtml(cap.hf_dataset)}</a> on Hugging Face
      ${cap.provenance_url ? ` · <a href="${escapeHtml(cap.provenance_url)}" rel="noopener">pipeline</a>` : ''}</p>
    ${renderSnapshotStamp(cap, options.renderedAt)}
    ${cap.data_limits ? `<p><strong>Data limits:</strong> ${escapeHtml(cap.data_limits)}</p>` : ''}
  </div>`;

  const title = escapeHtml(cap.title);
  const experiences = experienceLinks(cap);
  return `<section class="hero-section hero-detail">
    <div class="container"><div class="row"><div class="col-md-9 col-md-offset-1">
      <nav class="section-eyebrow" aria-label="Breadcrumb"><a href="/capabilities/">Capabilities</a> › ${title}</nav>
      <h1 class="hero-title">${title}</h1>
      <p>${domainBadge(cap)}</p>
      <p class="hero-subtitle">${escapeHtml(cap.summary)}</p>
      ${refresh}
    </div></div></div>
  </section>
  <div class="capability-data">
    <div class="container"><div class="row"><div class="col-md-10 col-md-offset-1">
      ${experiences ? `<div class="capability-actions">${experiences}</div>` : ''}
      <div data-capability-detail>${tables}</div>
      ${provenance}
      ${relatedStandards(cap, options.standards)}
      ${renderCapabilityNav(cap, siblings)}
    </div></div></div>
  </div>
  <section class="cta-section">
    <div class="container"><div class="row"><div class="col-md-8 col-md-offset-2 text-center">
      <h2>Discuss an engineering assessment</h2>
      <p>Contact AceEngineer to discuss inputs, assessment scope and project requirements.</p>
      <a href="/contact.html" class="btn btn-primary btn-lg">Contact AceEngineer</a>
    </div></div></div>
  </section>`;
}

// schema.org Dataset markup for a capability (#85).
//
// These pages exist to say "this result is backed by a public dataset you can go and
// check", which is exactly what Dataset expresses — so it is the highest-value
// structured data available here. Every field comes from the registry; nothing is
// invented. `data_limits` is carried into the description rather than dropped, because
// the coverage caveat is part of the claim, not a footnote to it.
function datasetJsonLd(cap) {
  const url = `${SITE_ORIGIN}/capabilities/${cap.id}.html`;
  const description = cap.data_limits
    ? `${collapse(cap.summary)} Coverage and limitations: ${collapse(cap.data_limits)}`
    : collapse(cap.summary);

  const variables = [...new Set((cap.tables || []).flatMap(t => t.highlight_columns || []))]
    .map(humanizeColumn);

  const doc = {
    '@context': 'https://schema.org',
    '@type': 'Dataset',
    name: cap.title,
    description,
    url,
    isAccessibleForFree: true,
    creator: { '@id': `${SITE_ORIGIN}/#organization` },
  };
  // A pending capability may be registered before its dataset is published. Declare a
  // download only once there are rows to show for it (#103).
  if (hasData(cap)) {
    doc.distribution = {
      '@type': 'DataDownload',
      encodingFormat: 'application/json',
      contentUrl: hfDatasetUrl(cap.hf_dataset),
    };
  }
  if (variables.length) doc.variableMeasured = variables;
  if (cap.provenance_url) doc.isBasedOn = cap.provenance_url;

  return `<script type="application/ld+json">\n${JSON.stringify(doc, null, 2)}\n</script>\n`;
}

// Collapse whitespace so YAML block scalars don't put newlines inside JSON-LD strings.
function collapse(s) {
  return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
}

// The common head supplies the canonical URL from the output path in build.js.
function capabilityDetailDocument(cap, siblings = [], options = {}) {
  const title = `${cap.title} — AceEngineer Capabilities`;
  return (
    `<!DOCTYPE html>\n<html lang="en">\n<head>\n` +
    `<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
    `<meta name="description" content="${escapeHtml(cap.summary)}">\n` +
    `<meta property="og:image" content="${SITE_ORIGIN}/assets/img/logo.png">\n` +
    `<meta property="og:title" content="${escapeHtml(title)}">\n` +
    `<meta property="og:description" content="${escapeHtml(cap.summary)}">\n` +
    `<meta property="og:type" content="website">\n` +
    `<meta property="og:url" content="${SITE_ORIGIN}/capabilities/${escapeHtml(cap.id)}.html">\n` +
    `<title>${escapeHtml(title)}</title>\n` +
    datasetJsonLd(cap) +
    `<include src="partials/head-common.html"></include>\n` +
    `</head>\n<body class="theme-page capability-detail">\n` +
    `<include src="partials/nav.html"></include>\n` +
    `<main id="main">\n` +
    capabilityDetailBody(cap, siblings, options) +
    `\n</main>\n` +
    `<include src="partials/footer.html"></include>\n` +
    `<script src="/assets/js/capabilities-refresh.js" defer></script>\n` +
    `</body>\n</html>\n`
  );
}

// Render the full grid. `registry` is the hydrated { version, capabilities: [...] }.
function renderCards(registry) {
  const caps = (registry && registry.capabilities || []).filter(c => c.status !== 'withheld');
  if (!caps.length) {
    return `<p class="text-muted">No capabilities published yet.</p>`;
  }
  const cards = caps.map(cap =>
    `<div class="col-xs-12 col-sm-6 col-md-4">${renderCard(cap)}</div>`
  ).join('\n');
  return `<div class="row capability-grid">\n${cards}\n</div>`;
}

module.exports = {
  escapeHtml, hfDatasetUrl, tableStats, hasData,
  renderStatStrip, renderCard, renderCards,
  detailFileName, detailHref, formatCell, humanizeColumn, orderedColumns, pickChartKeys,
  renderTable, renderBarChart, renderLineChart, renderChartFor,
  capabilityDetailBody, capabilityDetailDocument, renderCapabilityNav,
  isReleaseBacked, releaseStats, dataSourceMode, renderSnapshotStamp,
  datasetJsonLd,
  DOMAIN_LABELS, MAX_TABLE_ROWS, SITE_ORIGIN,
};
