'use strict';

const fs = require('node:fs');
const path = require('node:path');

function builtRoute(dist, file, paths = path) {
  return '/' + paths.relative(dist, file).split(paths.sep).join('/');
}

function changedFiles() {
  const file = process.env.VISUAL_CHANGED_FILES;
  if (!file) return null; // Main, nightly, manual or a failed diff.
  try {
    const data = fs.readFileSync(file, 'utf8');
    const files = data.split('\0');
    if (files.pop() === '' && files.length && files.every(Boolean)) return files;
  } catch (error) {
    console.warn(`Cannot read visual diff: ${error.message}`);
  }
  return null; // Empty or truncated input must not suppress comparisons.
}

function sourceUses(route, token) {
  const source = 'content' + route;
  return fs.existsSync(source) && fs.readFileSync(source, 'utf8').includes(token);
}

// Use the same routes for screenshots and the link crawl. Generated pages
// have no direct source under content/. Unknown inputs can affect every page.
function affectsPage(file, route) {
  if (file.startsWith('content/') && !file.startsWith('content/partials/') && file.endsWith('.html')) {
    return file === 'content' + route;
  }
  if (file === 'content/partials/service-page.html') return route.startsWith('/services/');
  if (file === 'content/partials/service-samples.html') {
    return route === '/index.html' || route.startsWith('/services/');
  }
  if (file === 'content/partials/scope-invitation.html') {
    return route.startsWith('/services/') || sourceUses(route, 'partials/scope-invitation.html');
  }
  if (file === 'assets/data/module-catalogue-summary.json') return sourceUses(route, 'moduleSummary.');
  if (file === '404.html') return route === '/404.html';
  if (file === 'scripts/build-drilldown.js') {
    return ['/capabilities/dc-drilldown.html', '/capabilities/dc-qaqc-hub.html'].includes(route);
  }
  if (file === 'scripts/templates/dc-drilldown.html') {
    return route === '/capabilities/dc-drilldown.html';
  }
  if (['config/capabilities.yaml', 'scripts/render-capabilities.js', 'scripts/hf-fetch.js',
    'assets/js/capabilities-refresh.js'].includes(file) || file.startsWith('data/hf-cache/')) {
    return route.startsWith('/capabilities/');
  }
  if (file === 'content/partials/sloshing-capability-nav.html'
      || file.startsWith('assets/data/sloshing/') || file.startsWith('config/sloshing-')) {
    return route.startsWith('/reports/sloshing');
  }
  if (file.startsWith('mcp-server/')) return route === '/mcp/index.html';
  if (file.startsWith('tests/visual/')) return !file.startsWith('tests/visual/__screenshots__/');
  if (/^(\.github|docs|api|plugins|tests|scripts\/mcp|scripts\/ci)\//.test(file)
      || file.startsWith('scripts/mcp-') || file.endsWith('.md')) return false;
  return true;
}

// A source edit selects all shots for that page. A baseline edit alone
// selects the exact PNG and viewport, even if the file was deleted.
function selectShot(changes, page, name) {
  const route = page.id === 'not-found' ? '/404.html' : page.path;
  if (!changes || changes.some(file => affectsPage(file, route))) return () => true;
  const shots = changes.filter(file => file.startsWith('tests/visual/__screenshots__/')
    && file.endsWith('/' + name + '.png'));
  if (!shots.length) return null;
  return project => shots.includes(`tests/visual/__screenshots__/${project}/${name}.png`);
}

module.exports = { builtRoute, changedFiles, affectsPage, selectShot };
