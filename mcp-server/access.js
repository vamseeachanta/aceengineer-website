'use strict';

// Access tiers, API keys and usage-log fields for the public MCP server.
//
// - Anonymous requests (no Authorization header) are the free tier, limited
//   per IPv4 address or IPv6 /64 on each function instance.
// - A request with `Authorization: Bearer <key>` is checked against the
//   SHA-256 hashes in MCP_API_KEYS. A valid key gets its own, higher limit
//   and a tier name. An unknown key is refused with 401, never downgraded.
// - When MCP_API_KEYS is unset or blank, keys are switched off and the
//   Authorization header is ignored, so every request is anonymous.
//
// No key material is held in this repository. MCP_API_KEYS lists entries of
// the form `<key_id>:<tier>:<sha256 hex of the full key>`, separated by commas
// or whitespace. Removing an entry revokes that key.

const crypto = require('crypto');

const KEY_PATTERN = /^ace_([0-9a-f]{6})_[A-Za-z0-9_-]{43}$/;
const ENTRY_PATTERN = /^(k_[0-9a-f]{6}):([a-z0-9_-]{1,20}):([0-9a-f]{64})$/;
const FREE_TIER = 'free';
const DEFAULT_ANON_PER_MINUTE = 300;
const DEFAULT_KEY_PER_MINUTE = 3000;

function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');
}

/** Mint a new key. Returns the key (give it to the user once) and the entry
 * for MCP_API_KEYS (the only thing the server stores). */
function mintKey(tier = 'paid') {
  if (!/^[a-z0-9_-]{1,20}$/.test(tier)) throw new Error('Tier must be 1 to 20 characters: a-z, 0-9, - or _');
  const id = crypto.randomBytes(3).toString('hex');
  const key = `ace_${id}_${crypto.randomBytes(32).toString('base64url')}`;
  return { key, keyId: `k_${id}`, tier, hash: sha256Hex(key), entry: `k_${id}:${tier}:${sha256Hex(key)}` };
}

/** Parse MCP_API_KEYS. Malformed entries are skipped and counted. */
function parseKeyList(text) {
  const keys = new Map();
  let malformed = 0;
  if (typeof text !== 'string' || !text.trim()) return { enabled: false, keys, malformed };
  for (const item of text.split(/[\s,]+/).filter(Boolean)) {
    const match = ENTRY_PATTERN.exec(item.toLowerCase());
    if (!match) {
      malformed += 1;
      continue;
    }
    keys.set(match[1], { keyId: match[1], tier: match[2], hash: Buffer.from(match[3], 'hex') });
  }
  return { enabled: true, keys, malformed };
}

function positiveInt(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** Limits per minute: options (tests) first, then environment, then defaults. */
function limitsFrom(options, env) {
  return {
    anon: positiveInt(options.callsPerMinute) || positiveInt(env.MCP_RATE_LIMIT_ANON) || DEFAULT_ANON_PER_MINUTE,
    key: positiveInt(options.keyCallsPerMinute) || positiveInt(env.MCP_RATE_LIMIT_KEY) || DEFAULT_KEY_PER_MINUTE,
  };
}

/**
 * Decide the tier for one request from its Authorization header.
 * Returns { tier: 'free' } for anonymous use, { tier, keyId } for a valid key,
 * or { refused: reason } for a header that must be answered with 401.
 */
function resolveAccess(authorization, keyList) {
  if (!keyList.enabled || authorization === undefined || String(authorization).trim() === '') {
    return { tier: FREE_TIER, keyId: null };
  }
  const match = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(String(authorization).trim());
  if (!match) return { refused: 'scheme' };
  const token = match[1];
  const parsed = KEY_PATTERN.exec(token);
  const entry = parsed ? keyList.keys.get(`k_${parsed[1]}`) : undefined;
  // Hash every presented token so the reply time does not show whether the ID exists.
  const presented = Buffer.from(sha256Hex(token), 'hex');
  if (!entry || !crypto.timingSafeEqual(presented, entry.hash)) return { refused: 'unknown_key' };
  return { tier: entry.tier, keyId: entry.keyId };
}

/**
 * A short, keyed hash of the client's rate key (IPv4 address or IPv6 /64)
 * for the usage log. The salt is secret, and the day is mixed in, so the
 * value cannot be reversed to an address and cannot follow a client across
 * days. Without MCP_LOG_SALT each instance uses its own random salt.
 */
function ipHasher(env, clock) {
  const salt = typeof env.MCP_LOG_SALT === 'string' && env.MCP_LOG_SALT.length >= 16
    ? env.MCP_LOG_SALT
    : crypto.randomBytes(32);
  return (rateKey, now = clock()) => {
    const day = new Date(now).toISOString().slice(0, 10);
    return crypto.createHmac('sha256', salt).update(`${day}|${rateKey}`).digest('hex').slice(0, 12);
  };
}

module.exports = {
  FREE_TIER,
  DEFAULT_ANON_PER_MINUTE,
  DEFAULT_KEY_PER_MINUTE,
  KEY_PATTERN,
  mintKey,
  parseKeyList,
  limitsFrom,
  resolveAccess,
  ipHasher,
  sha256Hex,
};
