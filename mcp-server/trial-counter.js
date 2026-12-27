'use strict';

// Per-user call counter for the free trial of the public MCP server (issue #544).
//
// - Off by default. Only MCP_TRIAL_COUNTER=on (exactly) turns it on, so nothing changes live until
//   the owner sets the flag.
// - The identity is the key id of a per-user API key (access.js) whose tier is `trial`. Anonymous
//   calls and keys of other tiers are not counted. The design note is docs/mcp/TRIAL-COUNTER.md.
// - The store holds `{ key_id: count }` and nothing else: no arguments, results, addresses or times.
// - After FREE_TRIAL_CALLS counted calls, tools/call gets TRIAL_NOTICE as a plain result, not an
//   error. The notice names no price.

const fs = require('fs');
const path = require('path');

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
const LOCK_WAIT_MS = 2000;
const LOCK_STALE_MS = 10000;
const pause = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** The saved counts: key ids with whole non-negative counts. Anything else in the file is dropped. */
function readCounts(file) {
  const counts = new Map();
  if (!fs.existsSync(file)) return counts;
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error(`trial counter: ${file} is not a JSON object`);
  for (const [id, count] of Object.entries(saved)) {
    if (KEY_ID.test(id) && Number.isSafeInteger(count) && count >= 0) counts.set(id, count);
  }
  return counts;
}

/**
 * Counts in one small JSON file on a worker host, shared by every process that opens it (for example the old and the
 * new endpoint process during a restart). Each read takes the file as it is now; each increment re-reads the file,
 * adds one and writes it whole (write, then rename) while holding the lock file `<file>.lock`, so no writer replaces
 * another writer's count. A lock older than LOCK_STALE_MS is taken to be left by a dead process and is taken over;
 * a younger lock still held after lockWaitMs makes the increment throw rather than lose a count.
 */
class FileStore extends MemoryStore {
  constructor(file, { lockWaitMs = LOCK_WAIT_MS } = {}) {
    super();
    this.file = file;
    this.lockWaitMs = lockWaitMs;
    this.counts = readCounts(file);
  }

  get(id) {
    this.counts = readCounts(this.file);
    return super.get(id);
  }

  locked(work) {
    const lock = `${this.file}.lock`;
    const start = Date.now();
    for (;;) {
      try {
        fs.closeSync(fs.openSync(lock, 'wx', 0o600));
        break;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        let age;
        try {
          age = Date.now() - fs.statSync(lock).mtimeMs;
        } catch {
          continue; // released between the open and the stat
        }
        if (age > LOCK_STALE_MS) {
          fs.rmSync(lock, { force: true });
        } else if (Date.now() - start >= this.lockWaitMs) {
          throw new Error(`trial counter: ${this.file} is locked by another writer`);
        } else {
          pause(5);
        }
      }
    }
    try {
      return work();
    } finally {
      fs.rmSync(lock, { force: true });
    }
  }

  increment(id) {
    if (typeof id !== 'string' || !KEY_ID.test(id)) throw new Error('trial counter: not a key id');
    return this.locked(() => {
      this.counts = readCounts(this.file);
      const next = super.get(id) + 1;
      this.counts.set(id, next);
      const temporary = path.join(path.dirname(this.file), `.${path.basename(this.file)}.${process.pid}.tmp`);
      fs.writeFileSync(temporary, `${JSON.stringify(this.snapshot())}\n`, { mode: 0o600 });
      fs.renameSync(temporary, this.file);
      return next;
    });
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
