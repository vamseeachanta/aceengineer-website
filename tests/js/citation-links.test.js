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
  'blog/gulf-of-america-well-completions-public-data.html': '5 1 6 2 3 6 4 4 4 6 6 5 5 5 5 5 5 5 5 5 1 4 1 6 4 6 5 6 5 6 3 1 2',
  'blog/mars-tension-leg-platform-hurricane-katrina.html': '3 12 3 3 3 3 3 13 14 3 3 3 3 3',
  'blog/tank-sloshing-cfd-verification-ai-training-exercise.html': '1 2 4 4 5 1 4 2 4 3 6 4 5 2 5 4 6 5 4 4 4 7 3 4 5 5 5 4 7 4 5 5 4 2 3 3 8 9 9 4 4',
  // #857 #814 #486 #281
  'blog/ai-data-center-power-and-long-lead-equipment.html': '6 1 43 43 5 5 44 5 5 29 28',
  // #868 #814 #495 #486 #281
  'blog/ai-data-center-appendix-a-cost-method-sources.html': '116',
  // Regenerating this page requires the public review-data inputs.
  [dampingPage]: 'the table',
};

// Groups whose bare numbers after the first are section locators, not sources.
// Match the exact bracket text. Elsewhere [16, 17] cites sources 16 and 17.
const numericLocators = {
  'blog/api-6a-flanges-pressure-tension-bending.html': ['2, 1', '3, 1', '3, 2', '3, 7', '7, 12'],
};

function inspect(html, page) {
  const ids = new Set();
  const citations = [];
  // Links in a citation's locator text, such as "Appendix C, p. 103".
  const locatorLinks = [];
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
    // Citations with a locator, several sources or a range, wherever the links
    // fall: [<a>1</a>, p. 3], <a>[3, p. 3]</a>, <a>[2, p. 181</a>; <a>6, p. 29]</a>,
    // [<a>16</a>, <a>17</a>], [<a>28</a> to <a>33</a>; <a>71</a>].
    // Each ";" part is a list of source numbers or ranges ("28 to 33" names two
    // sources), split at ", ", and ends at the first item that is not one:
    // "34, Chapter 2, p. 54" is source 34 and its locator. A bare number after the
    // first is a source, so [16, 17] with 17 unlinked fails, unless the page lists
    // that exact group in numericLocators: there [<a>2</a>, 1] is source 2, section 1.
    // A comma with no space is a thousands separator: [1,770 m] is no citation.
    for (const group of text.matchAll(/\[([^[\]]*)\]/g)) {
      const body = group[1];
      if (/^\d+$/.test(body) || !/^\s*\d+(\s*(to|–)\s*\d+)?\s*(;|,\s|$)/.test(body)) continue;
      const locator = numericLocators[page]?.includes(body.trim());
      const starts = [];
      let offset = group.index + 1;
      for (const part of body.split(';')) {
        let at = offset;
        for (const [i, item] of part.split(/,(?=\s)/).entries()) {
          const source = item.match(/^(\s*)(\d+)(?:(\s*(?:to|–)\s*)(\d+))?\s*$/);
          if (!source || (i > 0 && locator)) break;
          const start = at + source[1].length;
          starts.push(start);
          record(source[2], start);
          if (source[4]) {
            starts.push(start + source[2].length + source[3].length);
            record(source[4], starts.at(-1));
          }
          at += item.length + 1;
        }
        offset += part.length + 1;
      }
      for (const l of links) {
        if (l.start > group.index && l.end <= group.index + group[0].length
            && !starts.some(start => l.start <= start && l.end > start)) {
          locatorLinks.push({ text: text.slice(l.start, l.end).trim(), href: l.href });
        }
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
  return { ids, citations, locatorLinks };
}

test('citation parser reads locator and compound formats', () => {
  const found = html => inspect(html, 'x.html').citations;
  expect(found('<p><a href="#missing">[3, p. 3]</a></p>')).toEqual([{ label: '3', href: '#missing' }]);
  expect(found('<p>[<a href="#r1">1</a>, p. 3]</p>')).toEqual([{ label: '1', href: '#r1' }]);
  expect(found('<p><a href="#r2">[2, p. 181</a>; <a href="#r6">6, pp. 29-30]</a></p>'))
    .toEqual([{ label: '2', href: '#r2' }, { label: '6', href: '#r6' }]);
  expect(found('<p>[3, p. 3]; <a href="#r2">[2]</a></p>'))
    .toEqual([{ label: '2', href: '#r2' }, { label: '3', href: undefined }]);
  expect(found('<svg><text><a href="#r3">[3, p. 3]</a>; times [3, p. 3]</text></svg>'))
    .toEqual([{ label: '3', href: '#r3' }, { label: '3', href: undefined }]);
  expect(found('<p>Section <a href="#r4">[4, 3.2.1.1]</a></p>')).toEqual([{ label: '4', href: '#r4' }]);
  expect(found('<p>[<a href="#r28">28</a> to <a href="#r33">33</a>; <a href="#r71">71</a>]</p>'))
    .toEqual([{ label: '28', href: '#r28' }, { label: '33', href: '#r33' }, { label: '71', href: '#r71' }]);
  expect(found('<p>[<a href="#r16">16</a>, 17] and [1 to 4]</p>'))
    .toEqual([{ label: '16', href: '#r16' }, { label: '17', href: undefined },
      { label: '1', href: undefined }, { label: '4', href: undefined }]);
  expect(found('<p>[<a href="#r34">34</a>, Chapter 2, Phase 1, p. 54, and Appendix C, p. 103]</p>'))
    .toEqual([{ label: '34', href: '#r34' }]);
  expect(found('<p>[606 to 617 m], [1 - (1 - 0.4771) / 2.072] and [3, 7 and 8 i)]</p>'))
    .toEqual([{ label: '3', href: undefined }]);
  expect(inspect('<p>[<a href="#r34">34</a>, p. 54, and <a href="#prompt">Appendix C</a>, p. 103]</p>', 'x.html')
    .locatorLinks).toEqual([{ text: 'Appendix C', href: '#prompt' }]);
  const api = html => inspect(html, 'blog/api-6a-flanges-pressure-tension-bending.html').citations;
  expect(api('<p>[<a href="#r2">2</a>, 1] and [<a href="#r2">2</a>, 3]</p>'))
    .toEqual([{ label: '2', href: '#r2' }, { label: '2', href: '#r2' }, { label: '3', href: undefined }]);
  expect(found('<p>[see note], [a, b], [], [1,770 m] and [4,907 to 5,238 m]</p>')).toEqual([]);
});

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

// A locator names a part of the cited source. A link to this page's own
// sections, as "Appendix C" once pointed to the article's prompt, misleads.
test('citation locators do not link to sections of the citing page', () => {
  const faults = [];
  for (const [page, { locatorLinks }] of pages) {
    for (const { text, href } of locatorLinks) {
      if (href?.startsWith('#')) faults.push(page + ' locator "' + text + '" links to ' + href);
    }
  }
  expect(faults).toEqual([]);
});
