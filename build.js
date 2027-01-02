const fs = require('fs');
const path = require('path');
const posthtml = require('posthtml');
const include = require('posthtml-include');
const expressions = require('posthtml-expressions');
const yaml = require('js-yaml');
const { PurgeCSS } = require('purgecss');
const CleanCSS = require('clean-css');
const { addCaseStudyBlocks } = require('./scripts/case-study-summary');
const { assertNewsletterSourcesReady } = require('./scripts/check-newsletter-deploy');
const hf = require('./scripts/hf-fetch');
const { COPIED_PAGES, copyDigitalmodelPages } = require('./scripts/copy-digitalmodel-pages');
const { renderCards, capabilityDetailDocument, detailFileName, detailHref, isReleaseBacked } = require('./scripts/render-capabilities');

const { loadSamples, validateSamples, sampleLocals, buildSamplePages } = require('./scripts/render-samples');
const { mainText, renderReportRows, validateReportTargets } = require('./scripts/agent-readable');
const { loadChartBundles, expandCharts } = require('./scripts/data-charts');
const articleParts = require('./scripts/article-parts');
const { addSocialMetadata } = require('./scripts/social-metadata');

const srcDir = './content';
const distDir = './dist';

// Canonical origin (#85). vercel.json 301s the apex to www, so every self-referencing
// URL the site emits — canonical, og:url, sitemap — must already be on www or the
// crawler takes a redirect hop to reach it.
const SITE_ORIGIN = 'https://www.aceengineer.com';

// Explicit unlisted paths shared by the sitemap and the reachability gate.
// Each must have a reason, carry noindex and stay out of internal navigation.
const SITEMAP_EXCLUDE = {
  'data/_article-parts/index.html': 'Synthetic article component tests (noindex)',
  'data/_example/index.html': 'component worked example — noindex',
  'deckhand.html': 'noindex redirect stub -> /mcp/',
  'deckhand-api.html': 'retired Deckhand page — noindex',
  'api-catalog.html': 'retired Deckhand page — noindex',
  '404.html': 'error page — not a destination',
  'newsletter/charts/hse-drilling/index.html': 'retired chart — noindex redirect to the current edition',
  'newsletter/charts/diffraction-heave/index.html': 'retired chart — noindex redirect to the current edition',
  'newsletter/charts/field-depth/index.html': 'retired chart — noindex redirect to the current edition',
  'newsletter/charts/completion-strata/index.html': 'retired chart — noindex redirect to the current edition',
  'reports/diffraction/analysis.html': 'noindex redirect stub -> diffraction index after source review',
  'reports/diffraction/comparison.html': 'noindex redirect stub -> diffraction index after source review',
  'reports/diffraction/aqwa-analysis.html': 'noindex redirect stub -> diffraction index',
  'reports/diffraction/orcawave-analysis.html': 'noindex redirect stub -> diffraction index',
  'reports/diffraction/orcawave-aqwa-comparison.html': 'noindex redirect stub -> diffraction index',
};

// Classes that only ever appear because JavaScript adds them at runtime, so PurgeCSS
// cannot see them in the markup it scans. Derived from the actual `classList` calls in
// assets/js — not guessed. Keep this list minimal: every entry is CSS that ships
// whether or not it is needed.
//
//   navbar-toggle.js toggles: collapse, collapsing, in
//   Bootstrap state classes applied by our own inline handlers: active, open, disabled
//
// The previous safelist matched essentially all of Bootstrap (/^nav/, /^btn/, /^col-/,
// /^text-/, deep: /navbar/ …), which is why the step logged "0% reduction" on every
// build while appearing to succeed (#86).
const PURGE_SAFELIST = [
  /^col-(xs|sm|md|lg)-\d+$/, /^col-(xs|sm|md|lg)-offset-\d+$/,
  /^collapse$/, /^collapsing$/, /^in$/,
  /^active$/, /^open$/, /^disabled$/,
  /^has-(error|warning|success|feedback)$/,
  /^sr-only(-focusable)?$/,
];

// Selectors the site cannot render without. A byte-size floor alone is not a
// correctness check — a purge can strip something essential and still hit its
// target — so the build asserts these survived.
const PURGE_REQUIRED = [
  '.container', '.row', '.navbar', '.navbar-toggle', '.collapse', '.btn',
  '.form-control', '.table', '.col-md-6', '.sr-only',
];

// Minimum reduction we expect from purging Bootstrap. Below this, something has
// re-broadened the safelist and dead CSS is shipping again.
const PURGE_MIN_REDUCTION = 0.30;

// CSS concatenated into styles.min.css, in cascade order. These are bundle INPUTS —
// they are never copied to dist/ individually (see copyAssets).
const BUNDLE_INPUTS = [
  'fonts.css', 'bootstrap-united.css', 'responsive.css',
  'marketing.css', 'components.css', 'theme.css',
];

