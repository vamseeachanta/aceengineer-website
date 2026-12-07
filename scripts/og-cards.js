#!/usr/bin/env node
// ABOUTME: Link-preview cards for article pages. Each charted article gets a 1200 x 627 PNG
// ABOUTME: built from its own lead figure, and og:/twitter: tags that point at it.
//
// Usage: npm run build && npm run og:cards [-- --page blog/<file>.html]
//
// The cards are rendered from the built site (dist/) in the locally installed Google Chrome.
// config/og-cards.json records, per page, the image file, the figure used and its alt text,
// so a rerun reproduces the same choice. A new article that has a figure and still uses the
// site logo is added on the next run. Pages whose own image was made by hand are left alone.
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { parseDocument, DomUtils } = require('htmlparser2');
const { escapeHtml } = require('./render-capabilities');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://www.aceengineer.com/';
const LOGO_URL = `${SITE}assets/img/logo.png`;
const OG_DIR = 'assets/img/og';
const OG_BASE = `${SITE}${OG_DIR}/`;
const MANIFEST = path.join(ROOT, 'config/og-cards.json');
const WIDTH = 1200;
const HEIGHT = 627;
// Class names of the opening bullet list across the article templates.
const OPENING_LISTS = ['opening', 'takeaway', 'lede', 'facts'];
// A card fact longer than this is cut to its first sentence; the tag keeps the full bullet.
const FACT_MAX = 160;

const isElement = node => node.type === 'tag' || node.type === 'script' || node.type === 'style';
const classes = node => (node.attribs?.class || '').split(/\s+/).filter(Boolean);
const clean = text => text.replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();

// Visible text with citation links such as [3] or [8, 9] removed.
function textWithoutCitations(node) {
  if (node.type === 'text') return node.data;
  if (!isElement(node)) return '';
  if (node.name === 'a' && /^\[[\d,\s–-]+\]$/.test(DomUtils.textContent(node).trim())) return '';
  if (node.name === 'sup' && /^\[?[\d,\s–-]+\]?$/.test(DomUtils.textContent(node).trim())) return '';
  return (node.children || []).map(textWithoutCitations).join('');
}

// The first bullet of the article's opening list, or null when the page has none.
function openingBullet(html) {
  const doc = parseDocument(html);
  const list = DomUtils.findOne(node => node.name === 'ul' &&
    classes(node).some(name => OPENING_LISTS.includes(name)), doc.children);
  const item = list && DomUtils.findOne(node => node.name === 'li', list.children);
  const text = item ? clean(textWithoutCitations(item)) : '';
  return text || null;
}

// The line printed on the card: the bullet, or its first sentence when the bullet is long.
function cardFact(bullet) {
  if (!bullet || bullet.length <= FACT_MAX) return bullet;
  const first = bullet.match(/^(.+?[.!?])\s+(?=[A-Z])/);
  return first ? first[1] : bullet;
}

// The page title without the site suffix.
function pageTitle(html) {
  const doc = parseDocument(html);
  const title = DomUtils.findOne(node => node.name === 'title', doc.children);
  if (!title) throw new Error('page has no <title>');
  return clean(DomUtils.textContent(title)).replace(/\s*\|\s*AceEngineer.*$/, '');
}

function metaKey(node) {
  return (node.attribs.property || node.attribs.name || '').toLowerCase();
}

function headOf(html) {
  const doc = parseDocument(html, { withStartIndices: true, withEndIndices: true });
  const head = DomUtils.findOne(node => node.name === 'head', doc.children);
  if (!head) throw new Error('page has no <head>');
  return head;
}

// Read one meta tag's content (decoded), or undefined.
function metaContent(html, key) {
  const node = headOf(html).children.find(child => child.name === 'meta' && metaKey(child) === key);
  return node?.attribs.content;
}

// The tags a card page carries, derived from the page itself and its manifest entry.
function cardFields(html, entry) {
  const image = `${OG_BASE}${entry.image}`;
  const bullet = openingBullet(html);
  const fields = [
    ['og:title', pageTitle(html)],
    ['og:image', image],
    ['og:image:type', 'image/png'],
    ['og:image:width', String(WIDTH)],
    ['og:image:height', String(HEIGHT)],
    ['og:image:alt', entry.alt],
    ['twitter:card', 'summary_large_image'],
    ['twitter:image', image],
    ['twitter:image:alt', entry.alt],
  ];
  // Pages without an opening list keep the description they have.
  if (bullet) fields.push(['og:description', bullet], ['twitter:description', bullet]);
  return fields;
}

