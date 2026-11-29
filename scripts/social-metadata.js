const { parseDocument, DomUtils } = require('htmlparser2');
const { escapeHtml } = require('./render-capabilities');

// Edit only the missing head fields. Re-serializing a standalone report could
// also change its inline JavaScript, styles, or data.
function addSocialMetadata(html, defaultImage) {
  const tree = parseDocument(html, { withStartIndices: true, withEndIndices: true });
  const head = DomUtils.findOne(node => node.name === 'head', tree.children);
  const title = head?.children.find(node => node.name === 'title');
  if (!title) throw new Error('Social metadata requires a page title');
  const canonical = head.children.find(node => node.name === 'link' &&
    node.attribs.rel?.toLowerCase().split(/\s+/).includes('canonical'));
  const fields = new Map();
  for (const node of head.children.filter(node => node.name === 'meta')) {
    const key = (node.attribs.name || node.attribs.property || '').toLowerCase();
    if (!fields.get(key)?.attribs.content?.trim()) fields.set(key, node);
  }

  const image = fields.get('og:image')?.attribs.content?.trim() || defaultImage;
  const defaults = {
    'og:title': DomUtils.textContent(title),
    'og:description': fields.get('description')?.attribs.content,
    'og:type': 'website',
    'og:url': canonical?.attribs.href,
    'og:image': image,
    'twitter:card': image ? 'summary_large_image' : 'summary',
  };
  const additions = [];
  const edits = [];
  for (const [key, value] of Object.entries(defaults)) {
    const existing = fields.get(key);
    if (existing?.attribs.content?.trim() || !value) continue;
    const attribute = key === 'twitter:card' ? 'name' : 'property';
    const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
    if (existing) edits.push({ start: existing.startIndex, end: existing.endIndex + 1, tag });
    else additions.push(tag);
  }
  if (additions.length) {
    edits.push({ start: title.startIndex, end: title.startIndex, tag: additions.join('\n') + '\n' });
  }
  for (const { start, end, tag } of edits.sort((a, b) => b.start - a.start)) {
    html = html.slice(0, start) + tag + html.slice(end);
  }
  return html;
}

module.exports = { addSocialMetadata };
