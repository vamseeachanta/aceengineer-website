'use strict';

// The kind of client behind a tool call, for the usage log: one value from a short fixed list.
// It is worked out from the x-ace-client header or the product name at the start of the
// User-Agent. Nothing else of either header is kept, logged or returned.

const CLIENTS = Object.freeze(['ci', 'desk', 'claude', 'codex', 'gemini', 'other']);
const CLIENT_HEADER = 'x-ace-client';
// Longer values are not read at all and count as other.
const MAX_HEADER_CHARS = 32;
const MAX_AGENT_CHARS = 512;
// User-Agent product names (lower case) that name an assistant. Prefix match on the product only.
const PRODUCT_PREFIXES = [['claude', 'claude'], ['codex', 'codex'], ['gemini', 'gemini']];

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

function fromHeader(value) {
  if (typeof value !== 'string' || value.length > MAX_HEADER_CHARS) return null;
  const name = value.trim().toLowerCase();
  return CLIENTS.includes(name) ? name : null;
}

function fromUserAgent(value) {
  if (typeof value !== 'string' || value.length > MAX_AGENT_CHARS) return null;
  const product = value.trimStart().split(/[\s/;(]/, 1)[0].toLowerCase();
  if (!product) return null;
  const match = PRODUCT_PREFIXES.find(([prefix]) => product.startsWith(prefix));
  return match ? match[1] : null;
}

/** One of CLIENTS for these request headers (lower-case names, as Node gives them). */
function clientClass(headers = {}) {
  return fromHeader(first(headers[CLIENT_HEADER])) || fromUserAgent(first(headers['user-agent'])) || 'other';
}

module.exports = { CLIENTS, CLIENT_HEADER, MAX_HEADER_CHARS, MAX_AGENT_CHARS, clientClass };