// Set each field in <head>, editing only those tags. Unchanged pages come back byte-identical.
function applyCardMeta(html, fields) {
  const head = headOf(html);
  const metas = head.children.filter(node => node.name === 'meta');
  const byKey = new Map();
  for (const node of metas) if (!byKey.has(metaKey(node))) byKey.set(metaKey(node), node);
  const anchor = byKey.get('og:image') || head.children.find(node => node.name === 'title');
  if (!anchor) throw new Error('page has neither og:image nor <title>');
  const lineStart = html.lastIndexOf('\n', anchor.startIndex) + 1;
  const indent = html.slice(lineStart, anchor.startIndex).match(/^[ \t]*/)[0];
  const edits = [];
  const added = [];
  for (const [key, value] of fields) {
    const attribute = key.startsWith('twitter:') ? 'name' : 'property';
    const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
    const existing = byKey.get(key);
    if (existing) {
      if (existing.attribs.content !== value) edits.push({ start: existing.startIndex, end: existing.endIndex + 1, text: tag });
    } else {
      added.push(tag);
    }
  }
  if (added.length) {
    // New tags go on their own lines after og:image (or before <title> when og:image is absent).
    const insertAt = anchor === byKey.get('og:image') ? anchor.endIndex + 1 : lineStart;
    const text = anchor === byKey.get('og:image')
      ? added.map(tag => `\n${indent}${tag}`).join('')
      : added.map(tag => `${indent}${tag}\n`).join('');
    edits.push({ start: insertAt, end: insertAt, text });
  }
  let out = html;
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  }
  return out;
}

function readManifest() {
  return fs.existsSync(MANIFEST) ? JSON.parse(fs.readFileSync(MANIFEST, 'utf8')) : {};
}

function sourceFor(page) {
  return path.join(ROOT, 'content', page);
}

// Article pages: blog posts and newsletter pages with at least one figure holding a graphic.
function candidatePages() {
  const pages = fs.readdirSync(path.join(ROOT, 'content/blog'))
    .filter(name => name.endsWith('.html') && name !== 'index.html').map(name => `blog/${name}`);
  const walk = dir => fs.readdirSync(path.join(ROOT, 'content', dir), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? walk(`${dir}/${entry.name}`)
      : entry.name === 'index.html' && dir !== 'newsletter' ? [`${dir}/index.html`] : []);
  return [...pages, ...walk('newsletter')].sort();
}

function hasLeadGraphic(html) {
  const doc = parseDocument(html);
  return DomUtils.findAll(node => node.name === 'figure', doc.children).some(figure =>
    DomUtils.findOne(node => ['svg', 'img', 'canvas'].includes(node.name), figure.children));
}

function isNoindex(html) {
  return /noindex/i.test(metaContent(html, 'robots') || '');
}

// Pages the generator owns: those in the manifest, plus charted articles still on the logo.
function articlePages(manifest = readManifest()) {
  return candidatePages().filter(page => {
    if (manifest[page]) return true;
    const html = fs.readFileSync(sourceFor(page), 'utf8');
    return !isNoindex(html) && hasLeadGraphic(html) && (metaContent(html, 'og:image') || LOGO_URL) === LOGO_URL;
  });
}

function imageNameFor(page) {
  return page.replace(/\/index\.html$/, '').replace(/\.html$/, '').split('/').pop() + '.png';
}

// ---- rendering (needs dist/ and Google Chrome) ----

async function startServer() {
  const port = 4300 + Math.floor(Math.random() * 500);
  const child = spawn(process.execPath, [path.join(__dirname, 'static-server.js')], {
    env: { ...process.env, VISUAL_SERVER_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'],
  });
  await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.stdout.once('data', resolve);
    setTimeout(resolve, 1500);
  });
  return { child, origin: `http://127.0.0.1:${port}/` };
}

// In the page: pick the lead figure, hide its caption, and return its index and alt text.
async function selectFigure(page, recorded) {
  return page.evaluate(index => {
    const scope = document.querySelector('main') || document.body;
    const figures = [...scope.querySelectorAll('figure')]
      .filter(figure => figure.querySelector('svg, img, canvas'));
    const box = figure => {
      const caption = figure.querySelector('figcaption');
      if (caption) caption.style.display = 'none';
      const rect = figure.getBoundingClientRect();
      if (caption) caption.style.display = '';
      return rect;
    };
    let chosen = Number.isInteger(index) ? index : -1;
    if (chosen < 0) {
      // The first figure that is at least as wide as it is tall; else the first figure.
      chosen = figures.findIndex(figure => { const r = box(figure); return r.width >= 300 && r.width >= r.height; });
      if (chosen < 0) chosen = 0;
    }
    const figure = figures[chosen];
    if (!figure) return null;
    const graphic = figure.querySelector('svg, img, canvas');
    const label = graphic.getAttribute('aria-label') || graphic.getAttribute('alt') ||
      graphic.querySelector('title')?.textContent || figure.querySelector('figcaption')?.textContent || '';
    for (const caption of figure.querySelectorAll('figcaption')) caption.style.display = 'none';
    figure.setAttribute('data-og-card', '');
    figure.scrollIntoView();
    return { index: chosen, label: label.replace(/\s+/g, ' ').trim() };
  }, recorded);
}

function altFor(label) {
  const text = label.replace(/^Figure \d+[.:]\s*/i, '').replace(/^Summary infographic[.:]\s*/i, '');
  const first = text.match(/^(.+?[.!?])(\s|$)/);
  const sentence = (first ? first[1] : text).slice(0, 200);
  return `Lead chart from the article: ${sentence.replace(/[.!?]$/, '')}.`;
}