// Turn a dist-relative path into the canonical absolute URL. Directory index pages
// canonicalise to the directory ("/blog/", not "/blog/index.html") so the site has
// one URL per page rather than two that serve identical bytes.
function canonicalUrlFor(relPath) {
  let p = String(relPath).split(path.sep).join('/');
  if (p.endsWith('index.html')) p = p.slice(0, -'index.html'.length);
  return `${SITE_ORIGIN}/${p}`;
}

// Rendered capability cards (C3, #51), computed once at build start from the hydrated
// registry and injected into every page as the `capabilitiesCards` template local.
let _capabilitiesCards = '';

// The hydrated registry (C2), captured at build start so the detail-page pass (C4)
// can reuse it without re-fetching.
let _hydratedRegistry = null;
let _sloshingRelease = null;
let _sampleLocals = { samplesPublished: false, sampleHomeRows: '' };
let _reportRows = '';
let _chartBundles = new Map();

// Validate the committed content-addressed sloshing release before rendering any
// report. This reuses the publication trust loop and never performs network I/O.
function validateSloshingRelease(repoRoot = path.resolve('.')) {
  const { validateCommittedRelease } = require('./scripts/refresh-sloshing-data');
  const result = validateCommittedRelease(repoRoot);
  return {
    digest: result.digest,
    assetPath: `assets/data/sloshing/${result.digest}`,
    files: ['manifest.json', ...result.manifest.tables.map(table => table.file)],
  };
}

// The deckhand_status live rows are made here, from the registry the server serves, the parity fixtures and the
// committed go-live dates, and checked against the served tools after they are written (issue #543). So the
// picture is always that of the release being built: a new tool needs no hand step, and a tool with no recorded
// date is shown as "date not recorded" without failing the build. No network I/O.
function buildDeckhandStatus(file) {
  const { writePicture } = require('./scripts/mcp/deckhand-picture');
  return writePicture(file);
}

// Load canonical firm-copy (brand/copy.yaml) — single source of truth (issue #9).
// Exposed to every page as the `copy` template object, e.g. {{ copy.firm_lede }}.
// Cached so each build only reads/parses once.
let _copyCache;
function loadCopy(copyFile = './brand/copy.yaml') {
  if (_copyCache === undefined) {
    _copyCache = fs.existsSync(copyFile)
      ? (yaml.load(fs.readFileSync(copyFile, 'utf8')) || {})
      : {};
  }
  return _copyCache;
}

// Load the public module-check count (assets/data/module-catalogue-summary.json) and
// add the catalogue date in words, e.g. "17 October 2026". Cached like loadCopy.
let _moduleSummaryCache;
function loadModuleSummary(file = './assets/data/module-catalogue-summary.json') {
  if (_moduleSummaryCache === undefined) {
    const summary = JSON.parse(fs.readFileSync(file, 'utf8'));
    const dateText = new Date(`${summary.date}T00:00:00Z`).toLocaleDateString('en-GB',
      { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    _moduleSummaryCache = { ...summary, dateText };
  }
  return _moduleSummaryCache;
}

// Load the capability registry (config/capabilities.yaml) — SSOT for the HF-backed
// capability pages (docs/capabilities-registry.md, epic workspace-hub#3485). Returns
// { version, capabilities: [...] } (or {} if absent). Cached like loadCopy. Consumed by
// the build-time HF fetch + render layer (aceengineer-website#50/#51/#52).
let _capabilitiesCache;
function loadCapabilities(registryFile = './config/capabilities.yaml') {
  if (_capabilitiesCache === undefined) {
    _capabilitiesCache = fs.existsSync(registryFile)
      ? (yaml.load(fs.readFileSync(registryFile, 'utf8')) || {})
      : {};
  }
  return _capabilitiesCache;
}

// Directory of committed HF snapshots (data/hf-cache/*.json), refreshed by
// `npm run refresh:hf`. Read by the build as the deterministic/offline data source.
const SNAPSHOT_DIR = './data/hf-cache';

// Load the registry and attach data to each capability's tables (C2, #50). Offline by
// default — reads committed snapshots so CI/local builds are deterministic and need no
// network. Set HF_FETCH=1 to fetch live at build time (Vercel production does this via
// the C5 deploy hook), with the snapshot as the outage fallback. Never throws.
async function loadHydratedCapabilities(opts = {}) {
  const registry = loadCapabilities(opts.registryFile);
  const live = opts.live !== undefined ? opts.live : process.env.HF_FETCH === '1';
  await hf.hydrateRegistry(registry, {
    snapshotDir: opts.snapshotDir || SNAPSHOT_DIR,
    live,
    logger: opts.logger || (msg => console.log(msg)),
  });
  return registry;
}

// Parse YAML front matter
function parseFrontMatter(content) {
  // Tolerate CRLF line endings and a missing trailing newline after the closing ---
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n([\s\S]*))?$/);
  if (match) {
    const locals = {};
    const body = match[2] || '';
    match[1].split(/\r?\n/).forEach(line => {
      const [key, ...valueParts] = line.split(':');
      if (key && valueParts.length) {
        locals[key.trim()] = valueParts.join(':').trim().replace(/^["']|["']$/g, '');
      }
    });
    return { locals, content: body };
  }
  return { locals: {}, content };
}

// Recursively get all HTML files
function getHtmlFiles(dir, files = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      getHtmlFiles(fullPath, files);
    } else if (entry.name.endsWith('.html') && !fullPath.split(path.sep).includes('partials')) {
      // Split on the platform separator: the old '/partials/' substring test never
      // matched on Windows, so partials were rendered as pages and the build failed.
      files.push(fullPath);
    }
  }
  return files;
}

