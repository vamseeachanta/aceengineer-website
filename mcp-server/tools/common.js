'use strict';

const { PUBLISHER_EDITIONS } = require('../editions');

const SITE = 'https://www.aceengineer.com';

/**
 * The inputs are well formed but outside what the method covers. The message
 * goes back to the caller and must not repeat input values.
 */
class RefusedInput extends Error {}

/**
 * edition_basis (issue #374): which edition of a cited standard the tool follows.
 * Use followsEdition only where the clause was checked against that edition, the record of the
 * check is named in the tool module. The later edition comes from ../editions.js, with the
 * publisher's URL and the date checked. Otherwise use EDITION_NOT_ESTABLISHED. Never guess an edition.
 */
const EDITION_NOT_ESTABLISHED = 'The edition was not established. Do not cite a clause from this result without checking it.';

function followsEdition(standard, edition) {
  const publisher = PUBLISHER_EDITIONS[standard];
  if (!publisher || !publisher.edition) throw new Error(`No publisher edition recorded for ${standard}`);
  return `Follows ${standard} ${edition}. A later edition (${publisher.edition}) exists and was not checked.`;
}

module.exports = { SITE, RefusedInput, EDITION_NOT_ESTABLISHED, followsEdition };
