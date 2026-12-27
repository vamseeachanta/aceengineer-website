'use strict';

const { PUBLISHER_EDITIONS } = require('../editions');

const SITE = 'https://www.aceengineer.com';

/**
 * The inputs are well formed but outside what the method covers. The message goes back to the
 * caller only (it is never logged). It names the inputs concerned and says what to change; the
 * server adds the values received for the top-level inputs it names (server.js, receivedLine).
 * It must not repeat code_values or long texts.
 */
class RefusedInput extends Error {}

/**
 * edition_basis (issue #374): which edition of a cited standard the tool follows.
 * Use followsEdition only where the clause was checked against that edition, the record of the
 * check is named in the tool module. The later edition comes from ../editions.js, with the
 * publisher's URL and the date checked. Give successor where the publisher has renumbered the
 * standard since the edition that was read. Otherwise use EDITION_NOT_ESTABLISHED. Never guess an edition.
 */
const EDITION_NOT_ESTABLISHED = 'The edition was not established. Do not cite a clause from this result without checking it.';

// A reference that opens with the designation of a standards body cites a standard. Papers, textbooks and the
// calculation library are not standards (issue #374).
const STANDARD_BODIES = 'API|DNV|DNVGL|DET NORSKE VERITAS|ISO|EN|BS|IEC|ASME|ASTM|AISC|AWS|AGA|ABS|NORSOK|NACE|AMPP|PIANC';
const STANDARD_DESIGNATION = new RegExp(`^(${STANDARD_BODIES})\\b`, 'i');

function followsEdition(standard, edition, successor) {
  const current = successor || standard;
  const publisher = PUBLISHER_EDITIONS[current];
  if (!publisher || !publisher.edition) throw new Error(`No publisher edition recorded for ${current}`);
  const later = successor ? `${successor} ${publisher.edition}` : publisher.edition;
  return `Follows ${standard} ${edition}. A later edition (${later}) exists and was not checked.`;
}

/** The line for one call. tool.editionBasis is a string, or a function of the arguments where the inputs decide it. */
function editionBasisFor(tool, args) {
  return typeof tool.editionBasis === 'function' ? tool.editionBasis(args) : tool.editionBasis;
}

// These revisions identify the source used for each worked example.
// The running server reports its own revision in code.commit.
function digitalmodelExample(section) {
  return {
    code_id: 'digitalmodel', publisher: 'digitalmodel', revision: '5b20ebaf1636a11b0093d25e7dba196b20ca1df6',
    section, wiki_path: 'wikis/engineering/wiki/sources/digitalmodel-examples.md', source_sibling: 'generic',
    note: 'Worked example for the calculation at the cited digitalmodel revision.',
  };
}

function websiteExample(section) {
  return {
    code_id: 'aceengineer-website', publisher: 'aceengineer-website', revision: '12e8cbbab535bcf4321e11b54e4619237cbd2b5e',
    section, wiki_path: 'wikis/engineering/wiki/sources/aceengineer-website-examples.md', source_sibling: 'generic',
    note: 'Worked example at the cited website revision.',
  };
}

// Replace shared schema objects by local references only in tools/list.
// Validation and the input echo still walk the original, expanded schema.
function listSchema(schema, definitions) {
  const refs = new Map(Object.entries(definitions).map(([key, value]) => [value, { $ref: `#/$defs/${key}` }]));
  const listed = JSON.parse(JSON.stringify(schema, (_, node) => refs.get(node) || node));
  return { ...listed, $defs: definitions };
}

module.exports = {
  listSchema, SITE, RefusedInput, EDITION_NOT_ESTABLISHED, STANDARD_BODIES, STANDARD_DESIGNATION, followsEdition, editionBasisFor,
  digitalmodelExample, websiteExample,
};
