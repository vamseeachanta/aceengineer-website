const fs = require('node:fs');
const path = require('node:path');
const { parseDocument } = require('htmlparser2');
const { builtPages, SITE_ORIGIN } = require('../../build');

const root = path.resolve(__dirname, '../../dist');
const dampingPage = 'reports/sloshing/damping-and-sizing.html';

// Existing unlinked citations on pages deferred to other PRs. Match the
// exact sequence, never a page-wide exemption or an allowance for broken hrefs.
// Remove a row when the page is fixed. New pages start with no allowance.
const pending = {
  // #295
  'blog/shenandoah-intrinsic-value-handover-value.html': '1 2 3 4 2 5 6 7 8 9 10 11 12 44 13 14 15 1 18 2 8 9 19 11 12 3 4 4 15 5 7',
  'blog/sn-curves-stress-concentration-girth-weld-fatigue.html': '1 1 1 1 1 1',
  'blog/typhoon-tension-leg-platform-hurricane-rita.html': '16 3 13 16 16 16 3 2 4 14 16 3 13 8 8 3 10 13 13 8 3 10 13 13 15 16 16 13 3 13 15',
  'blog/typhoon-tension-leg-platform-hurricane-rita/case-record.html': '3 1 2 7 13 16 2 3 4 13 14 16 8 8 8 8 16 14 14 11 12 12 12 12 12 12 12 12 11 4 3 3 3 3 3 3 3 3 3 3 3 3 5 2 2 5 6 2 6 6 2 7 1 10 13 13 3 8 17 3 13 18 2 6 8 14 14 11 12 3 4 3 3 4 9 6 5 7 11 12 10 13 7 2 6 2 7 1 13 15 16 16',
  'blog/typhoon-tension-leg-platform-hurricane-rita/hurricane-season.html': '11 12 14 12 12 3 3 3 5 5 2',
  'blog/typhoon-tension-leg-platform-hurricane-rita/production-data.html': '8 6 2 8 8 1 1 6 8 9 8 9 9 9 8 2 8 9 2 2 4 1 2 4 6 8 9 8 9 6 6 1 6 6 6 4 6 5 6 6 6 1 4 5 6 6 7 6 6 6 6 6 6 6 8 7 8 7',
  // #502
  'blog/gulf-of-america-well-completions-public-data.html': '5 4 4 4 6 6 5 5 5 5 5 5 5 5 5 4 6 5 6 5 6 3',
  'blog/mars-tension-leg-platform-hurricane-katrina.html': '12 13 14',
  'blog/tank-sloshing-cfd-verification-ai-training-exercise.html': '1 2 4 4 5 1 4 2 4 3 6 4 5 2 5 4 6 5 4 4 4 7 3 4 5 5 5 4 7 4 5 5 4 2 3 3 8 9 9 4 4',
  // #857 #814 #486 #281
  'blog/ai-data-center-power-and-long-lead-equipment.html': '6 1 43 43 5 5 44 5 5 29 28',
  // #868 #814 #495 #486 #281
  'blog/ai-data-center-appendix-a-cost-method-sources.html': '116',
  // Regenerating this page requires the public review-data inputs.
  [dampingPage]: 'the table',
};

function inspect(html, page) {
  const ids = new Set();
  const citations = [];
  let text = '';
  let links = [];

  function record(label, start) {
    const link = links.find(l => l.start <= start && l.end >= start + label.length);
    citations.push({ label, href: link?.href });
  }

  // Read across inline markup, including [<a>1</a>] and <a><sup>[1]</sup></a>.
  function flush() {
    for (const match of text.matchAll(/\[(\d+)\]/g)) record(match[1], match.index + 1);
    // The damping report refers to its sizing table by name, without a number.
    if (page === dampingPage) {
      for (const match of text.matchAll(/\bthe table\b/g)) record(match[0], match.index);
    }
    // Some pages put the locator outside the link, e.g. [<a>1</a>, p. 3].
    for (const { start, end, href } of links) {
      const number = text.slice(start, end);
      if (/^\d+$/.test(number) && text[start - 1] === '[' && /[,;]/.test(text[end])) {
        citations.push({ label: number, href });
      }
    }
    text = '';
    links = [];
  }

  function visit(node) {
    if (node.type === 'text') {
      text += node.data;
      return;
    }
    if (!node.attribs) return;
    const { id, name, href, class: classes = '' } = node.attribs;
    if (id) ids.add(id);
    if (node.name === 'a' && name) ids.add(name);
    if (/^(script|style|code|pre|textarea|title|desc|template)$/.test(node.name)
        || /\b(code-example|code-block|method-code)\b/.test(classes)) return;

    // A bibliography row may label itself "[1]" or end with "Source [1]".
    // Keep checking citations to other rows within that same entry.
    const label = node.name === 'li' && id?.match(/^ref-?(\d+)$/);
    const block = /^(p|li|td|th|div|section|text|br|h[1-6])$/.test(node.name);
    if (block) flush();
    const start = text.length;
    for (const child of node.children) visit(child);
    if (label) {
      text = text.replace(new RegExp(String.raw`^\s*\[${label[1]}\]|Source \[${label[1]}\]\s*$`), s => ' '.repeat(s.length));
    }
    if (node.name === 'a') links.push({ start, end: text.length, href });
    if (block) flush();
  }

  for (const node of parseDocument(html).children) visit(node);
  flush();
  return { ids, citations };
}

const pages = new Map();
for (const dir of ['blog', 'reports']) {
  const files = builtPages(path.join(root, dir), root);
  if (!files.length) throw new Error('No built HTML in ' + dir);
  for (const file of files) {
    pages.set(file, inspect(fs.readFileSync(path.join(root, file), 'utf8'), file));
  }
}

test('every tracked citation on built blog and report pages has a link', () => {
  const faults = [];
  for (const [page, { citations }] of pages) {
    const missing = citations.filter(c => !c.href).map(c => c.label);
    if (missing.length && missing.join(' ') !== pending[page]) {
      faults.push(page + ' unlinked: ' + missing.map(n => '[' + n + ']').join(' '));
    }
  }
  expect(faults).toEqual([]);
});

test('citation links resolve to a target on the built page or its companion', () => {
  const faults = [];
  for (const [page, { citations }] of pages) {
    for (const { label, href } of citations) {
      if (!href) continue;
      const url = new URL(href, SITE_ORIGIN + '/' + page);
      const file = decodeURIComponent(url.pathname.slice(1)).replace(/\/$/, '/index.html');
      const id = decodeURIComponent(url.hash.slice(1));
      if (url.origin !== SITE_ORIGIN || !pages.get(file)?.ids.has(id)) {
        faults.push(page + ' [' + label + '] missing target ' + href);
      }
    }
  }
  expect(faults).toEqual([]);
});
