'use strict';

const fs = require('node:fs');

function changedFiles() {
  const file = process.env.VISUAL_CHANGED_FILES;
  return file ? fs.readFileSync(file, 'utf8').split('\0').filter(Boolean) : null;
}

// Direct pages use their output path. The drilldown and capability detail
// are generated, and the missing URL exercises the site's 404 document.
function affectsPage(file, page) {
  const source = page.id === 'not-found' ? '/404.html' : page.path;
  if (file.startsWith('content/') && !file.startsWith('content/partials/')) {
    return file === 'content' + source;
  }
  if (file === 'content/partials/service-page.html') return page.path.startsWith('/services/');
  if (['content/partials/service-samples.html', 'content/partials/scope-invitation.html'].includes(file)) {
    return page.id === 'home' || page.path.startsWith('/services/');
  }
  if (file === 'content/partials/sloshing-capability-nav.html') return page.id === 'report';
  if (file === '404.html') return page.id === 'not-found';
  if (file === 'scripts/build-drilldown.js' || file === 'scripts/templates/dc-drilldown.html'
      || file.endsWith('__dc_bores.json')) return page.id === 'capability-drilldown';
  if (['config/capabilities.yaml', 'scripts/render-capabilities.js', 'scripts/hf-fetch.js',
    'assets/js/capabilities-refresh.js'].includes(file) || file.startsWith('data/hf-cache/')) {
    return ['capabilities-index', 'capability-detail'].includes(page.id);
  }
  if (file === 'assets/data/module-catalogue-summary.json') return page.id === 'home';
  if (file.startsWith('assets/data/sloshing/') || file.startsWith('config/sloshing-')) {
    return page.id === 'report';
  }
  if (file === 'tests/visual/pages.spec.js' || file === 'tests/visual/selection.js') return true;
  if (/^(\.github|docs|mcp-server|api|plugins|tests|scripts\/mcp|scripts\/ci)\//.test(file)
      || file.startsWith('scripts/mcp-') || file.endsWith('.md')) return false;

  // Shared partials, styles, brand, build, dependencies and unknown inputs
  // can affect every page. Prefer extra comparisons to a missed regression.
  return true;
}

// A source edit selects all shots for that page. A baseline edit alone
// selects the exact PNG and viewport, even if the file was deleted.
function selectShot(changes, page, name) {
  if (!changes || changes.some(file => affectsPage(file, page))) return () => true;
  const shots = changes.filter(file => file.startsWith('tests/visual/__screenshots__/')
    && file.endsWith('/' + name + '.png'));
  if (!shots.length) return null;
  return project => shots.includes(`tests/visual/__screenshots__/${project}/${name}.png`);
}

module.exports = { changedFiles, selectShot };
