/** @jest-environment ./tests/setup/page-environment.js */
/* global JSDOM -- supplied by the page environment */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { hiddenElements } = require('../setup/hidden-elements');
const yaml = require('js-yaml');
const { builtPages, SITEMAP_EXCLUDE, PAGE_DESCRIPTION_PATTERNS } = require('../../build');
const { COPIED_PAGES } = require('../../scripts/copy-digitalmodel-pages');
const { buildDrilldown, buildHub } = require('../../scripts/build-drilldown');

const distDir = path.join(__dirname, '..', '..', 'dist');
if (!fs.existsSync(distDir)) throw new Error('dist/ is absent; run npm run build first');
const pages = builtPages(distDir);
const documents = new Map(pages.map(page => [page,
  new JSDOM(fs.readFileSync(path.join(distDir, page), 'utf8')).window.document]));
const destinations = pages.filter(page => !(page in SITEMAP_EXCLUDE));
// Standalone technical copies retain their published markup. Shared site
// metadata remains mandatory for every existing destination.
const siteDestinations = destinations.filter(page => !COPIED_PAGES.includes(page));
const exemptions = {};
const brandContract = fs.readFileSync(path.join(__dirname, '../../brand/BRAND.md'), 'utf8');
const legalName = brandContract.match(/Legal\/contractual entity[^:\n]*:\s*\*\*([^*\n]+)\*\*/)[1];

// Issue #167 (2026): audit the same built files independently of build helpers.
// Python uses its standard library; uv selects the interpreter consistently.
// Keep this block separate from the existing page-specific assertions.
describe('site-wide SEO audit contract', () => {
  let auditReport;
  beforeAll(() => {
    const folder = fs.mkdtempSync(path.join(process.env.TEST_TEMP_DIR || require('os').tmpdir(), 'seo-audit-'));
    const output = path.join(folder, 'audit.json');
    const result = spawnSync(process.env.UV_BIN || 'uv', [
      'run', '--no-project', 'python', 'scripts/seo/audit.py',
      '--built-root', distDir, '--output', output,
    ], { cwd: path.join(__dirname, '../..'), stdio: 'inherit', windowsHide: true });
    if (result.error || result.status !== 0) {
      throw new Error('SEO audit could not start; ensure uv and Python are available.');
    }
    auditReport = JSON.parse(fs.readFileSync(output, 'utf8'));
  });

  test('all built files have metadata rows and matching content digests', () => {
    const { createHash } = require('crypto');
    expect(auditReport.pages.map(row => row.page)).toEqual(pages);
    for (const page of pages) {
      const digest = createHash('sha256').update(fs.readFileSync(path.join(distDir, page))).digest('hex');
      expect(auditReport.inputs.html_sha256[page]).toBe(digest);
    }
  });

  test('metadata deviations match only reasoned exact allow-list entries', () => {
    expect(auditReport.unapproved).toEqual([]);
    expect(auditReport.stale_allowlist).toEqual([]);
    expect(auditReport.status).toBe('PASS');
  });

  test('every row exposes the requested metadata and explicit evaluation limits', () => {
    for (const row of auditReport.pages) {
      for (const key of ['title', 'description', 'canonical', 'og:title', 'og:description',
        'og:image', 'twitter:card', 'json_ld_types', 'robots']) expect(Array.isArray(row[key])).toBe(true);
      expect(Number.isInteger(row.h1_count)).toBe(true);
      expect(typeof row.in_sitemap).toBe('boolean');
    }
    expect(auditReport.not_evaluated).toEqual(expect.arrayContaining([
      expect.objectContaining({ rule: 'title-length' }),
      expect.objectContaining({ rule: 'description-length' }),
    ]));
  });
});

function addressPropertyHits(doc) {
  const hits = [];
  const prohibited = ['streetAddress', 'postalCode'];
  function visit(value) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) {
        if (prohibited.includes(key)) hits.push(key);
        visit(value[key]);
      }
    }
  }
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    visit(JSON.parse(script.textContent));
  }
  for (const node of doc.querySelectorAll('[itemprop]')) {
    for (const key of node.getAttribute('itemprop').split(/\s+/)) {
      if (prohibited.includes(key)) hits.push(key);
    }
  }
  return hits;
}

test('every built page omits the two address properties', () => {
  for (const page of pages) {
    const hits = addressPropertyHits(documents.get(page));
    expect({ page, hits }).toEqual({ page, hits: [] });
  }
});

test('address property scan rejects nested JSON-LD and microdata fixtures', () => {
  const folder = fs.mkdtempSync(path.join(process.env.TEST_TEMP_DIR || require('os').tmpdir(), 'address-properties-'));
  try {
    const file = path.join(folder, 'fixture.html');
    fs.writeFileSync(file, '<html><head><script type="application/ld+json">{"@graph":[{"address":{"streetAddress":"synthetic","postalCode":"synthetic"}}]}</script></head><body><span itemprop="streetAddress postalCode">synthetic</span></body></html>');
    const doc = new JSDOM(fs.readFileSync(file, 'utf8')).window.document;
    expect(addressPropertyHits(doc)).toEqual([
      'streetAddress', 'postalCode', 'streetAddress', 'postalCode',
    ]);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});

function nodesFor(page) {
  const nodes = [];
  function visit(value) {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') {
      nodes.push(value);
      Object.values(value).forEach(visit);
    }
  }
  for (const script of documents.get(page).querySelectorAll('script[type="application/ld+json"]')) {
    visit(JSON.parse(script.textContent));
  }
  return nodes;
}

test('every built JSON-LD block parses', () => {
  expect(pages.length).toBeGreaterThan(0);
  for (const page of pages) expect(() => nodesFor(page)).not.toThrow();
});

test('the model topic is indexed with its approved title and preview metadata', () => {
  const page = 'newsletter/topics/why-the-model-you-use-matters/index.html';
  const title = 'Why the model you use matters: test each new AI model on your own problems';
  const description = 'A newer AI model can solve problems that an older one may get confidently wrong. Test each new model on problems you know.';
  expect(destinations).toContain(page);
  const doc = documents.get(page);
  expect(doc.title).toBe(title);
  expect(doc.querySelector('meta[property="og:title"]').content).toBe(title);
  expect(doc.querySelector('meta[name="description"]').content).toBe(description);
  expect(doc.querySelector('meta[property="og:description"]').content).toBe(description);
  expect(nodesFor(page).find(node => node['@type'] === 'Article')).toMatchObject({
    headline: title, name: title, description,
    url: 'https://www.aceengineer.com/newsletter/topics/why-the-model-you-use-matters/',
  });
});

test('destinations have one shared Organization with the required display name', () => {
  for (const page of siteDestinations) {
    const full = nodesFor(page).filter(node => node['@type'] === 'Organization' && node.name);
    expect({ page, count: full.length }).toEqual({ page, count: 1 });
    expect(full[0]).toMatchObject({
      '@id': 'https://www.aceengineer.com/#organization',
      name: 'AceEngineer',
      alternateName: 'Analytical & Computational Engineering',
      legalName,
    });
  }
});

test('home metadata has no exemptions and references the shared Organization', () => {
  expect(exemptions).not.toHaveProperty('index.html');
  const page = nodesFor('index.html').find(node => node['@type'] === 'WebPage');
  expect(page.about).toEqual({ '@id': 'https://www.aceengineer.com/#organization' });
});

