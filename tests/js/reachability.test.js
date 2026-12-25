const fs = require('node:fs');
const { parseDocument, DomUtils } = require('htmlparser2');
const { JSDOM } = require('jsdom');
const { builtPages, SITE_ORIGIN, SITEMAP_EXCLUDE, renderHtml } = require('../../build');

// Jest's global setup builds once. Use the actual files, including generated
// pages and files omitted from the sitemap. Never rebuild under other suites.
const pages = new Set(builtPages());
// "Unlisted" concerns site navigation. The outreach hub describes these as
// direct-share briefs. Keep their existing sitemap policy separate from the
// noindex error page, example, retirement notices and redirects in build.js.
const unlisted = {
  ...SITEMAP_EXCLUDE,
  'outreach/index.html': 'Direct sharing hub for audience-specific briefs',
  'outreach/fowt-mooring-screening.html': 'Floating wind developer brief',
  'outreach/small-operator-brief.html': 'Small operator brief',
  'outreach/vessel-contractor-brochure.html': 'Vessel installation contractor brief',
};

function destination(href, from) {
  const url = new URL(href, SITE_ORIGIN + '/' + from);
  if (url.origin !== SITE_ORIGIN && url.origin !== 'https://aceengineer.com') return null;
  const path = url.pathname.slice(1);
  return url.pathname.endsWith('/') ? path + 'index.html' : path;
}

function links(html, from) {
  const { children } = parseDocument(html);
  const all = new Set(), body = new Set(), menu = [], current = [];
  const anchors = DomUtils.findAll(node => node.name === 'a' && node.attribs.href, children);
  for (const a of anchors) {
    const parents = [];
    for (let node = a; node; node = node.parent) parents.push(node);
    if (parents.some(node => node.name === 'template' || node.attribs?.hidden !== undefined)) continue;
    const target = destination(a.attribs.href, from);
    if (parents.some(node => node.name === 'nav' && node.attribs.class?.split(/\s+/).includes('theme-nav'))) {
      menu.push(target);
      if (a.attribs['aria-current'] !== undefined) current.push([target, a.attribs['aria-current']]);
    }
    if (!pages.has(target)) continue;
    all.add(target);
    if (parents.some(node => node.name === 'main') &&
        !parents.some(node => ['nav', 'footer', 'header'].includes(node.name))) body.add(target);
  }
  const noindex = DomUtils.findOne(node => node.name === 'meta' && node.attribs.name === 'robots' &&
    /\bnoindex\b/i.test(node.attribs.content), children);
  return { all, body, menu, current, noindex: Boolean(noindex) };
}

const graph = new Map([...pages].map(page => [page, links(fs.readFileSync('dist/' + page, 'utf8'), page)]));

function crawl(mode) {
  const seen = new Set(['index.html']);
  for (const page of seen) {
    for (const destination of graph.get(page)[mode]) seen.add(destination);
  }
  return seen;
}

test('only documented unlisted pages are unreachable from the homepage', () => {
  const seen = crawl('all');
  expect([...pages].filter(page => !seen.has(page))).toEqual(Object.keys(unlisted).sort());
  for (const [page, reason] of Object.entries(unlisted)) {
    expect(reason.trim()).not.toBe('');
    expect(graph.get(page).noindex).toBe(Object.hasOwn(SITEMAP_EXCLUDE, page));
  }
});

test('main content connects sibling hubs without navigation or footers', () => {
  const seen = crawl('body');
  expect(seen.size).toBeGreaterThanOrEqual(25);
  for (const hub of ['capabilities', 'standards', 'calculators', 'case-studies', 'reports', 'demos', 'blog']) {
    expect(seen).toContain(hub + '/index.html');
  }
  expect(graph.get('reports/index.html').body).toContain('reports/diffraction/index.html');
  for (const page of pages) {
    if (page.startsWith('methodology/')) expect(graph.get('demos/index.html').body).toContain(page);
  }
});

test('shared navigation resolves at every depth and marks only the exact menu destination', () => {
  const home = graph.get('index.html').menu;
  expect(home).toContain('index.html');
  expect(home.filter(page => !pages.has(page))).toEqual([]);
  for (const [page, { menu, current }] of graph) {
    if (!menu.length) continue; // Standalone interactive documents and redirects.
    expect({ page, menu }).toEqual({ page, menu: home });
    expect({ page, current }).toEqual({ page, current: menu.includes(page) ? [[page, 'page']] : [] });
  }
});

test.each([
  ['engineering.html', 'capabilities/'],
  ['capabilities/field-economics-sensitivity.html', '../capabilities/'],
  ['reports/sloshing/study.html', '../../reports/'],
])('section styling and local navigation are independent on %s', (page, href) => {
  const doc = new JSDOM(fs.readFileSync('dist/' + page, 'utf8')).window.document;
  const nav = doc.querySelector('nav.theme-nav');
  expect(nav.querySelector('a.is-section').getAttribute('href')).toBe(href);
  expect(nav.querySelector('[aria-current]')).toBeNull();
  expect(nav.querySelector('.navbar-toggle').hidden).toBe(true);
  expect(nav.querySelector('.navbar-collapse').classList.contains('collapse')).toBe(false);
  if (page.startsWith('reports/')) {
    expect(doc.querySelector('.capability-report-nav [aria-current="page"]').textContent).toBe('Study');
  }
});

test.each([
  [undefined, []],
  ['https://example.org/samples/', []],
  [SITE_ORIGIN + '/samples/example.html', []],
  [SITE_ORIGIN + '/samples/index.html', [['samples/index.html', 'page']]],
])('optional Samples link respects the exact canonical URL %s', async (canonicalUrl, expected) => {
  const html = await renderHtml('<include src="partials/nav.html"></include>', {
    rootPath: '../', canonicalUrl, samplesPublished: true,
  });
  expect(links(html, 'samples/index.html').current).toEqual(expected);
});