function cardHtml({ title, fact, chart, wordmark }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; }
  body { width: ${WIDTH}px; height: ${HEIGHT}px; background: #ffffff; position: relative; overflow: hidden;
    font-family: "Segoe UI", "Helvetica Neue", Arial, "Liberation Sans", sans-serif; }
  .mark { position: absolute; left: 56px; top: 48px; height: 46px; }
  .mark svg { height: 46px; width: auto; display: block; }
  .text { position: absolute; left: 56px; top: 132px; width: 540px; height: 400px; display: flex; flex-direction: column; justify-content: center; }
  h1 { margin: 0; color: #0B3D91; font-weight: 700; line-height: 1.15; }
  p { margin: 22px 0 0; color: #4a5a66; line-height: 1.35; }
  .panel { position: absolute; left: 632px; top: 64px; width: 512px; height: 480px; border: 2px solid #d0d7de;
    border-radius: 14px; background: #ffffff; display: flex; align-items: center; justify-content: center; }
  .panel img { max-width: 480px; max-height: 448px; display: block; }
  .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 16px; background: #2BB2A6; }
  </style></head><body>
  <div class="mark">${wordmark}</div>
  <div class="text"><h1>${escapeHtml(title)}</h1>${fact ? `<p>${escapeHtml(fact)}</p>` : ''}</div>
  <div class="panel"><img alt="" src="${chart}"></div>
  <div class="bar"></div>
  </body></html>`;
}

// Shrink the title and fact together until both fit the text column.
async function fitText(page) {
  await page.evaluate(() => {
    const box = document.querySelector('.text');
    const h1 = box.querySelector('h1');
    const p = box.querySelector('p');
    for (let size = 46; size >= 26; size -= 2) {
      h1.style.fontSize = `${size}px`;
      if (p) p.style.fontSize = `${Math.max(18, Math.round(size * 0.52))}px`;
      const used = h1.offsetHeight + (p ? p.offsetHeight + 22 : 0);
      if (used <= box.clientHeight) return;
    }
  });
}

async function renderCards(pages, manifest) {
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch({ channel: 'chrome' });
  const server = await startServer();
  const wordmark = fs.readFileSync(path.join(ROOT, 'assets/img/logo.svg'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
    const cardContext = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
    for (const pagePath of pages) {
      const source = sourceFor(pagePath);
      const html = fs.readFileSync(source, 'utf8');
      const entry = { image: imageNameFor(pagePath), ...(manifest[pagePath] || {}) };
      const page = await context.newPage();
      await page.goto(server.origin + pagePath, { waitUntil: 'networkidle' });
      const figure = await selectFigure(page, entry.figure);
      if (!figure) throw new Error(`${pagePath}: no figure with a graphic`);
      const shot = await page.locator('[data-og-card]').screenshot({ animations: 'disabled' });
      await page.close();
      entry.figure = figure.index;
      entry.alt = entry.alt || altFor(figure.label || pageTitle(html));

      const card = await cardContext.newPage();
      await card.setContent(cardHtml({
        title: pageTitle(html),
        fact: cardFact(openingBullet(html)),
        chart: `data:image/png;base64,${shot.toString('base64')}`,
        wordmark,
      }), { waitUntil: 'load' });
      await fitText(card);
      const png = await card.screenshot({ clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
      await card.close();
      fs.writeFileSync(path.join(ROOT, OG_DIR, entry.image), png);

      manifest[pagePath] = { image: entry.image, figure: entry.figure, alt: entry.alt };
      const updated = applyCardMeta(html, cardFields(html, manifest[pagePath]));
      if (updated !== html) fs.writeFileSync(source, updated);
      console.log(`${pagePath} -> ${OG_DIR}/${entry.image} (figure ${entry.figure})`);
    }
  } finally {
    server.child.kill();
    await browser.close();
  }
}

async function main(argv) {
  if (!fs.existsSync(path.join(ROOT, 'dist'))) throw new Error('dist/ is absent; run npm run build first');
  const manifest = readManifest();
  const only = argv.includes('--page') ? [argv[argv.indexOf('--page') + 1]] : null;
  const pages = only || articlePages(manifest);
  await renderCards(pages, manifest);
  const sorted = Object.fromEntries(Object.keys(manifest).sort().map(key => [key, manifest[key]]));
  fs.writeFileSync(MANIFEST, JSON.stringify(sorted, null, 2) + '\n');
  console.log('Run npm run build again so dist/ carries the new tags and images.');
}

if (require.main === module) {
  main(process.argv.slice(2)).catch(error => { console.error(error); process.exit(1); });
}

module.exports = {
  OG_BASE, LOGO_URL, MANIFEST, WIDTH, HEIGHT, FACT_MAX,
  openingBullet, cardFact, pageTitle, metaContent, cardFields, applyCardMeta,
  readManifest, articlePages, candidatePages, imageNameFor, altFor,
};