test('shared serviceType and knowsAbout entries occur verbatim in visible text', () => {
  const visible = pages.map(page => {
    const body = documents.get(page).body.cloneNode(true);
    body.querySelectorAll('script, style').forEach(node => node.remove());
    return body.textContent.replace(/\s+/g, ' ').trim().toLowerCase();
  });
  for (const page of siteDestinations) {
    const organization = nodesFor(page).find(node => node['@type'] === 'Organization' && node.name);
    for (const key of ['serviceType', 'knowsAbout']) {
      if (!(key in organization)) continue;
      expect(organization[key].length).toBeGreaterThan(0);
      for (const entry of organization[key]) {
        expect({ page, key, entry, visible: visible.some(text => text.includes(entry.toLowerCase())) })
          .toEqual({ page, key, entry, visible: true });
      }
    }
  }
});

test('both interactive templates expand the shared Organization token', () => {
  for (const page of ['capabilities/dc-drilldown.html', 'capabilities/dc-qaqc-hub.html']) {
    const html = fs.readFileSync(path.join(distDir, page), 'utf8');
    expect(html).not.toContain('<!--ORGANIZATION_JSONLD-->');
    expect(nodesFor(page).some(node => node['@type'] === 'Organization' && node['@id'] === 'https://www.aceengineer.com/#organization' && node.name === 'AceEngineer')).toBe(true);
  }
});

test('interactive generators reject a missing Organization partial', () => {
  const originalRead = fs.readFileSync;
  const read = jest.spyOn(fs, 'readFileSync').mockImplementation((file, ...args) => {
    if (String(file).endsWith(path.join('partials', 'organization-jsonld.html'))) {
      const error = new Error('Organization partial missing');
      error.code = 'ENOENT';
      error.path = String(file);
      throw error;
    }
    return originalRead(file, ...args);
  });
  try {
    expect(() => buildDrilldown(distDir)).toThrow('Organization partial missing');
    expect(() => buildHub(distDir)).toThrow('Organization partial missing');
  } finally {
    read.mockRestore();
  }
});

const requiredTypes = {
  CollectionPage: [
    'capabilities/index.html', 'outreach/index.html', 'solutions/index.html',
    'standards/index.html', 'reports/diffraction/index.html',
    'reports/sloshing/index.html', 'reports/sloshing/browse.html',
  ],
  Report: [
    'reports/sloshing-cfd-analysis.html', 'reports/sloshing-cfd-case.html',
    'reports/sloshing-tank-summary.html', 'reports/sloshing/analysis.html',
    'reports/sloshing/comparison.html', 'reports/sloshing/damping-and-sizing.html',
    'reports/sloshing/dual-connected-tanks.html', 'reports/sloshing/study.html',
    'reports/sloshing/validation.html',
  ],
  WebPage: [
    'platform.html',
    'proof.html', 'vision.html', 'demos/dynacard.html', 'demos/freespan.html',
    'demos/jumper-installation.html', 'demos/mooring.html', 'demos/mudmat.html',
    'demos/pipelay.html', 'demos/wall-thickness.html',
    'methodology/compliance-dashboard/index.html',
    'methodology/compound-engineering/index.html', 'methodology/cross-review/index.html',
    'methodology/enforcement/index.html', 'methodology/multi-agent-parity/index.html',
    'methodology/orchestrator-worker/index.html', 'outreach/fowt-mooring-screening.html',
    'outreach/small-operator-brief.html', 'outreach/vessel-contractor-brochure.html',
    'solutions/field-development-screening.html',
  ],
};
const { loadCapabilities } = require('../../build');
const { isReleaseBacked } = require('../../scripts/render-capabilities');
for (const cap of loadCapabilities().capabilities.filter(cap => cap.status !== 'withheld' && !isReleaseBacked(cap))) {
  exemptions[`capabilities/${cap.id}.html`] = {
    breadcrumb: 'Generated Dataset markup is outside the permitted JSON-LD changes.',
  };
}

function schemasFor(page) {
  return [...documents.get(page).querySelectorAll('script[type="application/ld+json"]')]
    .flatMap(script => {
      const value = JSON.parse(script.textContent);
      return value['@graph'] || (Array.isArray(value) ? value : [value]);
    });
}

const siteSuffix = /\s[-–—|]\s*(?:AceEngineer(?: Engineering)?|Analytical & Computational Engineering)\s*$/i;

test('all breadcrumb levels omit the site title suffix', () => {
  for (const page of pages) {
    for (const node of nodesFor(page).filter(node => node['@type'] === 'BreadcrumbList')) {
      for (const item of node.itemListElement) {
        expect({ page, name: item.name, hasSuffix: siteSuffix.test(item.name) })
          .toEqual({ page, name: item.name, hasSuffix: false });
      }
    }
  }
});

test('all home breadcrumb targets use the canonical trailing slash', () => {
  for (const page of pages) {
    for (const node of nodesFor(page).filter(node => node['@type'] === 'BreadcrumbList')) {
      for (const item of node.itemListElement) {
        if (/^https:\/\/www\.aceengineer\.com\/?$/.test(item.item)) {
          expect({ page, item: item.item }).toEqual({ page, item: 'https://www.aceengineer.com/' });
        }
      }
    }
  }
});

test('contact metadata uses ContactPage with its copied page metadata', () => {
  const doc = documents.get('contact.html');
  const schemas = schemasFor('contact.html').filter(node => node['@type'] === 'ContactPage');
  expect(schemas).toHaveLength(1);
  expect(schemas[0]).toMatchObject({
    name: doc.title, description: doc.querySelector('meta[name="description"]').content,
    url: doc.querySelector('link[rel="canonical"]').href,
  });
  expect(schemasFor('contact.html').some(node => node['@type'] === 'WebPage')).toBe(false);
});

test('destinations have page schema and canonical final breadcrumbs', () => {
  for (const page of siteDestinations) {
    const schemas = schemasFor(page);
    if (!exemptions[page]?.page) {
      expect({ page, hasPage: schemas.some(node => node['@type'] && !['Organization', 'BreadcrumbList'].includes(node['@type'])) })
        .toEqual({ page, hasPage: true });
    }
    if (!exemptions[page]?.breadcrumb) {
      const breadcrumb = schemas.find(node => node['@type'] === 'BreadcrumbList');
      expect({ page, hasBreadcrumb: !!breadcrumb }).toEqual({ page, hasBreadcrumb: true });
      expect(breadcrumb.itemListElement.at(-1).item).toBe(documents.get(page).querySelector('link[rel="canonical"]').href);
    }
  }
});

test('specified pages have their required schema type and copied metadata', () => {
  for (const [type, list] of Object.entries(requiredTypes)) {
    for (const page of list) {
      const doc = documents.get(page);
      const schemas = schemasFor(page).filter(node => node['@type'] === type);
      expect({ page, count: schemas.length }).toEqual({ page, count: 1 });
      expect(schemas[0]).toMatchObject({
        name: doc.title, description: doc.querySelector('meta[name="description"]').content,
        url: doc.querySelector('link[rel="canonical"]').href,
        inLanguage: 'en', publisher: { '@id': 'https://www.aceengineer.com/#organization' },
      });
      if (type === 'Report') expect(schemas[0].headline).toBe(doc.title);
    }
  }
});

const OG_BASE = 'https://www.aceengineer.com/assets/img/og/';
const LOGO_URL = 'https://www.aceengineer.com/assets/img/logo.png';
// Only these pages carry their own link-preview image; every other page must use the logo.
const OWN_OG_IMAGES = {
  'newsletter/issue-001-tank-sloshing/index.html': `${OG_BASE}issue-001-tank-sloshing.png`,
  'newsletter/issue-002-energy-street/index.html': `${OG_BASE}issue-002-energy-street.png`,
  'newsletter/issue-002-jackup-method/index.html': `${OG_BASE}issue-002-jackup-method.png`,
  'newsletter/issue-002-main-street/index.html': `${OG_BASE}issue-002-main-street.png`,
  'newsletter/issue-002-public-data/index.html': `${OG_BASE}issue-002-public-data-2026-11-18.png`,
  'newsletter/rod-pump-dynamometer-cards/index.html': `${OG_BASE}rod-pump-dynamometer-cards.png`,
};

