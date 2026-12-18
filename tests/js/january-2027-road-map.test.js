// January 2027 road map article: the inline figure is the script's output, and every
// link to this site points at a page that exists in content/ (drafts are named, not linked).
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const page = fs.readFileSync(path.join(root, 'content/blog/january-2027-road-map.html'), 'utf8');
const svg = fs.readFileSync(path.join(root, 'assets/articles/january-2027-road-map/january-2027-releases.svg'), 'utf8');

test('Figure 1 inline SVG matches the generated file', () => {
  const inline = page.match(/<!-- fig1:start -->\n([\s\S]*?)<!-- fig1:end -->/);
  expect(inline).not.toBeNull();
  expect(inline[1]).toBe(svg);
});

test('every aceengineer.com link resolves to a source page', () => {
  const links = [...page.matchAll(/href="https:\/\/www\.aceengineer\.com\/([^"#]*)/g)].map(m => m[1]);
  expect(links.length).toBeGreaterThan(10);
  for (const link of links) {
    const target = link === '' || link.endsWith('/') ? path.join(link, 'index.html') : link;
    expect({ link, exists: fs.existsSync(path.join(root, 'content', target)) }).toEqual({ link, exists: true });
  }
});

test('no internal paths, hostnames or pull request numbers in the article text', () => {
  const text = page.slice(page.indexOf('<body>'));
  expect(text).not.toMatch(/\/home\/|\/mnt\/|ws014|ace-linux|gpu-claw|spark-|PR #\d+|#\d{3,4}\b/i);
});
