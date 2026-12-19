'use strict';

const SITE = 'https://www.aceengineer.com';

/**
 * The inputs are well formed but outside what the method covers. The message
 * goes back to the caller and must not repeat input values.
 */
class RefusedInput extends Error {}

/**
 * edition_basis (issue #374): which edition of a cited API or DNV standard the tool follows.
 * Use followsEdition only where the clause was checked against that edition, the record of the
 * check can be named, and the later edition was read on the publisher's page (URL and date in
 * the tool module). Otherwise use EDITION_NOT_ESTABLISHED. Never guess an edition.
 */
const EDITION_NOT_ESTABLISHED = 'The edition was not established. Do not cite a clause from this result without checking it.';

function followsEdition(standard, edition, laterEdition) {
  return `Follows ${standard} ${edition}. A later edition (${laterEdition}) exists and was not checked.`;
}

module.exports = { SITE, RefusedInput, EDITION_NOT_ESTABLISHED, followsEdition };
