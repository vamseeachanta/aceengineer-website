'use strict';

// Per-user call counter for the free trial of the public MCP server (issue #544).
//
// - Off by default. Only MCP_TRIAL_COUNTER=on (exactly) turns it on, so nothing changes live until
//   the owner sets the flag.
// - The identity is the key id of a per-user API key (access.js) whose tier is `trial`. Anonymous
//   calls and keys of other tiers are not counted. The design note is docs/mcp/TRIAL-COUNTER.md.
// - The store holds key ids and counts and nothing else: no arguments, results, addresses or times.
//   FileStore writes one line per counted call, holding only the key id.
// - After FREE_TRIAL_CALLS counted calls, tools/call gets TRIAL_NOTICE as a plain result, not an
//   error. The notice names no price.

const fs = require('fs');

const FREE_TRIAL_CALLS = 50;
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

  increment(id) {
    const next = this.get(id) + 1;
    this.counts.set(id, next);
    return next;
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
 * The saved counts: one line per counted call, holding its key id. A line counts once when it ends in a key id, so a
 * partial line left by a write cut short (a full disk) does not hide the next call's line appended after it. Other
 * lines are dropped.
 */
function readCounts(file) {
  const counts = new Map();
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return counts;
    throw error;
  }
  for (const line of text.split('\n')) {
    const id = line.slice(-8);
    if (KEY_ID.test(id)) counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

/**
 * Counts in one small text file on a worker host, shared by every process that opens it (for example the old and the
 * new endpoint process during a restart). Each counted call appends one line, its key id, in a single append-mode
 * write; each read counts the lines as they are now. No writer rewrites the file, so there is no lock to wait for or
 * take over, and no writer can replace another's count. A count is the number of lines that end in that key id.
 */
class FileStore extends MemoryStore {
  constructor(file) {
    super();
    this.file = file;
    this.counts = readCounts(file);
  }

  get(id) {
    keyId(id);
    this.counts = readCounts(this.file);
    return super.get(id);
  }

  /** Appends one call and returns the count read back after it (it includes any call another process made meanwhile). */
  increment(id) {
    fs.appendFileSync(this.file, `${keyId(id)}\n`, { mode: 0o600 });
    return this.get(id);
  }
}

/**
 * The counter for one endpoint. `who` is the access decision of a request: { tier, keyId }.
 * record(who) counts one call and returns the allowance after it; allowance(who) reads it.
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

  /** True when this identity has used the trial and the call must get the notice instead of an answer. */
  function exhausted(who) {
    return enabled && counted(who) && store.get(who.keyId) >= FREE_TRIAL_CALLS;
  }

  function record(who) {
    if (!enabled || !counted(who)) return allowance(who);
    return state(store.increment(who.keyId));
  }

  /** The tools/call result that replaces the answer once the trial is used. */
  function noticeResult(who) {
    const structured = { notice: TRIAL_NOTICE, allowance: allowance(who) };
    return { content: [{ type: 'text', text: TRIAL_NOTICE }], structuredContent: structured, isError: false };
  }

  return { enabled, allowance, exhausted, record, noticeResult };
}

module.exports = {
  FREE_TRIAL_CALLS, TRIAL_TIER, TRIAL_NOTICE, MemoryStore, FileStore, createTrialCounter,
};
