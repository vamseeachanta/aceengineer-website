const fs = require('fs');
const path = require('path');
const {
  OG_BASE, WIDTH, HEIGHT, FACT_MAX, openingBullet, cardFact, pageTitle, metaContent,
  cardFields, applyCardMeta, readManifest, articlePages, imageNameFor,
} = require('../../scripts/og-cards');

const root = path.join(__dirname, '..', '..');
const page = ({ head = '', body = '' } = {}) => `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="description" content="A standfirst.">
    <meta property="og:image" content="https://www.aceengineer.com/assets/img/logo.png">
    <meta property="og:title" content="Pipe &amp; riser checks">
    <meta property="og:description" content="A standfirst.">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:description" content="A standfirst.">
${head}    <title>Pipe &amp; riser checks | AceEngineer</title>
</head>
<body><main><h1>Pipe &amp; riser checks</h1>${body}</main></body>
</html>
`;
const bullets = '<ul class="opening"><li>Rita capsized the hull <a href="#ref-3">[3]</a>.</li><li>Second.</li></ul>';
const entry = { image: 'pipe-checks.png', figure: 0, alt: 'Lead chart from the article: wall thickness by grade.' };

describe('opening bullet and card text', () => {
  test('takes the first bullet of the opening list without citation links', () => {
    expect(openingBullet(page({ body: bullets }))).toBe('Rita capsized the hull.');
  });

  test.each(['takeaway', 'lede', 'facts'])('recognises the %s list class', name => {
    expect(openingBullet(page({ body: `<ul class="${name}"><li>One fact.</li></ul>` }))).toBe('One fact.');
  });

  test('returns null when the page has no opening list', () => {
    expect(openingBullet(page({ body: '<ul><li>Contents</li></ul>' }))).toBeNull();
  });

  test('cuts a long bullet to its first sentence on the card only', () => {
    const long = `A thicker base reduces bending. ${'More detail follows here. '.repeat(8)}`.trim();
    expect(long.length).toBeGreaterThan(FACT_MAX);
    expect(cardFact(long)).toBe('A thicker base reduces bending.');
    expect(cardFact('USD 1.48 billion was written off.')).toBe('USD 1.48 billion was written off.');
  });

  test('page title drops the site suffix and decodes entities', () => {
    expect(pageTitle(page())).toBe('Pipe & riser checks');
  });

  test('image names follow the page path', () => {
    expect(imageNameFor('blog/anode-design-for-offshore-assets.html')).toBe('anode-design-for-offshore-assets.png');
    expect(imageNameFor('newsletter/topics/why-the-model-you-use-matters/index.html')).toBe('why-the-model-you-use-matters.png');
  });
});

describe('applyCardMeta', () => {
  const html = page({ body: bullets });
  const updated = applyCardMeta(html, cardFields(html, entry));

  test('points og:image and twitter:image at the card and states its size', () => {
    expect(metaContent(updated, 'og:image')).toBe(`${OG_BASE}pipe-checks.png`);
    expect(metaContent(updated, 'twitter:image')).toBe(`${OG_BASE}pipe-checks.png`);
    expect(metaContent(updated, 'og:image:width')).toBe(String(WIDTH));
    expect(metaContent(updated, 'og:image:height')).toBe(String(HEIGHT));
    expect(metaContent(updated, 'og:image:type')).toBe('image/png');
    expect(metaContent(updated, 'og:image:alt')).toBe(entry.alt);
  });

  test('uses the first bullet for og and twitter descriptions and keeps the meta description', () => {
    expect(metaContent(updated, 'og:description')).toBe('Rita capsized the hull.');
    expect(metaContent(updated, 'twitter:description')).toBe('Rita capsized the hull.');
    expect(metaContent(updated, 'description')).toBe('A standfirst.');
    expect(metaContent(updated, 'og:title')).toBe('Pipe & riser checks');
  });

  test('keeps the page description when there is no opening list', () => {
    const plain = page();
    const out = applyCardMeta(plain, cardFields(plain, entry));
    expect(metaContent(out, 'og:description')).toBe('A standfirst.');
  });

  test('is idempotent and leaves the rest of the page untouched', () => {
    expect(applyCardMeta(updated, cardFields(updated, entry))).toBe(updated);
    const strip = text => text.replace(/^\s*<meta [^>]*>\n?/gm, '');
    expect(strip(updated)).toBe(strip(html));
  });
});

describe('repository cards', () => {
  const manifest = readManifest();
  const entries = Object.entries(manifest);

  test('the manifest lists the charted article pages', () => {
    expect(entries.length).toBeGreaterThan(0);
    for (const [pagePath, item] of entries) {
      expect({ pagePath, image: item.image }).toEqual({ pagePath, image: imageNameFor(pagePath) });
      expect({ pagePath, alt: typeof item.alt === 'string' && item.alt.length > 20 }).toEqual({ pagePath, alt: true });
      expect({ pagePath, figure: Number.isInteger(item.figure) }).toEqual({ pagePath, figure: true });
    }
  });

  test('every card is a 1200 x 627 PNG', () => {
    for (const [pagePath, item] of entries) {
      const png = fs.readFileSync(path.join(root, 'assets/img/og', item.image));
      expect({ pagePath, signature: png.subarray(1, 4).toString() }).toEqual({ pagePath, signature: 'PNG' });
      expect({ pagePath, w: png.readUInt32BE(16), h: png.readUInt32BE(20) }).toEqual({ pagePath, w: WIDTH, h: HEIGHT });
    }
  });

  test('each source page carries its card tags (run npm run og:cards if this fails)', () => {
    for (const [pagePath, item] of entries) {
      const html = fs.readFileSync(path.join(root, 'content', pagePath), 'utf8');
      expect({ pagePath, inSync: applyCardMeta(html, cardFields(html, item)) === html }).toEqual({ pagePath, inSync: true });
    }
  });

  test('no charted article is left on the site logo (run npm run og:cards for a new article)', () => {
    const missing = articlePages(manifest).filter(pagePath => !manifest[pagePath]);
    expect(missing).toEqual([]);
  });
});