test('destinations have canonical Open Graph metadata and the existing logo', () => {
  expect(fs.existsSync(path.join(distDir, 'assets/img/logo.png'))).toBe(true);
  for (const page of destinations) {
    const doc = documents.get(page);
    for (const field of ['title', 'description', 'type', 'url', 'image']) {
      expect({ page, field, present: !!doc.querySelector(`meta[property="og:${field}"]`)?.content })
        .toEqual({ page, field, present: true });
    }
    expect(doc.querySelector('meta[property="og:url"]').content).toBe(doc.querySelector('link[rel="canonical"]').href);
    const image = doc.querySelector('meta[property="og:image"]').content;
    const expected = OWN_OG_IMAGES[page] || LOGO_URL;
    expect({ page, image }).toEqual({ page, image: expected });
    if (OWN_OG_IMAGES[page]) {
      expect({ page, twitter: doc.querySelector('meta[name="twitter:image"]').content }).toEqual({ page, twitter: expected });
    }
  }
});

test('referenced link-preview images exist and are 1200 x 627', () => {
  for (const page of Object.keys(OWN_OG_IMAGES)) expect(destinations).toContain(page);
  const referenced = new Set();
  for (const page of destinations) {
    const doc = documents.get(page);
    for (const sel of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      const url = doc.querySelector(sel)?.content;
      if (url && url.startsWith(OG_BASE)) referenced.add(url);
    }
  }
  expect(referenced.size).toBe(Object.keys(OWN_OG_IMAGES).length);
  for (const url of referenced) {
    const file = path.join(distDir, url.replace('https://www.aceengineer.com/', ''));
    expect({ url, exists: fs.existsSync(file) }).toEqual({ url, exists: true });
    const png = fs.readFileSync(file);
    // PNG IHDR: width at byte 16, height at byte 20 (big-endian)
    expect({ url, w: png.readUInt32BE(16), h: png.readUInt32BE(20) }).toEqual({ url, w: 1200, h: 627 });
  }
});

test('noindex exclusions carry no JSON-LD or Open Graph', () => {
  for (const page of Object.keys(SITEMAP_EXCLUDE)) {
    const doc = documents.get(page);
    expect({ page, schemas: doc.querySelectorAll('script[type="application/ld+json"]').length }).toEqual({ page, schemas: 0 });
    expect(doc.querySelector('meta[property^="og:"]')).toBeNull();
  }
});

test('source metadata meets the required coverage floors', () => {
  const { getHtmlFiles } = require('../../build');
  const sources = getHtmlFiles(path.join(__dirname, '../../content'));
  // Includes the newsletter archive and both automation pages; retired sources still count.
  // Keep the existing 107 floor: noindex exclusions do not require a reduction.
  // Main's hand-counted source set (135) plus the public reports directory index,
  // the rod pump dynamometer card article and the three copied technical pages,
  // minus the deleted newsletter/issue-001/index.html stub (that URL is now a 301 in vercel.json),
  // plus the noindex data-chart worked example,
  // plus the two Energy Street megaproject articles and their 13 companion pages.
  // plus four Deckhand Chronicles articles (N1, N6, T1, anode design).
  // plus the 3D printed bridge design and testing article.
  // plus the One place to work re-release article.
  // plus the Gulf of America well interventions article.
  // plus the S-N curves and girth-weld fatigue article (fitness-for-service Part 4).
  // plus the mudmat installation weather windows article (offshore installation optimization Part 1).
  // plus the beam pumping unit gearbox torque and counterbalance article (rod pump Part 3).
  // plus the rule-based P&ID checks with planted errors article (P&IDs and AI Part 2).
  // plus the API 6A flanges under pressure, tension and bending article (fasteners and flanged joints Part 1).
  // plus the Macondo engineering analysis road map article (Macondo Part 1).
  // plus the Macondo drill pipe buckling article (Macondo Part 2).
  // plus the jack-up failure analysis road map article (Jack-up series Part 2).
  // plus the Mars tension leg platform in Hurricane Katrina article (Megaprojects Part 3).
  // plus the tank sloshing CFD verification training exercise article (Working with AI models).
  // plus the Gulf of America well completions public data article (Life of a Gulf of America well, Part 3).
  // plus the building confidence in engineering work with AI article (How engineering work changes over the decades Part 2).
  // plus the HSE statistics and engineering impact article (HSE road map Part 1).
  // plus the fracture mechanics fundamentals article (fitness-for-service Part 2).
  // plus the /mcp/ page for the public read-only MCP server.
  // plus US offshore injury rates and causes (HSE2), wait on weather (offshore installation optimization Part 2)
  // and run, rerate or repair (fitness-for-service Part 1).
  // plus the engineering calculations inside ChatGPT and Claude article (MCP server report).
  // plus the LNG export terminals series: five parts and four appendix pages (Megaprojects series).
  // plus the offshore wind farms article in five parts (1A to 1E) and four appendices (A to D).
  expect(sources).toHaveLength(199);
  // Count matches as we parse so only the built site stays in memory.
  const { DOMParser } = new JSDOM().window;
  const parser = new DOMParser();
  const counts = {
    'script[type="application/ld+json"]': 0,
    'meta[property="og:title"]': 0,
    'meta[property="og:image"]': 0,
  };
  for (const file of sources) {
    const doc = parser.parseFromString(fs.readFileSync(file, 'utf8'), 'text/html');
    for (const selector of Object.keys(counts)) {
      if (doc.querySelector(selector)) counts[selector]++;
    }
  }
  for (const count of Object.values(counts)) expect(count).toBeGreaterThanOrEqual(107);
});

