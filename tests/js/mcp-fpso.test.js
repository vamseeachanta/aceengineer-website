'use strict';

const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { loadTools } = require('../../mcp-server/catalog');
const { renderField } = require('../../scripts/mcp/fpso');

const read = file => fs.readFileSync(file, 'utf8');
const page = new JSDOM(read('dist/mcp/fpso.html'), { url: 'https://www.aceengineer.com/mcp/fpso.html' }).window.document;
const parts = ['well', 'flowline', 'manifold', 'riser', 'mooring', 'deck', 'hull', 'offloading', 'tanker'];

test('the FPSO drawing and labels reach the same plain sections without scripts', () => {
  for (const selector of ['svg a', '.pin']) {
    const targets = [...page.querySelectorAll(selector)].map(a => a.getAttribute('href').slice(1));
    expect(new Set(targets)).toEqual(new Set(parts));
  }
  for (const id of parts) {
    const part = page.getElementById(id);
    expect(part.querySelector('p').textContent).toBeTruthy();
    expect(part.querySelectorAll('li')).toHaveLength(2);
    for (const li of part.querySelectorAll('li')) {
      expect(li.querySelector('a[data-cta="tool"]') !== null || li.textContent.includes('no tool yet')).toBe(true);
    }
  }
});

test('FPSO links resolve to live guides, local fragments and both referring pages', () => {
  const live = new Set(loadTools().map(tool => tool.name));
  for (const a of page.querySelectorAll('main a[href], main use[href]')) {
    const url = new URL(a.getAttribute('href'), page.URL);
    if (url.hostname === 'github.com' && !a.dataset.cta) {
      expect(url.pathname).toBe('/vamseeachanta/aceengineer-website/tree/main/tests/js/fixtures/mcp-golden');
    } else if (url.hostname === 'github.com') {
      const name = a.textContent;
      expect(live.has(name)).toBe(true);
      expect(url.pathname).toBe(`/vamseeachanta/aceengineer-website/blob/main/docs/mcp/tools/${name}.md`);
      expect(read(`docs/mcp/tools/${name}.md`)).toContain(name);
      expect(a.dataset.src).toBe('src_web_fpso_' + a.closest('section').id);
    } else {
      expect(url.origin).toBe(new URL(page.URL).origin);
      const target = url.pathname.replace(/\/$/, '/index.html');
      expect(fs.existsSync('dist' + target)).toBe(true);
      if (url.hash) {
        const doc = target === '/mcp/fpso.html' ? page : new JSDOM(read('dist' + target)).window.document;
        expect(doc.getElementById(url.hash.slice(1))).not.toBeNull();
      }
    }
  }
  for (const route of ['/mcp/', '/solutions/floating-marine.html']) {
    const url = new URL(route, page.URL);
    const doc = new JSDOM(read('dist' + route.replace(/\/$/, '/index.html')), { url: url.href }).window.document;
    expect([...doc.querySelectorAll('main a')].some(a => a.href === page.URL)).toBe(true);
    expect([...page.querySelectorAll('header a')].some(a => a.href === url.href)).toBe(true);
  }
});

test('every FPSO guide displays a rounded result from its own golden case', () => {
  const links = page.querySelectorAll('[data-cta="tool"]');
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) {
    const golden = JSON.parse(read(`tests/js/fixtures/mcp-golden/${link.textContent}.json`));
    const field = link.nextElementSibling.dataset.result;
    const value = field.split('.').reduce((obj, key) => obj[key], golden.cases[0].outcome.result);
    const shown = parseFloat(link.nextElementSibling.textContent.replaceAll(',', ''));
    expect(shown).toBe(Number(value.toPrecision(4)));
  }
});

test('retiring a tool removes its link and result but keeps the question', () => {
  const { sections } = renderField(loadTools().filter(t => t.name !== 'well_path'));
  const well = new JSDOM(sections).window.document.getElementById('well');
  expect(well.textContent).not.toContain('well_path');
  expect(well.querySelector('li').textContent).toMatch(/vertical depth.*no tool yet/);
  expect(well.querySelector('li').querySelector('strong')).toBeNull();
  expect(well.querySelector('a').textContent).toBe('decline_and_eur');
});
