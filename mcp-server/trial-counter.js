'use strict';

// Per-user call counter for the free trial of the public MCP server (issue #544).
//
// - Off by default. Only MCP_TRIAL_COUNTER=on (exactly) turns it on, so nothing changes live until
//   the owner sets the flag.
// - The identity is the key id of a per-user API key (access.js) whose tier is `trial`. Anonymous
//   calls and keys of other tiers are not counted. The design note is docs/mcp/TRIAL-COUNTER.md.
// - The store holds key ids and counts and nothing else: no arguments, results, addresses or times.
//   FileStore makes one empty file per counted call, named by the key id and the call number.
// - After FREE_TRIAL_CALLS counted calls, tools/call gets TRIAL_NOTICE as a plain result, not an
//   error. The notice names no price.

const fs = require('fs');
const path = require('path');
const { validate } = require('./validate');

const FREE_TRIAL_CALLS = 50;
// Both stores accept a nonnegative safe integer limit. The endpoint always supplies FREE_TRIAL_CALLS.
const LIMIT_SCHEMA = {
  type: 'object',
  required: ['limit'],
  properties: { limit: { type: 'integer', minimum: 0, exclusiveMaximum: Number.MAX_SAFE_INTEGER + 1 } },
};
const TRIAL_TIER = 'trial';
const TRIAL_NOTICE = `The free trial of ${FREE_TRIAL_CALLS} calls is used. `
  + 'To continue using Deckhand, write to support@aceengineer.com.';

/** Counts in memory: one function instance or one worker process. */
class MemoryStore {
  constructor() {
    this.counts = new Map();
  }

  get(id) {
    return this.counts.get(id) || 0;
  }

  /** Admits one call if fewer than `limit` are used: returns the count after it, or null when none is left. */
  claim(id, limit) {
    const error = validate(LIMIT_SCHEMA, { limit });
    if (error) throw new RangeError(error);
    const used = this.get(keyId(id));
    if (used >= limit) return null;
    this.counts.set(id, used + 1);
    return used + 1;
  }

  snapshot() {
    return Object.fromEntries(this.counts);
  }
}

const KEY_ID = /^k_[0-9a-f]{6}$/;

/** The key id of a trial key (access.js mints `k_` and six hex digits). Anything else is refused. */
function keyId(id) {
  if (typeof id !== 'string' || !KEY_ID.test(id)) throw new Error('trial counter: not a key id');
  return id;
}

/**
 * Counts in one directory on a worker host, shared by every process that opens it (for example the old and the new
 * endpoint process during a restart). Call n of a key is an empty file named `<key id>.<n>`, made with an exclusive
 * create (O_CREAT | O_EXCL), so admitting a call and counting it are one system call: of two processes that both see
 * 49 calls, only one can make `<key id>.50`; the other finds it made and is refused. A call is counted only when its
 * file exists, and the file holds no bytes, so no write can be cut short part way. A count is the number of slots
 * 1, 2, 3 ... that exist, with no gap. Other names in the directory are not read.
 */
class FileStore extends MemoryStore {
  constructor(dir) {
    super();
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    if (!fs.statSync(dir).isDirectory()) throw new Error('trial counter: store is not a directory');
  }

  slot(id, n) {
    return path.join(this.dir, `${id}.${n}`);
  }

  get(id) {
    keyId(id);
    let used = 0;
    // statSync throws on any error but a missing file, so an unreadable store is an error, not zero calls.
    while (fs.statSync(this.slot(id, used + 1), { throwIfNoEntry: false })) used += 1;
    return used;
  }

  claim(id, limit) {
    const error = validate(LIMIT_SCHEMA, { limit });
    if (error) throw new RangeError(error);
    for (let n = this.get(id) + 1; n <= limit; n += 1) {
      let fd;
      try {
        fd = fs.openSync(this.slot(id, n), 'wx', 0o600);
      } catch (error) {
        if (error.code === 'EEXIST') continue; // another process took slot n first: try the next one
        throw error;
      }
      fs.closeSync(fd);
      return n;
    }
    return null;
  }
}

/**
 * The counter for one endpoint. `who` is the access decision of a request: { tier, keyId }.
 * admit(who) admits and counts one call in a single step; allowance(who) reads the allowance.
 */
function createTrialCounter({ env = {}, store = new MemoryStore() } = {}) {
  const enabled = env.MCP_TRIAL_COUNTER === 'on';
  const counted = who => Boolean(who && who.keyId && who.tier === TRIAL_TIER);
  const state = used => ({ counted: true, used, left: Math.max(FREE_TRIAL_CALLS - used, 0), limit: FREE_TRIAL_CALLS });

  function allowance(who) {
    if (!enabled) return { counted: false, note: 'not counted yet' };
    if (!counted(who)) return { counted: false, note: 'not counted: no trial key' };
    return state(store.get(who.keyId));
  }

  /**
   * Admits one call and counts it in the same step. { admitted: false } means the trial is used: the call gets the
   * notice instead of an answer and is not counted. Calls that are not counted are always admitted.
   */
  function admit(who) {
    if (!enabled || !counted(who)) return { admitted: true, allowance: allowance(who) };
    const used = store.claim(who.keyId, FREE_TRIAL_CALLS);
    return used === null ? { admitted: false, allowance: state(FREE_TRIAL_CALLS) } : { admitted: true, allowance: state(used) };
  }

  /** The tools/call result that replaces the answer once the trial is used. */
  function noticeResult(who) {
    const structured = { notice: TRIAL_NOTICE, allowance: allowance(who) };
    return { content: [{ type: 'text', text: TRIAL_NOTICE }], structuredContent: structured, isError: false };
  }

  return { enabled, allowance, admit, noticeResult };
}

module.exports = {
  FREE_TRIAL_CALLS, TRIAL_TIER, TRIAL_NOTICE, MemoryStore, FileStore, createTrialCounter,
};
