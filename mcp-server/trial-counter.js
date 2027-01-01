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

/** Counts in one small JSON file on a worker host, written whole on each change (write, then rename). */
class FileStore extends MemoryStore {
  constructor(file) {
    super();
    this.file = file;
    if (fs.existsSync(file)) {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const [id, count] of Object.entries(saved)) {
        if (/^k_[0-9a-f]{6}$/.test(id) && Number.isInteger(count) && count >= 0) this.counts.set(id, count);
      }
    }
  }

  increment(id) {
    // Commit the in-memory count only once the replacement file is in place.
    const next = this.get(id) + 1;
    const saved = this.snapshot();
    saved[id] = next;
    const temporary = path.join(path.dirname(this.file), `.${path.basename(this.file)}.${process.pid}.tmp`);
    fs.writeFileSync(temporary, `${JSON.stringify(saved)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, this.file);
    this.counts.set(id, next);
    return next;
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
