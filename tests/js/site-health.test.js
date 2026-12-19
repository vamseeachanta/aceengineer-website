/**
 * Whole-site checks on the built pages: internal links, page weight and layout shift.
 * Each rule covers a defect found in the December 2026 site audit
 * (docs/audits/2026-12-18-site-audit.md). External links are not fetched here.
 */
const fs = require('fs');
const path = require('path');
const { parseDocument, DomUtils } = require('htmlparser2');
const { COPIED_PAGES } = require('../../scripts/copy-digitalmodel-pages');

const DIST = path.join(__dirname, '..', '..', 'dist');
const ORIGIN = 'https://www.aceengineer.com';
const { redirects } = require('../../vercel.json');
const redirected = new Set(redirects.filter(rule => !rule.has).map(rule => rule.source));
// Largest picture a page may load. The two copied animations are owned by another repository.
const MAX_IMAGE_BYTES = 700 * 1024;

const files = new Set();
(function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.add(path.relative(DIST, full).split(path.sep).join('/'));
  }
})(DIST);

const pages = [...files].filter(file => file.endsWith('.html')).sort().map(file => {
  const elements = DomUtils.findAll(() => true, parseDocument(fs.readFileSync(path.join(DIST, file), 'utf8')).children);
  const anchors = new Set();
  for (const { name, attribs } of elements) {
    if (attribs.id) anchors.add(attribs.id);
    if (name === 'a' && attribs.name) anchors.add(attribs.name);
  }
  return { file, elements, anchors, url: `${ORIGIN}/${file.replace(/(^|\/)index\.html$/, '$1')}` };
});
const byFile = new Map(pages.map(page => [page.file, page]));

// Resolve an address to a built file, or null when it leaves the site.
function target(page, value) {
  if (/^(data|mailto|tel|javascript|blob):/i.test(value)) return null;
  const url = new URL(value, page.url);
  if (url.origin !== ORIGIN || url.pathname.startsWith('/api/') || redirected.has(url.pathname)) return null;
  const file = decodeURIComponent(url.pathname).slice(1);
  return { file: file === '' || file.endsWith('/') ? `${file}index.html` : file, hash: decodeURIComponent(url.hash.slice(1)) };
}

function addresses({ attribs }) {
  const set = /^data:/.test(attribs.srcset || '') ? [] : (attribs.srcset || '').split(',').map(item => item.trim().split(/\s+/)[0]);
  return [attribs.href, attribs.src, attribs.poster, ...set].filter(Boolean);
}

test('the build output exists', () => expect(pages.length).toBeGreaterThan(50));

test('every internal link, script, style and picture exists in the build', () => {
  const broken = [];
  for (const page of pages) {
    for (const element of page.elements) {
      for (const value of addresses(element)) {
        const found = target(page, value);
        if (found && !files.has(found.file)) broken.push([page.file, value]);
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

test('the chart library never blocks the first paint', () => {
  const blocking = pages.flatMap(({ file, elements }) => elements
    .filter(({ name, parent, attribs }) => name === 'script' && /plotly/.test(attribs.src || '') &&
      parent?.name === 'head' && attribs.defer === undefined && attribs.async === undefined)
    .map(() => file));
  expect(blocking).toEqual([]);
});

test('every picture reserves its space with a width and a height', () => {
  const missing = pages.filter(({ file }) => !COPIED_PAGES.includes(file)).flatMap(({ file, elements }) => elements
    .filter(({ name, attribs }) => name === 'img' && !(attribs.width && attribs.height))
    .map(({ attribs }) => [file, (attribs.src || '').slice(0, 80)]));
  expect(missing).toEqual([]);
});

test('no page loads an oversized picture or carries one as base64 text', () => {
  const heavy = [];
  for (const page of pages) {
    for (const element of page.elements) {
      if (element.name !== 'img' && element.name !== 'source') continue;
      // Inside <picture>, the img is only the fallback for browsers without WebP.
      if (element.name === 'img' && element.parent?.name === 'picture') continue;
      for (const value of addresses(element)) {
        if (/^data:/.test(value)) {
          if (value.length > 50 * 1024) heavy.push([page.file, 'base64', value.length]);
          continue;
        }
        const found = target(page, value);
        if (!found || !files.has(found.file) || !/\.(gif|png|jpe?g|webp|svg)$/i.test(found.file)) continue;
        const { size } = fs.statSync(path.join(DIST, found.file));
        if (size > MAX_IMAGE_BYTES) heavy.push([page.file, value, size]);
      }
    }
  }
  expect(heavy).toEqual([]);
});
