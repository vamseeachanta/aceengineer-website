// Check the built site, including generated pages and routes outside the sitemap.
const fs = require('fs');
const path = require('path');
const { parseDocument, DomUtils } = require('htmlparser2');
const { COPIED_PAGES } = require('../../scripts/copy-digitalmodel-pages');
const { builtPages, SITE_ORIGIN, canonicalUrlFor } = require('../../build');
const { redirects } = require('../../vercel.json');

const DIST = path.join(__dirname, '..', '..', 'dist');
const destinations = new Map(redirects.filter(rule => !rule.has).map(rule => [rule.source, rule.destination]));
const MAX_IMAGE_BYTES = 700 * 1024;

const pages = builtPages(DIST).map(file => {
  const elements = DomUtils.findAll(() => true, parseDocument(fs.readFileSync(path.join(DIST, file), 'utf8')).children);
  const anchors = new Set();
  for (const { name, attribs } of elements) {
    if (attribs.id) anchors.add(attribs.id);
    if (name === 'a' && attribs.name) anchors.add(attribs.name);
  }
  return { file, elements, anchors, url: canonicalUrlFor(file) };
});
const byFile = new Map(pages.map(page => [page.file, page]));

// Resolve an address to a built file, or null when it leaves the site.
function target(page, value) {
  if (/^(data|mailto|tel|javascript|blob):/i.test(value)) return null;
  const url = new URL(value, page.url);
  if (![SITE_ORIGIN, 'https://aceengineer.com'].includes(url.origin) || url.pathname.startsWith('/api/')) return null;
  if (destinations.has(url.pathname)) url.pathname = destinations.get(url.pathname);
  const file = decodeURIComponent(url.pathname).slice(1);
  return { file: file === '' || file.endsWith('/') ? `${file}index.html` : file, hash: decodeURIComponent(url.hash.slice(1)) };
}

function addresses({ attribs }) {
  // Keep embedded commas in data URLs and discard width/density descriptors.
  const set = [];
  let source = (attribs.srcset || '').trim();
  while (source) {
    const url = source.split(/\s/, 1)[0];
    set.push(url.replace(/,+$/, ''));
    source = source.slice(url.length).trimStart();
    if (!url.endsWith(',')) source = source.replace(/^[^,]*(,|$)/, '').trimStart();
  }
  return [attribs.href, attribs.src, attribs.poster, ...set].filter(Boolean);
}

test('every internal link, script, style and picture exists in the build', () => {
  expect(byFile.has('index.html')).toBe(true);
  const broken = [];
  for (const page of pages) {
    for (const element of page.elements) {
      for (const value of addresses(element)) {
        const found = target(page, value);
        if (found && !fs.statSync(path.join(DIST, found.file), { throwIfNoEntry: false })?.isFile()) {
          broken.push([page.file, value]);
        }
      }
    }
  }
  expect(broken).toEqual([]);
});

test('every internal fragment points at an element on its page', () => {
  const broken = [];
  for (const page of pages) {
    for (const { name, attribs } of page.elements) {
      if (name !== 'a' || !attribs.href) continue;
      const found = target(page, attribs.href);
      // "#/..." is in-page state read by the drill-down script, not an element id.
      if (!found || !found.hash || found.hash.startsWith('/') || !byFile.has(found.file)) continue;
      if (!byFile.get(found.file).anchors.has(found.hash)) broken.push([page.file, attribs.href]);
    }
  }
  expect(broken).toEqual([]);
});

test('Plotly scripts in the head are deferred', () => {
  const blocking = pages.flatMap(({ file, elements }) => elements
    .filter(({ name, parent, attribs }) => name === 'script' && /plotly/.test(attribs.src || '') &&
      parent?.name === 'head' && attribs.defer === undefined)
    .map(() => file));
  expect(blocking).toEqual([]);
});

test('every picture reserves its space with a width and a height', () => {
  const missing = pages.filter(({ file }) => !COPIED_PAGES.includes(file)).flatMap(({ file, elements }) => elements
    .filter(({ name, attribs }) => name === 'img' && !(Number(attribs.width) > 0 && Number(attribs.height) > 0))
    .map(({ attribs }) => [file, (attribs.src || '').slice(0, 80)]));
  expect(missing).toEqual([]);
});

test('pages keep pictures within budget and large data URLs out of HTML', () => {
  const heavy = [];
  for (const page of pages) {
    for (const element of page.elements) {
      if (element.name !== 'img' && element.name !== 'source') continue;
      // Only exempt a legacy GIF when an unconditional WebP alternative ships.
      if (element.name === 'img' && element.parent?.name === 'picture' &&
          element.attribs.src?.endsWith('.gif') && element.parent.children.some(child =>
            child.name === 'source' && !child.attribs.media && child.attribs.srcset?.endsWith('.webp'))) continue;
      for (const value of addresses(element)) {
        if (/^data:/.test(value)) {
          if (value.length > 50 * 1024) heavy.push([page.file, 'base64', value.length]);
          continue;
        }
        const found = target(page, value);
        if (!found || !/\.(gif|png|jpe?g|webp|svg|avif)$/i.test(found.file)) continue;
        const size = fs.statSync(path.join(DIST, found.file), { throwIfNoEntry: false })?.size;
        if (size > MAX_IMAGE_BYTES) heavy.push([page.file, value, size]);
      }
    }
  }
  expect(heavy).toEqual([]);
});
