// Elements jsdom hides through its own stylesheet (browser/default-stylesheet.js).
const HIDDEN_BY_DEFAULT = '[hidden], head, meta, title, link, style, script, template, '
  + 'noframes, datalist, param, rp, input, dialog';
const HIDING = /display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)/i;

function hidingSelectors(rules, out = []) {
  for (const rule of rules) {
    if (rule.cssRules) hidingSelectors(rule.cssRules, out);
    if (rule.selectorText && HIDING.test(rule.style?.cssText || '')) out.push(rule.selectorText);
  }
  return out;
}

/**
 * Descendants of root that CSS hides: the outermost ones, whose removal takes
 * every hidden element with it. getComputedStyle still decides each case, but
 * jsdom tests every rule on every call, so only elements that some hiding rule
 * or inline style could reach are asked.
 */
function hiddenElements(root) {
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const hidden = node => {
    const style = view.getComputedStyle(node);
    return style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility);
  };
  // Visibility is inherited, so a hidden root can hide descendants no rule names.
  if (['hidden', 'collapse'].includes(view.getComputedStyle(root).visibility)) {
    return [...root.querySelectorAll('*')].filter(hidden);
  }
  const candidates = new Set(root.querySelectorAll(HIDDEN_BY_DEFAULT));
  for (const node of root.querySelectorAll('[style]')) {
    if (HIDING.test(node.style.cssText)) candidates.add(node);
  }
  for (const selector of hidingSelectors([...doc.styleSheets].flatMap(sheet => [...sheet.cssRules]))) {
    try {
      for (const node of root.querySelectorAll(selector)) candidates.add(node);
    } catch { /* jsdom ignores a rule whose selector it cannot parse */ }
  }
  return [...candidates].filter(hidden);
}

module.exports = { hiddenElements };