// Ensure directory exists
function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// The qualified topic source is byte-pinned. Add the illustration only to the
// published page, using the existing three ladder items as link destinations.
function addOnePlaceFlowchart(content) {
  const ladder = /(<h2>The ladder<\/h2>\s*<ol>)([\s\S]*?)(<\/ol>)/;
  const match = content.match(ladder);
  if (!match || (match[2].match(/<li>/g) || []).length !== 3) {
    throw new Error('Expected three items under The ladder in the one-place-to-work topic');
  }
  let level = 0;
  const items = match[2].replace(/<li>/g, () => `<li id="ladder-${++level}">`);
  const figure = '<include src="partials/one-place-flowchart.html"></include>';
  const style = '<include src="partials/one-place-flowchart-style.html"></include>';
  return content.replace('</head>', `${style}\n</head>`)
    .replace(ladder, () => `${match[1]}${items}${match[3]}\n${figure}`);
}

let _mcpPageLocals = null;
function mcpPageLocals() {
  if (!_mcpPageLocals) {
    const catalog = require('./mcp-server/catalog');
    _mcpPageLocals = catalog.pageLocals(catalog.loadTools());
  }
  return _mcpPageLocals;
}

// Process a single HTML file
async function processFile(filePath) {
  const relativePath = path.relative(srcDir, filePath);
  const outputPath = path.join(distDir, relativePath);

  const rawContent = fs.readFileSync(filePath, 'utf8');
  const parsed = parseFrontMatter(rawContent);
  const locals = parsed.locals;
  // The approved newsletter source is byte-locked. Apply site chrome only to
  // its web edition, leaving the original and the inline email layout intact.
  if (relativePath === path.join('newsletter', 'issue-001-energy-street', 'index.html')) {
    parsed.content = parsed.content.replace('<body style=', '<body class="theme-page" style=');
  }
  const content = relativePath === path.join('newsletter', 'topics', 'one-place-to-work', 'index.html')
    ? addOnePlaceFlowchart(parsed.content)
    : addCaseStudyBlocks(parsed.content, relativePath);
  locals.metadataExcluded = relativePath.split(path.sep).join('/') in SITEMAP_EXCLUDE;

  // Default rootPath to empty string if not specified
  if (!locals.rootPath) {
    locals.rootPath = '';
  }

  // Expose canonical firm-copy to every page as `copy` (issue #9). Page-level
  // front matter still wins for any explicitly redefined key.
  if (locals.copy === undefined) {
    locals.copy = loadCopy();
  }

  if (locals.serviceIndex !== undefined) {
    locals.navSection ??= 'capabilities';
    const index = Number(locals.serviceIndex);
    locals.service = locals.copy.home.services[index];
    if (!locals.service) throw new Error('Unknown service index');
    locals.service = { problem: '', contents: '', codes: [], ...locals.service, ...locals.copy.service_details[index] };
  }

  // Expose the rendered capability cards (C3) to any page that wants them
  // (content/capabilities/index.html uses {{{ capabilitiesCards }}}).
  if (locals.capabilitiesCards === undefined) {
    locals.capabilitiesCards = _capabilitiesCards;
  }

  // Canonical URL (#85). Derived from the output path so it can't drift from where
  // the page actually lands. Pages that are duplicates of another URL (the report
  // redirect stubs) override it with `canonicalPath` in front matter.
  if (locals.canonicalUrl === undefined) {
    locals.canonicalUrl = canonicalUrlFor(locals.canonicalPath || relativePath);
  }
  // The /mcp/ page lists the MCP tools from their own modules (mcp-server/catalog.js).
  if (locals.mcp === undefined) {
    locals.mcp = mcpPageLocals();
  }
  if (locals.sloshingAssetPath === undefined && _sloshingRelease) {
    locals.sloshingAssetPath = _sloshingRelease.assetPath;
  }

  Object.assign(locals, _sampleLocals);
  locals.publicReportRows = _reportRows;
  const rendered = await renderHtml(content, locals);
  const html = await expandCharts(rendered, _chartBundles);

  ensureDir(path.dirname(outputPath));
  fs.writeFileSync(outputPath, html);
  console.log(`Built: ${relativePath}`);
}

