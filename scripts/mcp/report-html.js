'use strict';

const { PUBLISHER_EDITIONS } = require('../../mcp-server/editions');

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

// followsEdition in tools/common names the document twice only when it was
// renumbered. Keep the edition saved with the run, even if the catalogue changes.
// Only link an exact match to a publisher URL from the local catalogue.
function uncheckedEdition(method) {
  const match = method.edition_basis?.match(/^(Follows .+?\.) A later edition \((.+)\) exists and was not checked\.$/);
  if (!match) return null;
  const [, used, edition] = match;
  const standards = Object.keys(PUBLISHER_EDITIONS);
  const successor = standards.find(code => edition.startsWith(code + ' '));
  const code = successor || standards.find(name => used.startsWith(`Follows ${name} `));
  const label = successor || !code ? edition : `${code} ${edition}`;
  const publisher = PUBLISHER_EDITIONS[code];
  const url = publisher?.edition && label === `${code} ${publisher.edition}` ? publisher.url : null;
  return { used, label, url };
}

function linkedEdition(text, edition) {
  if (!edition?.url) return escape(text);
  const label = escape(edition.label);
  return escape(text).replace(label, () => `<a href="${escape(edition.url)}">${label}</a>`);
}

module.exports = { escape, uncheckedEdition, linkedEdition };
