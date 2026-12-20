#!/usr/bin/env node
// Check rendered markup so generated pages and includes follow the same rules.
const fs = require('node:fs');
const { Parser } = require('htmlparser2');
const postcss = require('postcss');
const { builtPages } = require('../build');

function declarations(node) {
  const values = new Map();
  node.walkDecls(({ prop, value }) => {
    values.set(prop.toLowerCase(), value.toLowerCase().replace(/\s+/g, ' ')
      .replace(/\s*,\s*/g, ',').replace(/\b0\./g, '.'));
  });
  return values;
}

// Derive component signatures from the shared rules. Ignore media queries,
// state selectors and generic single declarations like "display: flex".
// These specific spacing rules replaced repeated inline styles on detail pages.
const spacing = new Set(['.hero-compact', '.section-compact', '.reference-section', '.chip-list']);
const components = [];
for (const file of ['marketing', 'components', 'theme']) {
  const css = postcss.parse(fs.readFileSync(`assets/css/${file}.css`, 'utf8'));
  for (const rule of css.nodes) {
    if (rule.type !== 'rule') continue;
    const selectors = rule.selectors.filter(selector => /^\.[\w-]+$/.test(selector));
    const values = [...declarations(rule)];
    if (selectors.length && (values.length >= 2 || selectors.some(s => spacing.has(s)))) {
      components.push([selectors.join(' or '), values]);
    }
  }
}

// Also recognise retired versions whose colours or typography have changed.
for (const [selector, style] of Object.entries({
  '.section-eyebrow': 'text-transform:uppercase;letter-spacing:.08em;font-size:.85em',
  '.hero-description': 'font-size:1.05em;color:#52606d;margin:-6px 0 14px',
  '.hero-detail': 'text-align:left;margin-left:0',
  '.topics-section': 'padding:56px 0;background:#f8f9fa',
  '.reference-section.tinted': 'padding:48px 0;background:#f8f9fa',
  '.formula': 'border:1px solid #e3e8ee;padding:18px 22px;margin:18px 0',
  '.author-bio': 'background-color:#f8f9fa;padding:20px;margin-top:30px;border-radius:5px',
  '.btn-download': 'background:var(--clr-secondary);padding:.85rem 2rem;font-weight:600',
})) components.push([selector, [...declarations(postcss.parse(style))]]);

function lintPage(html) {
  const errors = [];
  let bodies = 0;
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (tag === 'body') {
        bodies++;
        if (!(attrs.class || '').split(/\s+/).includes('theme-page')) {
          errors.push('<body> needs class="theme-page"');
        }
      }
      if (!attrs.style) return;
      const actual = declarations(postcss.parse(attrs.style));
      for (const [selector, expected] of components) {
        // A matching margin in a different component is not a copy of a chip list.
        if (expected.length === 1 && actual.size !== 1) continue;
        if (expected.every(([prop, value]) => actual.get(prop) === value)) {
          errors.push(`<${tag}> inline style duplicates ${selector}`);
          break;
        }
      }
    },
  });
  parser.end(html);
  if (bodies !== 1) errors.push('Expected one <body>');
  return errors;
}

if (require.main === module) {
  const pages = builtPages();
  const errors = pages.flatMap(page =>
    lintPage(fs.readFileSync('dist/' + page, 'utf8')).map(message => page + ': ' + message));
  if (!pages.length || errors.length) {
    console.error('lint:theme FAIL\n' + errors.join('\n'));
    process.exitCode = 1;
  } else {
    console.log(`lint:theme PASS (${pages.length} pages)`);
  }
}

module.exports = { lintPage };