// Apply after includes and expressions so conditional links and generated pages
// use the same rules. A section can be highlighted without telling a screen
// reader that its landing page is the current document. Local report navigation
// keeps its own activeNav slug.
function markNavigation({ canonicalUrl, navSection } = {}) {
  return tree => {
    if (!canonicalUrl?.startsWith(SITE_ORIGIN + '/')) return tree;
    const page = new URL(canonicalUrl).pathname.replace(/\/index\.html$/, '/');
    const section = navSection ?? page.split('/')[1];
    return tree.match({ tag: 'nav', attrs: { class: /\btheme-nav\b/ } }, nav => {
      tree.match.call(nav.content, { tag: 'a' }, link => {
        const target = new URL(link.attrs.href, canonicalUrl);
        const route = target.pathname.replace(/\/index\.html$/, '/');
        if (target.origin !== SITE_ORIGIN) return link;
        if (route === page) {
          link.attrs['aria-current'] = 'page';
        } else if (section && route === '/' + section + '/') {
          link.attrs.class = [link.attrs.class, 'is-section'].filter(Boolean).join(' ');
        }
        return link;
      });
      return nav;
    });
  };
}

// Run a raw HTML string through the same pipeline pages use: resolve <include>
// partials, then expand {{ }} expressions with `locals`. Shared by processFile and
// the generated capability detail pages (C4) so they get identical chrome.
async function renderHtml(content, locals) {
  // Process includes first, then expressions (so included content gets variables expanded)
  const result = await posthtml([
    include({ root: srcDir }),
    // Home and About share the public catalogue summary.
    expressions({ locals: { activeNav: '', samplesPublished: false, moduleSummary: loadModuleSummary(), ...locals } }),
    markNavigation(locals),
    articleParts,
  ]).process(content);
  return result.html;
}

// Generate one detail page per non-withheld capability at dist/capabilities/<id>.html
// (C4, #52). Pages live one level deep, so rootPath is '../' for the shared partials.
async function buildCapabilityDetailPages(registry) {
  const caps = (registry && registry.capabilities || []).filter(c => c.status !== 'withheld');
  // Release-backed capabilities have no generated detail page — their canonical
  // destination is an existing hub on this site (see render-capabilities detailHref).
  const generated = caps.filter(c => !isReleaseBacked(c));
  const { standards } = yaml.load(fs.readFileSync('./config/seo/standards.yaml', 'utf8'));
  const outDir = path.join(distDir, 'capabilities');
  ensureDir(outDir);
  const renderedAt = new Date().toISOString().slice(0, 10);
  for (const cap of generated) {
    const doc = capabilityDetailDocument(cap, caps, { renderedAt, standards });
    const html = await renderHtml(doc, {
      ..._sampleLocals,
      rootPath: '../',
      copy: loadCopy(),
      canonicalUrl: canonicalUrlFor(`capabilities/${detailFileName(cap)}`),
      metadataExcluded: false,
    });
    fs.writeFileSync(path.join(outDir, detailFileName(cap)), html);
    console.log(`Built: capabilities/${detailFileName(cap)}`);
  }
  return generated.length;
}

// Copy assets/ into dist/, minus the CSS that buildCSS() produces or consumes (#86).
//
// Skipped:
//   - BUNDLE_INPUTS — they are concatenated into styles.min.css; shipping them too was
//     ~124KB of dead weight no page references.
//   - styles.min.css — a stale committed build artifact (predates theme.css). It was
//     copied in and then overwritten by the bundle step, so the copy was pointless and
//     the stale file could ship if the bundle ever failed. Untracking it belongs with
//     the legacy-root cleanup (#88), which still needs it.
//
// Directly-referenced stylesheets (sloshing-browser.css, sloshing-reports.css) are NOT
// bundle inputs and must keep shipping — hence a skip list rather than "copy only the
// bundle".
const CSS_NOT_COPIED = new Set([...BUNDLE_INPUTS, 'styles.min.css']);

// Verify every vendored third-party blob that ships a `<file>.sha256` sidecar (#86).
//
// `assets/js/plotly-2.32.0.min.js` is 3.6MB of third-party code served from our own
// origin, and its `.sha256` sidecar existed for months with nothing reading it —
// integrity theatre. Now that the CSP no longer allows cdn.plot.ly, this copy is the
// only Plotly the site can load, so a corrupted or swapped file breaks every chart on
// 18 pages with no external fallback. Fail the build rather than ship it.
//
// Format is `sha256sum` output: "<hex>  <path>". Throws on mismatch, missing target,
// or a malformed sidecar — a check that silently passes when it can't run is worse
// than no check.
function verifyVendoredAssets(assetsDir = './assets') {
  if (!fs.existsSync(assetsDir)) return [];
  const crypto = require('crypto');
  const verified = [];

  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.sha256')) continue;

      const target = p.slice(0, -'.sha256'.length);
      const rel = path.relative(assetsDir, target).split(path.sep).join('/');
      if (!fs.existsSync(target)) {
        throw new Error(`vendored-asset integrity: ${rel}.sha256 exists but ${rel} does not`);
      }
      const expected = (fs.readFileSync(p, 'utf8').trim().split(/\s+/)[0] || '').toLowerCase();
      if (!/^[0-9a-f]{64}$/.test(expected)) {
        throw new Error(`vendored-asset integrity: ${rel}.sha256 is not a sha256 digest`);
      }
      const actual = crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex');
      if (actual !== expected) {
        throw new Error(
          `vendored-asset integrity: ${rel} does not match its .sha256\n` +
          `  expected ${expected}\n  actual   ${actual}`);
      }
      verified.push(rel);
    }
  };

  walk(assetsDir);
  return verified;
}