describe('offshore wind article', () => {
  const SLUG = 'offshore-wind-farms-what-goes-in-cost-and-limits';
  const PARTS = {
    '1A': SLUG,
    '1B': 'how-wind-got-here-from-west-texas-to-the-open-sea',
    '1C': 'what-goes-into-an-offshore-wind-farm-piece-by-piece',
    '1D': 'why-offshore-wind-projects-stalled-and-what-limits-them',
    '1E': 'building-an-offshore-wind-farm-model-from-the-bottom-up',
  };
  const APPENDICES = {
    A: `${SLUG}/history-land-deals-and-drivers`,
    B: `${SLUG}/farm-elements-costs-and-constraints`,
    C: `${SLUG}/bottom-up-model-method-and-results`,
    D: `${SLUG}/sources-limits-and-series-map`,
  };
  const pageOf = key => `blog/${PARTS[key] || APPENDICES[key]}.html`;
  const docOf = key => documents.get(pageOf(key));
  const copy = (key, selector) => docOf(key).querySelector(selector).textContent.replace(/\s+/g, ' ');
  const all = [...Object.keys(PARTS), ...Object.keys(APPENDICES)];
  const dataDir = path.join(__dirname, '../../assets/articles', SLUG, 'data');
  const readJson = name => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));

  // Words of story text: no figures, tables, notes, navigation, series links or sources.
  const proseWords = key => {
    const article = docOf(key).querySelector('article').cloneNode(true);
    article.querySelectorAll('figure, table, nav, section.end, .label, .masthead-line, .tagline, .signoff, .tnote, .small, .follow')
      .forEach(node => node.remove());
    return article.textContent.replace(/\[\d+\]/g, '').split(/\s+/).filter(word => /\w/.test(word)).length;
  };

  test.each(all)('%s keeps editorial material out of the published copy', key => {
    const doc = docOf(key);
    expect(doc.querySelector('article :is(.li-box, #linkedin, aside.series)')).toBeNull();
    const body = copy(key, 'article').replace(copy(key, '.signoff'), '');
    expect(body).not.toMatch(/owner review|\[link\]|\(planned\)|forthcoming|tool road map/i);
    expect(doc.querySelector('article').innerHTML).not.toMatch(/Owner request/i);
    expect(copy(key, '.signoff')).toMatch(/^(Approved: Vamsee Achanta|Revised draft for owner review), \d{1,2} [A-Z][a-z]{2} 2026$/);
    expect(fs.existsSync(path.join(__dirname, '../../docs/series/offshore-wind.md'))).toBe(false);
  });

  test.each([['1A', 400, 700], ['1B', 500, 900], ['1C', 500, 900], ['1D', 500, 900], ['1E', 500, 900]])(
    '%s is a short read: %i to %i words, an infographic first and at most three figures', (key, low, high) => {
      const doc = docOf(key);
      expect(proseWords(key)).toBeGreaterThanOrEqual(low);
      expect(proseWords(key)).toBeLessThanOrEqual(high);
      const figures = [...doc.querySelectorAll('article figure')];
      expect(figures.length).toBeLessThanOrEqual(3);
      expect(figures.map(f => f.id)).toEqual(figures.map((_, i) => `figure-${i + 1}`));
      expect(figures[0].querySelector('svg.info')).not.toBeNull();
      expect(doc.querySelectorAll('article table').length).toBeLessThanOrEqual(1);
      expect(copy(key, 'article h1 + .masthead-line')).toContain('The Deckhand Chronicles is the AceEngineer newsletter');
      expect(copy(key, 'article .tagline')).toBe('Make engineering enjoyable again');
      expect(copy(key, 'article .answer')).toMatch(/^In one line: /);
      expect(figures[0].querySelector(`a[href$="infographics/offshore-wind-part-${key.toLowerCase()}.png"]`)).not.toBeNull();
    });

  test.each(Object.keys(PARTS))('%s closes with three to five lines on continual improvement', key => {
    const section = docOf(key).querySelector('section[aria-labelledby="next"] + section[aria-labelledby="improve"]');
    expect(section.querySelector('h2').textContent).toBe('Continual improvement');
    const lines = section.querySelectorAll('li').length;
    expect(lines).toBeGreaterThanOrEqual(3);
    expect(lines).toBeLessThanOrEqual(5);
    expect(section.querySelector('a[href="mailto:support@aceengineer.com"]')).not.toBeNull();
  });

  test('the lead post names every other part and every appendix', () => {
    const hrefs = [...docOf('1A').querySelectorAll('section[aria-labelledby="next"] a')].map(a => a.getAttribute('href'));
    expect(hrefs).toEqual([...Object.values(PARTS).slice(1), ...Object.values(APPENDICES)].map(slug => `${slug}.html`));
  });

  test.each(all)('%s: every link to a figure, table, section, source or sibling page resolves', key => {
    const here = pageOf(key);
    for (const a of docOf(key).querySelectorAll('article a[href]')) {
      const href = a.getAttribute('href');
      if (/^(https?|mailto):/.test(href)) continue;
      const [file, hash] = href.split('#');
      const target = file ? path.posix.join(path.posix.dirname(here), file) : here;
      if (!target.endsWith('.html')) {
        expect([href, fs.existsSync(path.join(__dirname, '../..', target))]).toEqual([href, true]);
        continue;
      }
      expect([href, documents.has(target)]).toEqual([href, true]);
      if (hash) expect([href, documents.get(target).getElementById(hash) !== null]).toEqual([href, true]);
    }
  });

  test('every part lists its own sources with the numbers of the full list', () => {
    const full = new Map([...docOf('D').querySelectorAll('.refs li')].map(li => [li.id, li.innerHTML]));
    expect(full.size).toBe(92);
    for (const key of Object.keys(PARTS)) {
      const items = [...docOf(key).querySelectorAll('.refs li')];
      expect(items.length).toBeGreaterThan(0);
      for (const li of items) {
        expect(`ref-${li.getAttribute('value')}`).toBe(li.id);
        expect(li.innerHTML).toBe(full.get(li.id));
      }
    }
  });

  test('the series map keeps the numbers of the other parts', () => {
    const now = [...docOf('D').querySelectorAll('#road .rm-now li')].map(li => li.textContent);
    expect(now.map(text => text.match(/^Part (\w+):/)[1])).toEqual(Object.keys(PARTS));
    const planned = [...docOf('D').querySelectorAll('#road .rm-next li')].map(li => li.textContent);
    expect(planned.map(text => Number(text.match(/^Part (\d+):/)[1]))).toEqual([0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    const status = [...docOf('D').querySelectorAll('#table-d1 tbody tr')].map(row => row.cells[row.cells.length - 1].textContent);
    expect(status.every(s => ['On the site', 'Planned'].includes(s))).toBe(true);
    expect(status.filter(s => s === 'On the site')).toHaveLength(3);
    for (const n of [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) expect(copy('D', '#table-d1')).toContain(`Part ${n}.`);
  });

  test('the 360 MW layout stays within the 90 MVA cable rating at 0.95 power factor', () => {
    const sizes = [...docOf('1C').querySelectorAll('#figure-2 .array-string')]
      .map(string => string.querySelectorAll('circle.wtg').length);
    expect(sizes.reduce((sum, count) => sum + count * 15, 0)).toBe(360);
    for (const count of new Set(sizes)) {
      const mva = count * 15 / 0.95;
      expect(mva).toBeLessThanOrEqual(90);
      expect(copy('1C', '#figure-2 desc')).toContain(`${mva.toFixed(1)} MVA`);
    }
  });

  test('uses the inclusive BVG total for the electrical share', () => {
    const costs = new Map([...docOf('B').querySelectorAll('#table-b1 tbody tr')]
      .filter(row => row.cells.length === 3)
      .map(row => [row.cells[0].textContent, Number(row.cells[1].textContent.replace(/,/g, ''))]));
    const total = costs.get('Total capital cost');
    expect(total).toBe(3470000);
    expect(copy('1A', 'article')).toContain('GBP 3.47 million per MW');
    expect(copy('B', '#table-b2')).toMatch(/GBP 3\.47 million per MW[^.]*including contingency and insurance/i);
    expect(copy('B', '#table-b1 + .tnote')).toContain('includes GBP 343,000 per MW');
    expect(copy('B', '#table-b1')).not.toContain('343,000');
    expect(copy('B', '#table-b3')).toContain('GBP 5,000 per MW for geotechnical surveys');

    const electrical = ['Array cable', 'Export cable', 'Offshore substation', 'Onshore substation']
      .reduce((sum, name) => sum + costs.get(name), 0);
    expect(electrical).toBe(630000);
    const share = `${(100 * electrical / total).toFixed(1)}%`;
    expect(copy('B', 'article')).toContain(`GBP 630,000 per MW (${share})`);
    expect(copy('1C', 'article')).toContain(share);
  });

  test('shows both AR7 fixed-bottom awards in the text and accessible timeline', () => {
    for (const [key, selector] of [['B', 'article'], ['1D', '#figure-2 desc'], ['1D', '#figure-2 svg text'], ['1D', '#figure-2 .pt title']]) {
      const text = [...docOf(key).querySelectorAll(selector)].map(node => node.textContent).join(' ');
      expect(text).toContain('6,865 MW at GBP 91.20');
      expect(text).toContain('1,380 MW at GBP 89.49');
    }
  });

  test('quotes the bottom-up workflow results exactly as stored from digitalmodel', () => {
    const r = readJson('bottom-up-workflow-results.json');
    const sens = readJson('bottom-up-workflow-sensitivities.json');
    const bench = readJson('horns-rev-1-benchmark.json');
    const e = r.energy;
    const pct = x => `${(100 * x).toFixed(1)}%`;
    const usd = x => Math.round(x).toLocaleString('en-US');
    const days = Math.round(r.installation.campaign.reduce((sum, op) => sum + op.elapsed_days, 0));
    for (const key of ['1E', 'C']) {
      const text = copy(key, 'article');
      expect(text).toContain(`net capacity factor of ${pct(e.net_cf)}`);
      expect(text).toContain(`${e.wakes[e.main_wake_model].wake_loss_pct.toFixed(1)}%`);
      expect(text).toContain(`${usd(r.foundation.mass_t)} t`);
      expect(text).toContain(`USD ${usd(r.cost.total_usd_per_kw)} per kW`);
      expect(text).toContain(`USD ${Math.round(r.lcoe.fcr_usd_per_mwh)} per MWh`);
      expect(text).toContain(`${r.resource.mean_speed_hub_ms.toFixed(2)} m/s`);
      expect(text).toContain(`${days} days`);
      expect(text).toMatch(new RegExp(`${Math.round(100 * r.cost.bottom_up_share)}% of (it|the cost) is built from quantities`));
    }
    const info = copy('1E', '#figure-1 svg');
    for (const value of [pct(e.gross_cf), pct(e.net_cf), `${usd(r.foundation.mass_t)} t`, String(days), `USD ${usd(r.cost.total_usd_per_kw)}`]) {
      expect(info).toContain(value);
    }
    expect(copy('C', 'article')).toContain(`gross capacity factor of ${pct(e.gross_cf)}`);
    expect(copy('C', 'article')).toContain(`${r.foundation.f1_hz.toFixed(3)} Hz`);
    const rows = [...docOf('C').querySelectorAll('#table-c6 tbody tr')].map(row => row.cells[0].textContent);
    expect(rows).toEqual(sens.map(x => x.case));
    expect(copy('1E', '#figure-2 desc')).toContain(bench.measured.map(v => v.toFixed(3)).join(', '));
    expect([...docOf('C').querySelectorAll('#figure-c3 .pt')]).toHaveLength(r.farm.turbines);
    const lines = [...docOf('C').querySelectorAll('#table-c5 tbody tr')].slice(0, -1).map(row => row.cells[0].textContent);
    expect(lines).toEqual(r.cost.lines.map(x => x.line));
  });

  test('plots the stored EIA capacity series in Part 1B', () => {
    const file = 'fig6-us-wind-capacity-onshore-offshore.csv';
    expect(docOf('1B').querySelector(`#figure-2 a[href$="${file}"]`)).not.toBeNull();
    const rows = fs.readFileSync(path.join(dataDir, file), 'utf8').trim().split('\n').slice(1).map(line => line.split(','));
    const titles = [...docOf('1B').querySelectorAll('#figure-2 .pt title')].map(node => node.textContent);
    expect(titles).toHaveLength(rows.length * 2);
    for (const [year, on, off] of rows) {
      expect(titles).toContain(`${year}: ${Math.round(Number(on)).toLocaleString('en-US')} MW at ${year === '2026' ? 'end of October 2026' : `end of ${year}`}`);
      expect(titles).toContain(`${year}: ${Math.round(Number(off)).toLocaleString('en-US')} MW at ${year === '2026' ? 'end of October 2026' : `end of ${year}`}`);
    }
    const last = rows[rows.length - 1];
    expect(Number(last[2])).toBe(1687);
    expect(copy('1B', '#figure-1 svg')).toContain('1,687 MW');
    expect(copy('1A', 'article')).toContain('1,687 MW');
  });

  test('plots the stored IRENA cost series in Part 1A', () => {
    const file = 'irena_offshore_installed_cost_2010_2024.csv';
    expect(docOf('1A').querySelector(`#figure-2 a[href$="${file}"]`)).not.toBeNull();
    const rows = fs.readFileSync(path.join(dataDir, file), 'utf8').trim().split('\n').slice(1).map(line => line.split(','));
    const titles = [...docOf('1A').querySelectorAll('#figure-2 .pt title')].map(node => node.textContent);
    expect(titles).toEqual(rows.map(([year, cost]) => `${year}: USD ${Number(cost).toLocaleString('en-US')} per kW`));
    const [first, last] = [rows[0], rows[rows.length - 1]].map(row => `USD ${Number(row[1]).toLocaleString('en-US')}`);
    expect(copy('1A', 'article')).toContain(`from ${first} per kW in 2010 to ${last} in 2024`);
  });

  test('lists every stored policy event, dated and sourced, and charts ten of them', () => {
    const lines = fs.readFileSync(path.join(dataDir, 'offshore_wind_policy_events.csv'), 'utf8').trim().split('\n').slice(1);
    const rows = [...docOf('A').querySelectorAll('#table-a3 tbody tr')];
    expect(rows).toHaveLength(lines.length);
    for (const row of rows) {
      expect(row.cells[0].textContent).toMatch(/^(\d{1,2} )?([A-Z][a-z]{2} )?20\d{2}$/);
      expect(row.querySelectorAll('a[href*="#ref-"]').length).toBeGreaterThan(0);
    }
    const charted = docOf('1A').querySelectorAll('#figure-3 .pt');
    expect(charted).toHaveLength(10);
    expect(copy('1A', '#figure-3 figcaption')).toContain(`these and ${rows.length - charted.length} more`);
    expect(docOf('1D').querySelector('article a[href$="#table-a3"]')).not.toBeNull();
  });

  test('the images linked from Part 1A are committed files', () => {
    const images = [...docOf('1A').querySelectorAll('figure a[href$=".png"]')].map(a => path.basename(a.getAttribute('href')));
    expect(images).toHaveLength(3);
    for (const name of images) expect(fs.existsSync(path.join(dataDir, '../infographics', name))).toBe(true);
  });
});

test('every built page has a nonempty meta description', () => {
  const missing = pages.filter(page => !documents.get(page).querySelector('meta[name="description"]')?.content.trim());
  expect(missing).toEqual([]);
});

test('titles are unique across source and generated pages', () => {
  const titles = new Map();
  for (const page of pages) {
    const title = documents.get(page).title;
    expect(title.trim().length).toBeGreaterThan(0);
    if (!titles.has(title)) titles.set(title, []);
    titles.get(title).push(page);
  }
  const duplicates = [...titles.entries()].filter(([, list]) => list.length > 1);
  expect(duplicates).toEqual([]);
});

test('llms.txt covers every sitemap URL and excludes noindex pages', () => {
  const file = path.join(distDir, 'llms.txt');
  expect(fs.existsSync(file)).toBe(true);
  const text = fs.readFileSync(file, 'utf8');
  const sitemap = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
  const expected = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
  const listed = [...text.matchAll(/^-[^\n]*\]\((https:\/\/[^)]+)\)(?::[^\n]*)?$/gm)].map(match => match[1]);
  expect([...new Set(listed)].sort()).toEqual(expected.sort());
  for (const page of Object.keys(SITEMAP_EXCLUDE)) expect(text).not.toContain(page);
});

