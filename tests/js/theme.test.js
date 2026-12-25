const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const postcss = require('postcss');
const { lintPage } = require('../../scripts/lint-theme');
const { builtPages } = require('../../build');

const read = file => fs.readFileSync(file, 'utf8');

test('theme.css owns the palette and all legacy component tokens are aliases', () => {
  const blocks = [];
  for (const file of ['marketing', 'components', 'theme']) {
    const css = postcss.parse(read(`assets/css/${file}.css`));
    css.walkRules(':root', rule => blocks.push({ file, rule }));
  }
  expect(blocks.map(({ file }) => file)).toEqual(['theme']);
  const tokens = new Map();
  blocks[0].rule.walkDecls(decl => tokens.set(decl.prop, decl.value));
  for (const name of ['ink', 'body', 'muted', 'accent', 'line', 'chip', 'surface', 'surface-alt',
    'radius', 'radius-sm', 'shadow']) {
    const value = tokens.get('--ace-' + name);
    expect(value).toMatch(/^var\(--(?!ace-)[\w-]+\)$/);
    expect(tokens.has(value.slice(4, -1))).toBe(true);
  }
});

test('the theme lint covers every built page including generated and copied documents', () => {
  const pages = builtPages();
  expect(pages).toContain('index.html');
  const errors = pages.flatMap(page => lintPage(read('dist/' + page)).map(message => ({ page, message })));
  expect(errors).toEqual([]);
});

test('lint checks class tokens on actual body tags and ignores examples inside comments and scripts', () => {
  expect(lintPage('<body class="theme-page-old">')).toEqual([expect.stringContaining('theme-page')]);
  expect(lintPage(`<style>/* <body> */</style><body class="rpt theme-page">
    <script>const sample = '<p style="text-transform:uppercase;letter-spacing:.08em;font-size:.85em">';</script>
    <p style="max-width:800px">Example</p></body>`)).toEqual([]);
});

test.each([
  ['.section-eyebrow', 'font-size:0.85em; color:#6b7785; letter-spacing:0.08em; text-transform: uppercase'],
  ['.topics-section', 'background: #f8f9fa; padding: 56px 0;'],
  ['.section-compact', 'padding: 40px 0;'],
  ['.hero-compact', 'padding-bottom: 36px'],
  ['.related-section', 'text-align:center; padding:48px 0; margin:1em'],
  ['.faq', 'color:red; padding:14px 18px; border:1px solid var(--hairline); border-radius:var(--radius-sm); background:var(--bg);max-width:820px; margin:0 auto 12px'],
])('lint identifies inline copies of %s regardless of order and spacing', (name, style) => {
  expect(lintPage(`<body class="theme-page"><p style='${style}'></p></body>`))
    .toEqual([expect.stringContaining(name)]);
});

test.each(['energy', 'faq', '404'])('%s uses the shared chrome', page => {
  const doc = new JSDOM(read(`dist/${page}.html`)).window.document;
  expect(doc.querySelector('nav.theme-nav')).not.toBeNull();
  expect(doc.querySelectorAll('footer')).toHaveLength(1);
  expect(doc.querySelector('main#main + footer.footer-section .footer-legal')).not.toBeNull();
  if (page === '404') {
    expect(doc.querySelector('link[rel="stylesheet"]').getAttribute('href')).toBe('/assets/css/styles.min.css');
  }
});

test('standard and solution heroes share the breadcrumb component', () => {
  for (const page of ['standards/api-579-fitness-for-service', 'solutions/floating-marine']) {
    const doc = new JSDOM(read(`dist/${page}.html`)).window.document;
    const crumb = doc.querySelector('.hero-section .section-eyebrow');
    expect(crumb.querySelector('a').getAttribute('href')).toBe('index.html');
    expect(crumb.closest('section').querySelector('[style]')).toBeNull();
  }
});
