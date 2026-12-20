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

module.exports = { SITE, RefusedInput, EDITION_NOT_ESTABLISHED, followsEdition, editionBasisFor };