test('llms.txt page descriptions omit percentage and currency figures', () => {
  const text = fs.readFileSync(path.join(distDir, 'llms.txt'), 'utf8');
  const registryStart = text.indexOf('## Capabilities\n') + '## Capabilities\n'.length;
  const pageSections = text.slice(text.indexOf('\n## ', registryStart));
  expect(pageSections.split('\n').filter(line => line.startsWith('- '))).toHaveLength(destinations.length);
  for (const line of pageSections.split('\n').filter(line => line.startsWith('- '))) {
    const description = line.match(/\]\([^)]*\): (.*)$/)?.[1];
    if (description) {
      const hasFigure = PAGE_DESCRIPTION_PATTERNS.some(pattern => pattern.test(description));
      expect({ line, hasFigure }).toEqual({ line, hasFigure: false });
    }
  }
  const page = 'blog/energy-data-automation-pipelines.html';
  const title = documents.get(page).title;
  const description = documents.get(page).querySelector('meta[name="description"]').content;
  expect(PAGE_DESCRIPTION_PATTERNS.some(pattern => pattern.test(description))).toBe(false);
  expect(text.split('\n')).toContain(`- [${title}](https://www.aceengineer.com/${page}): ${description}`);
});

// The home copy is bounded by main.home-page; shared navigation and footer
// cannot supply evidence for a service claim.
// No test changes a document in place, so each root is read once.
const visibleCopies = new WeakMap();
function visibleCopy(root) {
  if (!visibleCopies.has(root)) visibleCopies.set(root, readVisibleCopy(root));
  return visibleCopies.get(root);
}
function readVisibleCopy(root) {
  const body = root.cloneNode(true);
  const hidden = new Set(hiddenElements(root));
  const copies = [...body.querySelectorAll('*')];
  [...root.querySelectorAll('*')].forEach((node, index) => {
    if (hidden.has(node)) copies[index].remove();
  });
  body.querySelectorAll('script, style, template, nav, footer, [hidden], [aria-hidden="true"], input[type="hidden"], .hidden, .sr-only, .visually-hidden')
    .forEach(node => node.remove());
  body.querySelectorAll('[style]').forEach(node => {
    if (node.style.display === 'none' || ['hidden', 'collapse'].includes(node.style.visibility)) node.remove();
  });
  return body.textContent.replace(/\s+/g, ' ').trim();
}

