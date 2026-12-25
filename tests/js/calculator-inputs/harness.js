/**
 * Loads a calculator page as a real document (classic scripts in order, as in
 * npv-browser.test.js) for the bad-input tests of PRO-124. Only the page's own
 * assets/js scripts are served; Plotly and analytics are stubbed.
 */

const fs = require('fs');
const path = require('path');
const { fileURLToPath, pathToFileURL } = require('url');
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..', '..', '..');

async function loadPage(page, options = {}) {
  let html = fs.readFileSync(path.join(ROOT, 'content', 'calculators', page), 'utf8');
  html = html.replace(/\{\{ rootPath \}\}/g, '../').replace(/<include[^>]*><\/include>/g, '');

  class OwnScriptsOnly extends ResourceLoader {
    fetch(url) {
      const file = fileURLToPath(url.split('?')[0]);
      if (/[\\/]assets[\\/]js[\\/][\w.-]+\.js$/.test(file) && !/plotly/.test(file) && fs.existsSync(file)) {
        return Promise.resolve(fs.readFileSync(file));
      }
      return Promise.resolve(Buffer.from(''));
    }
  }

  const virtualConsole = new VirtualConsole();
  const errors = [];
  virtualConsole.on('jsdomError', (e) => errors.push(e.message));
  const plots = [];
  const dom = new JSDOM(html, {
    // The built page sits at calculators/<page>, so ../assets/js resolves to the repository's assets/js.
    url: pathToFileURL(path.join(ROOT, 'calculators', page)).href,
    runScripts: 'dangerously',
    resources: new OwnScriptsOnly(),
    virtualConsole,
    pretendToBeVisual: true,
    beforeParse(w) {
      w.gtag = function () {};
      w.alert = function (m) { errors.push('alert: ' + m); };
      const draw = (el) => {
        const node = typeof el === 'string' ? w.document.getElementById(el) : el;
        plots.push(node && node.id);
        if (node) node.setAttribute('data-plotted', '1');
        return Promise.resolve();
      };
      w.Plotly = {
        newPlot: draw, react: draw, plot: draw, restyle() {}, relayout() {}, Plots: { resize() {} },
        purge(el) { const node = typeof el === 'string' ? w.document.getElementById(el) : el; if (node) node.removeAttribute('data-plotted'); },
      };
      if (options.beforeParse) options.beforeParse(w);
    },
  });
  await new Promise((resolve) => {
    if (dom.window.document.readyState === 'complete') resolve();
    else dom.window.addEventListener('load', () => resolve());
  });
  await new Promise((r) => setTimeout(r, 20));
  return { window: dom.window, document: dom.window.document, errors, plots };
}

/** Sets a field as a person would: the value, then input and change events. */
function setField(ctx, id, value, { badInput = false } = {}) {
  const w = ctx.window;
  const el = ctx.document.getElementById(id);
  if (!el) throw new Error(`no field #${id}`);
  if (badInput) {
    // A browser holds unreadable text in a number field as value "" with validity.badInput.
    el.value = '';
    Object.defineProperty(el, 'validity', { configurable: true, get: () => ({ badInput: true, valid: false }) });
  } else {
    if (Object.getOwnPropertyDescriptor(el, 'validity')) delete el.validity;
    el.value = String(value);
  }
  el.dispatchEvent(new w.Event('input', { bubbles: true }));
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
}

function click(ctx, selector) {
  const el = ctx.document.querySelector(selector);
  if (!el) throw new Error(`no element ${selector}`);
  el.dispatchEvent(new ctx.window.MouseEvent('click', { bubbles: true }));
}

/** The visible refusal box text, or '' when no refusal is shown. */
function refusalText(ctx, boxId) {
  const el = ctx.document.getElementById(boxId);
  if (!el || el.hidden || el.style.display === 'none') return '';
  return el.textContent.replace(/\s+/g, ' ').trim();
}

function text(ctx, id) {
  const el = ctx.document.getElementById(id);
  return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
}

module.exports = { loadPage, setField, click, refusalText, text, ROOT };
