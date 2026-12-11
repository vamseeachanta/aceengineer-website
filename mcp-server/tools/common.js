'use strict';

const SITE = 'https://www.aceengineer.com';

/**
 * The inputs are well formed but outside what the method covers. The message
 * goes back to the caller and must not repeat input values.
 */
class RefusedInput extends Error {}

module.exports = { SITE, RefusedInput };