// Program names come from the published integration list, explicit solver names and capability summaries.
const softwareQuestion = [...documents.get('faq.html').querySelectorAll('p > b')]
  .find(node => /software tools/i.test(node.textContent));
const integrations = [...softwareQuestion.parentElement.nextElementSibling.nextElementSibling.querySelectorAll('li > strong')]
  .flatMap(node => node.textContent.replace(/:$/, '').split('/'));
const diffractionSolvers = ['AQWA', 'OrcaWave'];
const platformName = documents.get('platform.html').querySelector('.hero-subtitle > strong').textContent.trim();
const capabilityRegistry = yaml.load(fs.readFileSync(path.join(__dirname, '../../config/capabilities.yaml'), 'utf8'));
const capabilitySolvers = capabilityRegistry.capabilities.flatMap(entry =>
  [...entry.summary.matchAll(/\b([A-Za-z][A-Za-z0-9]+) VOF\b/g)].map(match => match[1]));
const softwareNames = [...new Set([...integrations, ...diffractionSolvers, platformName, ...capabilitySolvers])];
const standardDesignation = /\b[A-Z]{2,}(?:[ -][A-Z]{2,})*[ -](?=[A-Z0-9.-]*\d)[A-Z0-9]+(?:[.-][A-Z0-9]+)*\b/g;
function wholeToken(text, token) {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'i').test(text);
}
function unsupportedHomeItems(text, otherPages, products = softwareNames) {
  const found = [...new Set([
    ...Array.from(text.matchAll(standardDesignation), match => match[0]),
    ...products.filter(name => wholeToken(text, name)),
  ])];
  return { found, missing: found.filter(item => !otherPages.some(page => wholeToken(page, item))) };
}
const homeCopyText = visibleCopy(documents.get('index.html').querySelector('main.home-page'));
const otherCopyTexts = pages.filter(page => page !== 'index.html')
  .map(page => visibleCopy(documents.get(page).body));

test('home standards and software have whole-token support on another built page', () => {
  const result = unsupportedHomeItems(homeCopyText, otherCopyTexts);
  console.info(`Home support: ${result.found.length} collected; ${result.missing.length} unsupported`);
  if (result.missing.length) throw new Error(`Unsupported home items: ${result.missing.join(', ')}`);
  expect(result.missing).toEqual([]);
});

test('home support lists both injected designation and product without hidden or shared evidence', () => {
  const designation = 'ZXQ-RP-X987654';
  const product = 'SyntheticSolver';
  const injected = `${homeCopyText} ${designation} ${product}`;
  const fixture = new JSDOM(`<head><style>.concealed { display: none; }</style></head><body><nav>${designation}</nav><footer>${product}</footer><p hidden>${designation}</p><p style="display:none">${product}</p><p class="concealed">${designation} ${product}</p><script>${product}</script><style>${designation}</style></body>`);
  const evidence = [...otherCopyTexts, visibleCopy(fixture.window.document.body)];
  const result = unsupportedHomeItems(injected, evidence, [...softwareNames, product]);
  expect(result.missing).toEqual(expect.arrayContaining([designation, product]));
  expect(unsupportedHomeItems('', evidence).found).toEqual([]);
  expect(wholeToken(`Prefix${product}Suffix`, product)).toBe(false);
  expect(wholeToken(`prefix-${designation}-suffix`, designation)).toBe(false);
  expect(wholeToken(product.toLowerCase(), product)).toBe(true);
});

test('home services introduction and the three description texts agree', () => {
  const home = documents.get('index.html');
  const sentence = home.querySelector('#services > .container > p').textContent.trim().match(/^.*?\./)[0];
  const meta = home.querySelector('meta[name="description"]').content;
  const schema = nodesFor('index.html').find(node => node['@type'] === 'WebPage').description;
  const header = fs.readFileSync(path.join(distDir, 'llms.txt'), 'utf8').match(/^> (.*)$/m)[1];
  expect([meta, schema, header]).toEqual([sentence, sentence, sentence]);
});

const homeCopy = yaml.load(fs.readFileSync(path.join(__dirname, '../../brand/copy.yaml'), 'utf8'));
const supportedHomeCopy = [
  ['home.lead'],
  ['home.services.3.heading', 'service_details.3.description', 'home.services.3.receives'],
  ['service_details.0.description', 'home.services.0.receives'],
  ['home.services.1.heading', 'service_details.1.description', 'home.services.1.receives'],
  ['service_details.2.description'],
  ['home.services.5.receives'],
  ['service_details.4.description', 'home.services.4.receives'],
  ['home.description'],
].map(keys => [keys.join(', '), keys]);
test.each(supportedHomeCopy)('home wording follows existing page support: %s', (key, paths) => {
  for (const keyPath of paths) {
    const sentence = keyPath.split('.').reduce((value, part) => value[part], homeCopy);
    const detail = keyPath.match(/^service_details\.(\d)\.description$/);
    const visible = detail ? visibleCopy(documents.get(homeCopy.home.services[Number(detail[1])].page).querySelector('main')) : homeCopyText;
    expect(visible).toContain(sentence);
  }
});

test('outreach contact line uses the display name without a legal form', () => {
  const contact = documents.get('outreach/small-operator-brief.html').querySelector('.cta-block .secondary');
  expect(contact.textContent.split('·')[0].trim()).toBe('AceEngineer');
});