function copyAssets() {
  const assetsDir = './assets';
  const destDir = path.join(distDir, 'assets');
  if (!fs.existsSync(assetsDir)) return;

  let skipped = 0;
  fs.cpSync(assetsDir, destDir, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(assetsDir, src).split(path.sep).join('/');
      if (rel === 'drafts' || rel.startsWith('drafts/')) return false;
      if (rel.startsWith('css/') && CSS_NOT_COPIED.has(path.basename(src))) {
        skipped++;
        return false;
      }
      return true;
    },
  });
  console.log(`Copied: assets/ (${skipped} bundled/stale CSS files not copied)`);
}

// Can this checkout answer "when did this file last change?" — i.e. is it a git repo
// with full history? On a shallow clone `git log -- <path>` only sees the commits in
// the shallow window, so files touched by the tip get a date and everything else gets
// nothing. That yields a sitemap where a handful of pages carry a lastmod and the rest
// don't, which reads to a crawler as "only these changed" — worse than omitting the
// field entirely. CI checks out with fetch-depth: 0; Vercel's clone depth is not ours
// to control, so this is detected rather than assumed.
function gitHistoryAvailable() {
  try {
    const { execFileSync } = require('child_process');
    const run = args => execFileSync('git', args,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    run(['rev-parse', '--git-dir']);
    return run(['rev-parse', '--is-shallow-repository']) !== 'true';
  } catch {
    return false;
  }
}

// Last commit date for a source file, as YYYY-MM-DD. Used for sitemap <lastmod> so the
// date reflects when the page actually changed rather than when the site was rebuilt —
// a build-time stamp would tell crawlers every page changed on every deploy. Returns
// null when the file has no history reachable from this checkout.
function gitLastModified(sourceFile) {
  if (!sourceFile) return null;
  try {
    const { execFileSync } = require('child_process');
    const out = execFileSync('git', ['log', '-1', '--format=%cs', '--', sourceFile],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : null;
  } catch {
    return null;
  }
}

// Every built page, dist-relative, sorted — the input to the sitemap.
function builtPages(dir = distDir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) builtPages(p, base, out);
    else if (e.name.endsWith('.html')) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

// Source for lastmod: direct content first, otherwise the generated page's own
// template or registry. Shared dependencies are not included in this date.
function sourceFileFor(relPath, sourceDir = srcDir) {
  const direct = path.join(sourceDir, relPath);
  if (fs.existsSync(direct)) return direct;
  if (['capabilities/dc-drilldown.html', 'capabilities/dc-qaqc-hub.html'].includes(relPath)) {
    return path.join('scripts', 'templates', path.basename(relPath));
  }
  if (relPath.startsWith('samples/')) return './config/samples.yaml';
  if (relPath.startsWith('capabilities/')) return './config/capabilities.yaml';
  return null;
}

// Generate sitemap.xml from the build output (#85).
//
// Replaces the hand-maintained file, which had drifted badly: it listed /samples/
// (not built) and omitted 13 built pages including every capability page, so
// everything shipped since the capability work was invisible to search. Deriving it
// from dist/ means a new page is listed the moment it builds.
function writeSitemap(destDirArg = distDir, options = {}) {
  const pages = builtPages(destDirArg).filter(p => !(p in SITEMAP_EXCLUDE));
  // All-or-nothing on lastmod: a partial set is a misleading signal (see
  // gitHistoryAvailable). <lastmod> is optional in the sitemap protocol, so omitting it
  // everywhere is valid; emitting it for an arbitrary subset is not honest.
  const datesAvailable = options.historyAvailable ?? gitHistoryAvailable();
  if (!datesAvailable) {
    console.warn('sitemap: shallow or non-git checkout — omitting <lastmod> (all-or-nothing)');
  }
  const entries = pages.map(p => {
    // Protocol 0.9, XML tag definitions / lastmod permits the W3C complete date
    // YYYY-MM-DD. Git's %cs is the committer date in that short form.
    // https://www.sitemaps.org/protocol.html#lastmoddef
    const lastmod = datesAvailable
      ? (options.dateForSource || gitLastModified)(sourceFileFor(p, options.sourceDir)) : null;
    return [
      '  <url>',
      `    <loc>${canonicalUrlFor(p)}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      '  </url>',
    ].join('\n');
  });
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- Generated by build.js from dist/ — do not edit by hand (#85). -->',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(destDirArg, 'sitemap.xml'), xml);
  const skipped = Object.keys(SITEMAP_EXCLUDE).length;
  const dated = datesAvailable ? ' with lastmod' : ' without lastmod';
  console.log(`Generated: sitemap.xml — ${pages.length} URLs (${skipped} excluded)${dated}`);
  return pages;
}

// Copy robots.txt from repo root into dist/ so Vercel serves it
// (same root cause as sitemap.xml — source file was never reaching dist/)
function copyRobotsTxt(srcFile = './robots.txt', destDirArg = distDir) {
  const dest = path.join(destDirArg, 'robots.txt');
  if (fs.existsSync(srcFile)) {
    fs.copyFileSync(srcFile, dest);
    console.log('Copied: robots.txt');
  } else {
    console.warn('robots.txt not found at repo root; skipping');
  }
}

// Read decoded head metadata through the same HTML parser used by the build.
function readBuiltPageMetadata(html, relPath) {
  const tree = posthtml().process(html, {
    sync: true, decodeEntities: true, lowerCaseTags: true, lowerCaseAttributeNames: true,
  }).tree;
  const metadata = { title: '', description: '' };
  function visit(nodes, inHead = false) {
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const head = inHead || node.tag === 'head';
      if (head && node.tag === 'title') metadata.title = (node.content || []).join('');
      if (head && node.tag === 'meta' && node.attrs?.name === 'description') {
        metadata.description = node.attrs.content || '';
      }
      if (node.content) visit(node.content, head);
    }
  }
  visit(tree);
  for (const key of Object.keys(metadata)) metadata[key] = metadata[key].replace(/\s+/g, ' ').trim();
  if (!metadata.title || (!metadata.description && !COPIED_PAGES.includes(relPath))) throw new Error(`llms.txt: missing title or description in ${relPath}`);
  return metadata;
}

const PERCENTAGE_PATTERN = /\d[\d,.]*\s*(?:%|percent\b)/i;
const CURRENCY_SYMBOL_PATTERN = /[$€£¥₹]\s*\d/i;
const CURRENCY_WORD_PATTERN = /\d[\d,.]*\s*(?:(?:thousand|million|billion|trillion)\s+)?(?:dollars?|euros?|pounds?|yen|rupees?|USD|EUR|GBP|CAD|AUD|JPY|INR|CHF|CNY|RMB)\b/i;
const CURRENCY_CODE_PATTERN = /\b(?:USD|EUR|GBP|CAD|AUD|JPY|INR|CHF|CNY|RMB)\s*\d/i;
const PAGE_DESCRIPTION_PATTERNS = [
  PERCENTAGE_PATTERN, CURRENCY_SYMBOL_PATTERN, CURRENCY_WORD_PATTERN, CURRENCY_CODE_PATTERN,
];

function formatLlmsPageLine(title, url, description) {
  const link = `- [${title}](${url})`;
  if (!description) return link;
  return PAGE_DESCRIPTION_PATTERNS.some(pattern => pattern.test(description))
    ? link : `${link}: ${description}`;
}

// Proposal: "The /llms.txt file", https://llmstxt.org/ — headings and Markdown links.
function writeLlmsTxt(destDirArg = distDir, registry = loadCapabilities()) {
  const copy = loadCopy();
  const pages = builtPages(destDirArg).filter(page => !(page in SITEMAP_EXCLUDE));
  const metadata = new Map(pages.map(page => [page,
    readBuiltPageMetadata(fs.readFileSync(path.join(destDirArg, page), 'utf8'), page)]));
  if ([...metadata.values()].some(({ description }) =>
    copy.forbidden_phrases.some(phrase => description.toLowerCase().includes(phrase.toLowerCase())))) {
    throw new Error('llms.txt contains a forbidden phrase');
  }
  const lines = [`# ${copy.names.firm}`, '', `> ${metadata.get('index.html').description}`, '', '## Capabilities', ''];
  for (const cap of (registry.capabilities || []).filter(cap => cap.status !== 'withheld')) {
    const title = `${cap.title}${cap.status === 'pending' ? ' (pending)' : ''}`;
    const summary = String(cap.summary).replace(/\s+/g, ' ').trim();
    lines.push(`- [${title}](${new URL(detailHref(cap), SITE_ORIGIN).href}): ${summary}`);
  }
  const groups = new Map();
  const company = [];
  for (const page of pages) {
    const { title, description } = metadata.get(page);
    const line = formatLlmsPageLine(title, canonicalUrlFor(page), description);
    if (!page.includes('/')) { company.push(line); continue; }
    const directory = page.split('/')[0];
    if (!groups.has(directory)) groups.set(directory, []);
    groups.get(directory).push(line);
  }
  for (const [directory, entries] of groups) {
    const section = directory.split('-').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
    lines.push('', `## ${section}`, '', ...entries);
  }
  lines.push('', '## Company', '', ...company, '');
  const text = lines.join('\n');
  if (copy.forbidden_phrases.some(phrase => text.toLowerCase().includes(phrase.toLowerCase()))) {
    throw new Error('llms.txt contains a forbidden phrase');
  }
  fs.writeFileSync(path.join(destDirArg, 'llms.txt'), text, 'utf8');
  console.log(`Generated: llms.txt — ${pages.length} pages`);
  return pages;
}

// Full text is a local companion to the llms.txt proposal, not a new protocol.
// Reuse the sitemap's page set and metadata rather than maintaining another list.
function writeLlmsFullTxt(destDirArg = distDir) {
  const pages = builtPages(destDirArg).filter(page => !(page in SITEMAP_EXCLUDE));
  const sections = pages.map(page => {
    const html = fs.readFileSync(path.join(destDirArg, page), 'utf8');
    const { title, description } = readBuiltPageMetadata(html, page);
    // Copied digitalmodel pages are published byte for byte and have no <main>
    // element; their whole body is the page content.
    const source = COPIED_PAGES.includes(page) ? html.replace(/<body\b/i, '<body role="main"') : html;
    const describe = description ? `\nDescription: ${description}` : '';
    return `## ${title}\n\nURL: ${canonicalUrlFor(page)}${describe}\n\n${mainText(source)}`;
  });
  const text = ['# Site page text',
    '> Static main content from the indexed pages. Follow each URL for interactive results and source references.',
    ...sections, ''].join('\n\n');
  fs.writeFileSync(path.join(destDirArg, 'llms-full.txt'), text, 'utf8');
  console.log(`Generated: llms-full.txt — ${pages.length} pages`);
  return pages;
}

// Main build function
async function build() {
  console.log('Building site...\n');

  assertNewsletterSourcesReady(srcDir, process.env.NEWSLETTER_DEPLOY_CHECK);
  const reports = JSON.parse(fs.readFileSync('./config/public-reports.json', 'utf8')).reports;
  _reportRows = renderReportRows(reports);
  // Fail before rendering if provenance is absent or paired CSV values differ.
  _chartBundles = loadChartBundles();
  buildDeckhandStatus();

  const samples = validateSamples(loadSamples(), { assetsRoot: './assets' });
  _sampleLocals = sampleLocals(samples, loadCopy());

  // Clean dist directory
  if (fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true });
  }
  fs.mkdirSync(distDir);

  // The two report pages must never build against an absent, partial, or mixed
  // release. Read and validate the pointer once so every page receives the same
  // immutable path.
  _sloshingRelease = validateSloshingRelease(path.resolve('.'));

  // Hydrate the capability registry (C2) and render its cards (C3) before processing
  // pages, so content/capabilities/index.html can inject them. Never fails the build.
  try {
    const reg = await loadHydratedCapabilities();
    _hydratedRegistry = reg;
    _capabilitiesCards = renderCards(reg);
    const tables = (reg.capabilities || []).flatMap(c => c.tables || []);
    const bySource = tables.reduce((a, t) => { a[t.data_source] = (a[t.data_source] || 0) + 1; return a; }, {});
    console.log(`Capabilities: ${(reg.capabilities || []).length} registered · ${tables.length} tables · sources ${JSON.stringify(bySource)}`);
  } catch (err) {
    _capabilitiesCards = '';
    console.warn(`Capabilities render skipped: ${err.message}`);
  }

  // Render site templates; standalone copies bypass template parsing.
  const files = getHtmlFiles(srcDir).filter(file =>
    !path.relative(srcDir, file).startsWith(`digitalmodel${path.sep}`));
  for (const file of files) {
    await processFile(file);
  }

  // Generate per-capability detail pages (C4) from the hydrated registry.
  if (_hydratedRegistry) {
    try {
      const n = await buildCapabilityDetailPages(_hydratedRegistry);
      console.log(`Capability detail pages: ${n}`);
    } catch (err) {
      console.warn(`Capability detail pages skipped: ${err.message}`);
    }
  }

  // Interactive drill-down page (Field ▸ Block ▸ Bore) from the HF snapshot.
  try {
    const { buildDrilldown, buildHub } = require('./scripts/build-drilldown');
    const res = buildDrilldown(distDir);
    if (res) console.log(`Built: capabilities/dc-drilldown.html · ${res.bores} bores`);
    else console.warn('Drill-down skipped: template or snapshot missing');
    const hub = buildHub(distDir);
    if (hub) console.log(`Built: ${hub}`);
  } catch (err) {
    if (err.code === 'ENOENT' && String(err.path).endsWith('organization-jsonld.html')) throw err;
    console.warn(`Drill-down skipped: ${err.message}`);
  }

  await buildSamplePages(samples, { distDir, assetsRoot: './assets', renderHtml });

  // Copy assets — integrity-check vendored blobs before they reach dist/
  const verified = verifyVendoredAssets();
  console.log(`Verified: ${verified.length} vendored asset(s) against .sha256 — ${verified.join(', ') || 'none'}`);
  copyAssets();
  copyDigitalmodelPages(distDir);
  const logoPath = 'assets/img/logo.png';
  const defaultImage = fs.existsSync(path.join(distDir, logoPath)) ? `${SITE_ORIGIN}/${logoPath}` : null;
  for (const page of builtPages().filter(page => !(page in SITEMAP_EXCLUDE))) {
    const file = path.join(distDir, page);
    const html = fs.readFileSync(file, 'utf8');
    const updated = addSocialMetadata(html, defaultImage);
    if (updated !== html) fs.writeFileSync(file, updated);
  }
  fs.mkdirSync(path.join(distDir, 'newsletter'), { recursive: true });
  fs.copyFileSync('content/newsletter/feed.xml', path.join(distDir, 'newsletter/feed.xml'));
  validateReportTargets(reports, distDir, SITEMAP_EXCLUDE);
  writeSitemap();
  copyRobotsTxt();
  writeLlmsTxt();
  writeLlmsFullTxt();

  console.log(`\nBuild complete! ${files.length} pages built.`);
}

// PurgeCSS - strip unused Bootstrap CSS
// Build dist/assets/css/styles.min.css: purge Bootstrap against the built HTML, then
// concatenate and minify — all reading from ./assets/css (source), never from dist/.
//
// The previous order was copy → purge-in-place → bundle-from-dist, which meant the
// bundle silently depended on the copy step having run and on files existing in dist/;
// a missing input produced a smaller bundle and a successful exit.
async function buildCSS() {
  const srcCssDir = './assets/css';
  const distCssDir = path.join(distDir, 'assets/css');
  ensureDir(distCssDir);

  console.log('\nBuilding CSS...');

  const pieces = [];
  let totalOriginal = 0;

  for (const file of BUNDLE_INPUTS) {
    const srcPath = path.join(srcCssDir, file);
    if (!fs.existsSync(srcPath)) {
      throw new Error(`CSS bundle input missing: ${srcPath}`);
    }
    let css = fs.readFileSync(srcPath, 'utf8');
    totalOriginal += Buffer.byteLength(css, 'utf8');

    if (file === 'bootstrap-united.css') {
      const before = Buffer.byteLength(css, 'utf8');
      const [result] = await new PurgeCSS().purge({
        // Scan the built HTML plus the JS that ships with it — dist/assets/js is where
        // runtime class names live.
        content: [`${distDir}/**/*.html`, `${distDir}/assets/js/*.js`],
        css: [{ raw: css, extension: 'css' }],
        safelist: { standard: PURGE_SAFELIST },
      });
      css = result.css;
      const after = Buffer.byteLength(css, 'utf8');
      const reduction = 1 - after / before;
      console.log(`  PurgeCSS: ${(before / 1024).toFixed(1)}KB → ${(after / 1024).toFixed(1)}KB (${(reduction * 100).toFixed(0)}% reduction)`);

      if (reduction < PURGE_MIN_REDUCTION) {
        throw new Error(
          `PurgeCSS reduction ${(reduction * 100).toFixed(0)}% is below the ${(PURGE_MIN_REDUCTION * 100)}% floor — ` +
          `the safelist has probably re-broadened and dead CSS is shipping again (#86).`
        );
      }
      const stripped = PURGE_REQUIRED.filter(sel => !css.includes(sel));
      if (stripped.length) {
        throw new Error(`PurgeCSS stripped required selectors: ${stripped.join(', ')}`);
      }
    }

    pieces.push(css);
  }

  const output = new CleanCSS({ level: 2, compatibility: 'ie9' }).minify(pieces.join('\n'));
  if (output.errors.length) {
    throw new Error(`CSS minification failed: ${output.errors.join('; ')}`);
  }

  fs.writeFileSync(path.join(distCssDir, 'styles.min.css'), output.styles);
  const minified = Buffer.byteLength(output.styles, 'utf8');
  console.log(`  Bundle: ${(totalOriginal / 1024).toFixed(1)}KB → ${(minified / 1024).toFixed(1)}KB (${((1 - minified / totalOriginal) * 100).toFixed(0)}% reduction)`);
}

// Only run build when executed directly (not when required for testing)
if (require.main === module) {
  build()
    .then(() => buildCSS())
    .catch(err => {
      console.error('Build failed:', err);
      process.exit(1);
    });
}

module.exports = { writeLlmsFullTxt, formatLlmsPageLine, PAGE_DESCRIPTION_PATTERNS, renderHtml, processFile, buildCapabilityDetailPages, sourceFileFor, loadSamples, validateSamples, sampleLocals, buildSamplePages, parseFrontMatter, getHtmlFiles, ensureDir, copyRobotsTxt, writeLlmsTxt, loadCopy, loadCapabilities, loadHydratedCapabilities, validateSloshingRelease, buildDeckhandStatus, writeSitemap, builtPages, buildCSS, copyAssets, verifyVendoredAssets, BUNDLE_INPUTS, CSS_NOT_COPIED, PURGE_SAFELIST, PURGE_REQUIRED, PURGE_MIN_REDUCTION, canonicalUrlFor, gitLastModified, gitHistoryAvailable, SITE_ORIGIN, SITEMAP_EXCLUDE };
