const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Run directly with Node, or through the offshore-wind-articles Jest project.
const test = typeof jest === 'undefined' ? require('node:test') : global.test;
const root = path.resolve(__dirname, '../..');
const blog = path.join(root, 'content/blog');
const cp = 'corrosion-and-cathodic-protection-of-wind-foundations.html';
const lcoe = 'what-floating-wind-costs-levelised-cost-walk-through.html';
const read = file => fs.readFileSync(path.join(blog, file), 'utf8');
const article = html => html.slice(html.indexOf('<article'), html.indexOf('</article>'));
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');

for (const file of [cp, lcoe]) {
  test(`${file} carries no internal review material`, () => {
    const html = read(file);
    for (const marker of [/draft for owner review/i, /\[link\]/, /For LinkedIn/, /class="signoff"/,
      /li-box/, /One part a week/, /\b(?:WIND|MPLNG|FX|ART)\d+\b/, /\br\d+, \d+ \w+ 20\d\d\b/]) {
      assert.doesNotMatch(html, marker);
    }
    assert.doesNotMatch(text(article(html)), /[–—]/);
  });

  test(`${file} links only to pages that exist`, () => {
    const hrefs = [...article(read(file)).matchAll(/href="([^"#]+?\.html)(?:#[^"]*)?"/g)]
      .map(match => match[1]).filter(href => !/^[a-z]+:/i.test(href));
    for (const href of hrefs) {
      assert.ok(fs.existsSync(path.resolve(blog, href)), `${file} links to missing ${href}`);
    }
  });
}

test('cathodic protection article keeps its anode counts consistent', () => {
  const body = text(article(read(cp)));
  // B401 [4.9.4]: final check on an anode shortened by 10%, 2.60 A each.
  assert.match(body, /2\.60 A/);
  assert.equal(Math.ceil(15671.3 / 250), 63);
  assert.equal(Math.ceil(159.0 / 2.60), 62);
  assert.equal(Math.ceil(229.3 / 3.706), 62);
  // The flooded inside is its own compartment and passes its initial check.
  assert.ok(46 * 3.706 >= 169.2);
  assert.ok(45 * 3.706 < 169.2);
  for (const claim of ['63 anodes of 250 kg', 'needs 27 anodes', 'needs 46 anodes',
    '109 anodes and 25.4 t', '54 inside and 117 in all', 'cut the count from 63 to 55']) {
    assert.ok(body.includes(claim), claim);
  }
  for (const row of [
    'Bare 128.8 15.67 63 62 62 63 Mass',
    'Coated, category II 64.7 7.87 32 11 45 45 Final',
    'Coated, category III 45.4 5.52 23 9 27 27 Final',
    'Freely flooded, B401 [3.3.7] (30 to 100 m values) 79.6 9.69 39 46 43 46 Initial',
  ]) {
    assert.ok(body.includes(row), row);
  }
  assert.ok(63 + 46 === 109 && 45 + 46 === 91 && 27 + 46 === 73);
});

test('levelised cost article code examples import what they use', () => {
  const html = article(read(lcoe));
  const code = [...html.matchAll(/<pre><code>([\s\S]*?)<\/code><\/pre>/g)].map(match => match[1]).join('\n');
  const imported = new Set([...code.matchAll(/^from [\w.]+ import \(?([\w, \n]+)\)?/gm)]
    .flatMap(match => match[1].split(/[,\s]+/).filter(Boolean)));
  for (const name of ['ProjectEconomics', 'FinancialParameters', 'CapexBreakdown', 'compute_lcoe',
    'base_case', 'run_sweep', 'DriverScenario', 'LeverChange']) {
    if (new RegExp(`\\b${name}\\(`).test(code)) assert.ok(imported.has(name), `${name} not imported`);
  }
  assert.doesNotMatch(code, /variant_lcoe\(v,/);
  assert.match(code, /'hull -25%', 173\.83/);
  assert.match(code, /# 74\.92/);
});