test('legal name appears once per footer and once in Organization metadata per page', () => {
  let footerPages = 0;
  let organizationPages = 0;
  for (const page of pages) {
    const doc = documents.get(page).cloneNode(true);
    const footers = doc.querySelectorAll('footer.footer-section');
    expect(doc.querySelectorAll('footer.footer-section:not(.newsletter-footer)').length).toBeLessThanOrEqual(1);
    expect(doc.querySelectorAll('footer.newsletter-footer').length).toBe(0);
    for (const footer of footers) {
      const lines = footer.querySelectorAll('.footer-legal');
      expect({ page, count: lines.length }).toEqual({ page, count: 1 });
      expect(lines[0].textContent.trim()).toBe(legalName + ', doing business as AceEngineer');
      expect(footer.textContent.split(legalName)).toHaveLength(2);
      lines[0].remove();
      footerPages++;
    }
    let organizations = 0;
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      const value = JSON.parse(script.textContent);
      function visit(node) {
        if (Array.isArray(node)) node.forEach(visit);
        else if (node && typeof node === 'object') {
          if ('legalName' in node) {
            expect(node['@type']).toBe('Organization');
            expect(node['@id']).toBe('https://www.aceengineer.com/#organization');
            expect(node.name).toBe('AceEngineer');
            expect(node.legalName).toBe(legalName);
            delete node.legalName;
            organizations++;
          }
          Object.values(node).forEach(visit);
        }
      }
      visit(value);
      script.textContent = JSON.stringify(value);
    }
    const expectedOrganizations = nodesFor(page).filter(node =>
      node['@type'] === 'Organization' && node['@id'] === 'https://www.aceengineer.com/#organization' && node.name
    ).length;
    expect({ page, organizations }).toEqual({ page, organizations: expectedOrganizations });
    expect(organizations).toBeLessThanOrEqual(1);
    organizationPages += organizations;
    expect({ page, misplaced: doc.documentElement.outerHTML.includes(legalName) })
      .toEqual({ page, misplaced: false });
    for (const footer of doc.querySelectorAll('footer')) {
      expect(footer.textContent).not.toMatch(/AceEngineer\s+(?:Inc\.?|Incorporated|LLC)\b/i);
    }
    expect(doc.title).not.toMatch(/AceEngineer\s+(?:Inc\.?|Incorporated|LLC)\b/i);
  }
  expect(footerPages).toBeGreaterThan(0);
  expect(organizationPages).toBeGreaterThan(0);
});

test('retired newsletter charts carry only retirement metadata', () => {
  for (const page of pages.filter(page => page.startsWith('newsletter/charts/'))) {
    const doc = documents.get(page);
    const description = doc.querySelector('meta[name="description"]').content;
    const chart = page.split('/')[2].replace(/-/g, ' ');
    expect(description.toLowerCase()).toBe(`the ${chart} chart is no longer published.`);
    expect(doc.querySelector('meta[name="robots"]')?.content).toBe('noindex');
    expect(doc.querySelector('meta[property="og:description"]')).toBeNull();
    expect(doc.querySelector('meta[name="twitter:description"]')).toBeNull();
    expect(nodesFor(page)).toEqual([]);
  }
});

test('retired chart pages point to the current newsletter edition', () => {
  const charts = pages.filter(page => page.startsWith('newsletter/charts/'));
  expect(charts).toHaveLength(4);
  for (const page of charts) {
    const text = documents.get(page).querySelector('main').textContent;
    expect(text).toContain('This chart is no longer published');
    expect(text).not.toContain('An interactive version of this chart is planned.');
    expect(documents.get(page).querySelector('main a').getAttribute('href'))
      .toBe('/newsletter/issue-001-energy-street/');
  }
});

test('newsletter issue includes the shared site footer after its reviewed main content', () => {
  const doc = documents.get('newsletter/issue-001-energy-street/index.html');
  const main = doc.querySelector('main');
  expect(main.querySelectorAll('article footer')).toHaveLength(1);
  const sharedFooter = main.nextElementSibling;
  expect(sharedFooter.matches('footer.footer-section:not(.newsletter-footer)')).toBe(true);
  expect(sharedFooter.querySelector('.footer-legal')).not.toBeNull();
});

test('the superseded issue has no built document or withdrawn decisions section', () => {
  expect(documents.has('newsletter/issue-001/index.html')).toBe(false);
  expect(documents.get('newsletter/issue-001-energy-street/index.html')
    .getElementById('maintainer-decisions')).toBeNull();
});

test('legal footer inherits copyright type and colour at a smaller size', () => {
  const css = fs.readFileSync(path.join(__dirname, '../../assets/css/theme.css'), 'utf8');
  const rule = css.match(/\.footer-section \.footer-legal\s*\{([^}]+)\}/);
  expect(rule).not.toBeNull();
  expect(rule[1]).not.toMatch(/(?:font-family|color|font):/);
  expect(rule[1]).toMatch(/font-size:\s*\.9em/);
  expect(rule[1]).toMatch(/font-style:\s*normal/);
});

test('every built page uses the specified figure for years of experience', () => {
  const otherYearCounts = [
    { page: 'blog/gulf-of-mexico-production-data-access.html', text: '50+ years', reason: 'public dataset span' },
  ];
  for (const page of pages) {
    const doc = documents.get(page);
    const text = [visibleCopy(doc.body), ...[...doc.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]')].map(node => node.content)].join(' ');
    const figures = [...text.matchAll(/\b\d+\+\s*years\b|\b\d+\s*years(?:\s+of)?\s+experience\b/gi)].map(match => match[0]);
    const unrelated = otherYearCounts.filter(entry => entry.page === page);
    for (const entry of unrelated) expect(text).toContain(entry.text);
    expect({ page, otherExperienceFigures: figures.filter(figure => !/^25\+\s*years$/i.test(figure) && !unrelated.some(entry => entry.text === figure)) })
      .toEqual({ page, otherExperienceFigures: [] });
  }
});
test('shared contactPoint and all visible telephone numbers agree', () => {
  const expected = '+1 713-306-9029';
  for (const page of siteDestinations) {
    const org = nodesFor(page).find(node => node['@type'] === 'Organization' && node.name);
    expect(org.contactPoint.telephone).toBe(expected);
  }
  for (const page of pages) {
    const doc = documents.get(page);
    for (const link of doc.querySelectorAll('a[href^="tel:"]')) {
      expect(link.getAttribute('href')).toBe('tel:+17133069029');
      expect(link.textContent).toBe(expected);
    }
    for (const number of visibleCopy(doc.body).matchAll(/\+\d{1,3}\s[\d ()-]{8,}\d/g)) expect(number[0]).toBe(expected);
    for (const node of nodesFor(page).filter(node => Object.hasOwn(node, 'telephone'))) expect(node.telephone).toBe(expected);
  }
});
test('every built page omits the misleading standards facts tile', () => {
  for (const page of pages) {
    const doc = documents.get(page);
    for (const node of doc.querySelectorAll('h1,h2,h3,h4,h5,h6,.badge-item,.number-box,.home-facts-grid > p')) {
      expect({ page, text: /Published standards/i.test(visibleCopy(node)) }).toEqual({ page, text: false });
    }
  }
});

test('drilling contractors have visible home and About support', () => {
  const about = documents.get('about.html');
  const section = [...about.querySelectorAll('h2')].find(node => node.textContent.trim() === 'Who We Serve').closest('section');
  expect([wholeToken(homeCopyText, 'drilling contractors'), wholeToken(visibleCopy(section), 'drilling contractors')]).toEqual([true, true]);
});
test('fitness-for-service outcomes have visible home and integrity support', () => {
  const home = documents.get('index.html').querySelector('#services article');
  const integrity = documents.get('solutions/subsea-pipelines-integrity.html').querySelector('main');
  for (const outcome of ['accept', 're-rate', 'take more measurements', 'escalate']) {
    expect({ outcome, home: wholeToken(visibleCopy(home), outcome), support: wholeToken(visibleCopy(integrity), outcome) })
      .toEqual({ outcome, home: true, support: true });
  }
});

test('every shared footer uses the specified standards line', () => {
  let checked = 0;
  for (const [page, doc] of documents) {
    const footer = doc.querySelector('footer.footer-section:not(.newsletter-footer)');
    if (!footer) continue;
    const line = footer.querySelector('.col-md-4 > p:last-child');
    expect({ page, text: line.textContent }).toEqual({
      page, text: 'Work to DNV, API, ABS, BS and NORSOK standards',
    });
    checked += 1;
  }
  expect(checked).toBeGreaterThan(0);
});

test('built contact text, mail links and structured data use one support address', () => {
  const support = 'support@aceengineer.com';
  const addresses = value => String(value).match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
  const failures = [];
  let checked = 0;
  for (const [page, doc] of documents) {
    function check(value, kind) {
      const found = addresses(value);
      checked += found.length;
      const count = found.filter(address => address !== support).length;
      if (count) failures.push({ page, kind, count });
    }
    for (const link of doc.querySelectorAll('a[href^="mailto:"]')) {
      check(decodeURIComponent(link.getAttribute('href').slice(7).split('?')[0]), 'link target');
    }
    function visit(value) {
      if (Array.isArray(value)) value.forEach(visit);
      else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          if (key === 'email') check(child, 'structured-data property');
          visit(child);
        }
      }
    }
    for (const node of doc.querySelectorAll('script[type="application/ld+json"]')) visit(JSON.parse(node.textContent));
    const body = doc.body.cloneNode(true);
    body.querySelectorAll('script, style, template, [hidden], [aria-hidden="true"]').forEach(node => node.remove());
    body.querySelectorAll('br').forEach(node => node.replaceWith(' '));
    check(body.textContent, 'visible text');
  }
  expect(failures).toEqual([]);
  expect(checked).toBeGreaterThan(0);
});

