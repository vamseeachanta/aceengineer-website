const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');

// The workability from a wave scatter diagram article (PR #263): its reference
// to the MCP golden case must not 404, and the MCP product is named Deckhand.
const root = path.resolve(__dirname, '../..');
const slug = 'workability-from-a-wave-scatter-diagram';
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const doc = html => new JSDOM(html).window.document;
const article = doc(read(`content/blog/${slug}.html`));
const index = doc(read('content/blog/index.html'));

test('reference 3 is pinned to a commit and holds the Table 1 case at 90%', () => {
  const href = article.querySelector('#ref-3 a').getAttribute('href');
  const m = href.match(/^https:\/\/github\.com\/vamseeachanta\/aceengineer-website\/blob\/([0-9a-f]{40})\/(.+)$/);
  expect(m).not.toBeNull();
  const [, sha, file] = m;
  let text;
  try {
    text = execFileSync('git', ['show', `${sha}:${file}`], { cwd: root, encoding: 'utf8' });
  } catch {
    // A shallow checkout may lack the pinned commit; the file must then exist in the tree.
    text = read(file);
  }
  const data = JSON.parse(text);
  const cases = Array.isArray(data) ? data : data.cases;
  const hit = cases.find(c => c.label === 'unequal counts with Hs equal to the column limit');
  expect(hit.arguments).toEqual({ Hs: [1, 2], Tp: [6, 8, 10], counts: [[12, 3, 5], [1, 7, 2]], limits: [1, 2, 1.5] });
  expect(hit.outcome.result.operability_pct).toBe(90);
  // Same arithmetic: (12 + 3 + 7 + 5) / 30 = 27 / 30.
  expect((100 * (12 + 3 + 7 + 5)) / (12 + 3 + 5 + 1 + 7 + 2)).toBe(90);
});

test('the MCP product is named Deckhand in the article and the blog index', () => {
  for (const text of [article.body.textContent, index.body.textContent]) {
    const bare = text.replace(/Deckhand, the AceEngineer MCP server/g, '');
    expect(bare).not.toMatch(/AceEngineer MCP/i);
  }
  expect(article.querySelector('a[href="/mcp/"]').textContent).toMatch(/^Deckhand/);
});

test('the blog index keeps the topic section first and lists the article under offshore installation', () => {
  const topics = index.querySelector('section.article-topics');
  const offshore = [...topics.querySelectorAll('details')]
    .find(d => d.querySelector('summary').textContent === 'Offshore installation, incidents and safety');
  expect(offshore.querySelector(`a[href="${slug}.html"]`)).not.toBeNull();
  const card = index.querySelector(`.blog-post h2 a[href="${slug}.html"]`).closest('.blog-post');
  expect(topics.compareDocumentPosition(card) & 4).toBeTruthy(); // card follows the topic section
  expect(card.previousElementSibling).toBe(topics);
});
