'use strict';

// Digests shared by the server and scripts/mcp-review.js, so that both hash a result the same way.
// They are plain SHA-256 values, not signatures: anybody can compute them.

const crypto = require('crypto');

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256Of(value) {
  return `sha256:${crypto.createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;
}

/** Digest of everything in a tool result except its review block, as the client reads it from JSON. */
function resultDigest(envelope) {
  const { review, ...rest } = envelope;
  return sha256Of(JSON.parse(JSON.stringify(rest)));
}

/** Digest of a reviewed result, decision included. Only the digest field itself is left out. */
function recordDigest(record) {
  const { record_digest: ignored, ...review } = record.review;
  return sha256Of(JSON.parse(JSON.stringify({ ...record, review })));
}

/** The server version and the short commit, for example 1.0.0+0123456. Tools have no version of their own. */
function toolVersion(code) {
  const version = String(code.server).split(' ').pop();
  return code.commit ? `${version}+${code.commit.slice(0, 7)}` : version;
}

/** The printed report stamp uses the first 12 hexadecimal digits of the result digest. */
function reportStamp(review) {
  return review.digest.slice(7, 19);
}

/** The empty review block. A person fills it in with scripts/mcp-review.js; the server never does. */
function provisionalReview(envelope) {
  return {
    status: 'provisional',
    digest: resultDigest(envelope),
    tool_version: toolVersion(envelope.code),
    reviewer: null,
    date: null,
    decision: null,
    change: null,
  };
}

module.exports = { sha256Of, resultDigest, recordDigest, toolVersion, reportStamp, provisionalReview };