test('every destination page carries the site analytics tag', () => {
  // The two generated D&C pages shipped without it until 2026-10-17, so the
  // analytics never counted them. One partial now feeds every page.
  const missing = siteDestinations.filter(page =>
    !fs.readFileSync(path.join(distDir, page), 'utf8').includes("gtag('config', 'G-K31E51DQ47')"));
  expect(missing).toEqual([]);
});

test('no page publishes an Offer, OfferCatalog or offers record', () => {
  // The site states no prices or offers; service lists are Service records in an ItemList.
  const offerTypes = new Set(['Offer', 'OfferCatalog', 'AggregateOffer']);
  const hits = [];
  for (const page of pages) {
    for (const node of nodesFor(page)) {
      const types = [].concat(node['@type'] || []);
      if (types.some(type => offerTypes.has(type))) hits.push(`${page}: @type ${types.join(',')}`);
      for (const key of ['offers', 'hasOfferCatalog', 'makesOffer']) if (key in node) hits.push(`${page}: ${key}`);
    }
  }
  expect(hits).toEqual([]);
});


test('approved archive and automation pages are indexed, linked and canonical', () => {
  for (const page of ['newsletter/index.html', 'ai-automation/index.html', 'small-business/index.html']) {
    expect(destinations).toContain(page);
    const doc = documents.get(page);
    expect(doc.querySelector('main h1')).not.toBeNull();
    expect(doc.querySelector('link[rel="canonical"]').href).toBe('https://www.aceengineer.com/' + page.replace('index.html', ''));
  }
  const blog = documents.get('blog/index.html');
  expect(blog.querySelector('form')).toBeNull();
  expect(blog.querySelector('main a[href="../newsletter/"]')).not.toBeNull();
  expect(blog.querySelector('main').textContent).toContain('reply to any issue to subscribe or stop');
});

test('only the three retired Deckhand pages leave the index for this review', () => {
  for (const page of ['deckhand.html', 'deckhand-api.html', 'api-catalog.html']) {
    expect(Object.hasOwn(SITEMAP_EXCLUDE, page)).toBe(true);
    expect(documents.get(page).querySelector('meta[name="robots"]').content).toContain('noindex');
    expect(destinations).not.toContain(page);
  }
  const config = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  expect(config.redirects).toContainEqual({source: '/pricing.html', destination: '/contact.html', permanent: true});
});

test('public module count is dated and the draft card is never used by metadata', () => {
  const summary = JSON.parse(fs.readFileSync('assets/data/module-catalogue-summary.json', 'utf8'));
  expect(summary).toMatchObject({date: '2026-10-17', outward: 35, modules: 196, criteria_revision: '2026-10-17-third-review-engineering-reference'});
  expect(documents.get('about.html').querySelector('#module-checks').textContent).toContain('35 of 196');
  for (const doc of documents.values()) {
    for (const meta of doc.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"]')) expect(meta.content).not.toContain('/drafts/');
  }
  const png = fs.readFileSync('assets/drafts/share-card-draft.png');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test('the home module-check link gives the count and catalogue date', () => {
  const link = documents.get('index.html').querySelector('main a[href="about.html#module-checks"]');
  expect(link?.textContent).toBe('Module checks: 35 of 196 modules pass their cited checks (catalogue run 17 October 2026)');
});

test('the About evidence links to the catalogue population it counts', () => {
  const evidence = documents.get('about.html').querySelector('#module-checks');
  const link = evidence.querySelector('a[href="assets/data/module-catalogue-summary.json"]');
  const summary = JSON.parse(fs.readFileSync(path.join(distDir, link.getAttribute('href')), 'utf8'));
  expect(summary.libraries).toEqual(['digitalmodel', 'worldenergydata', 'assetutilities']);
  expect(link.textContent).toMatch(/libraries/i);
  expect(evidence.textContent).toContain(
    `${summary.outward} of ${summary.modules} modules pass their cited checks (catalogue run ${summary.date})`
  );
});

test('the engineering page lists available calculators without a placeholder', () => {
  const page = documents.get('engineering.html');
  expect(page.body.textContent).not.toMatch(/\bcoming\s+soon\b/i);
});

test('the engineering page omits unsupported workload and staffing figures', () => {
  const page = documents.get('engineering.html');
  expect(page.body.textContent).not.toMatch(/200\+\s+(?:fatigue\s+)?joints|10[-–]50 engineers|1[-–]2 senior engineers|100\+\s+sea states/i);
});


test('newsletter story tracking counts one tagged arrival and ignores arbitrary query data', () => {
  const vm = require('vm');
  const source = fs.readFileSync('assets/js/newsletter-story.js', 'utf8');
  function events(search) {
    const calls = [];
    vm.runInNewContext(source, {URLSearchParams, window: {location: {search}, gtag: (...args) => calls.push(args)}, document: documents.get('newsletter/issue-001-energy-street/index.html')});
    return calls;
  }
  expect(events('?utm_campaign=issue-001&utm_content=ambition')).toEqual([['event', 'newsletter_story', {issue: 'issue-001', story: 'ambition'}]]);
  expect(events('?utm_campaign=issue-001&utm_content=arbitrary-value')).toEqual([]);
  expect(events('?utm_content=ambition')).toEqual([]);
});
