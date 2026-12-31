/**
 * Per-user call counter for the free trial (issue #544), behind MCP_TRIAL_COUNTER, off by default.
 * Only calls made with an API key of the `trial` tier are counted. After 50 counted calls the
 * server answers tools/call with a plain notice (not an error) that names no price.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const access = require('../../mcp-server/access');
const { FREE_TRIAL_CALLS, MemoryStore, FileStore, createTrialCounter, TRIAL_NOTICE } = require('../../mcp-server/trial-counter');

const TOOL = TOOLS.find(t => t.name === 'pipe_burst');
const CALL = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: TOOL.name, arguments: TOOL.example } };
const trial = access.mintKey('trial');
const paid = access.mintKey('paid');
const KEYS = `${trial.entry},${paid.entry}`;

function client(env, options = {}) {
  const handle = createHandler({ env, ...options });
  return (key, message = CALL) => {
    const headers = { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) };
    const reply = handle({ method: 'POST', headers, body: JSON.stringify(message), clientIp: '192.0.2.20' });
    return JSON.parse(reply.body).result;
  };
}

const computed = result => result.isError === false && result.structuredContent && 'result' in result.structuredContent;

describe('free-trial call counter', () => {
  test('the trial allows 50 calls', () => {
    expect(FREE_TRIAL_CALLS).toBe(50);
  });

  test('with the flag off (the default) nothing is counted and every call is answered', () => {
    const store = new MemoryStore();
    const call = client({ MCP_API_KEYS: KEYS }, { trialStore: store });
    for (let i = 0; i < FREE_TRIAL_CALLS + 5; i += 1) expect(computed(call(trial.key))).toBe(true);
    expect(store.snapshot()).toEqual({});
  });

  test('with the flag on, call 51 of a trial key gets the notice, not an error', () => {
    const store = new MemoryStore();
    const call = client({ MCP_API_KEYS: KEYS, MCP_TRIAL_COUNTER: 'on' }, { trialStore: store });
    for (let i = 0; i < FREE_TRIAL_CALLS; i += 1) expect(computed(call(trial.key))).toBe(true);
    expect(store.snapshot()).toEqual({ [trial.keyId]: FREE_TRIAL_CALLS });
    const after = call(trial.key);
    expect(after.isError).toBe(false);
    expect(after.content[0].text).toBe(TRIAL_NOTICE);
    expect(after.structuredContent).toEqual({ notice: TRIAL_NOTICE, allowance: { counted: true, used: FREE_TRIAL_CALLS, left: 0, limit: FREE_TRIAL_CALLS } });
    // The notice is not counted as a call.
    expect(store.snapshot()).toEqual({ [trial.keyId]: FREE_TRIAL_CALLS });
  });

  test('the notice names the support address and no price', () => {
    expect(TRIAL_NOTICE).toMatch(/free trial of 50 calls is used/);
    expect(TRIAL_NOTICE).toContain('support@aceengineer.com');
    expect(TRIAL_NOTICE).not.toMatch(/[$€£]|\bUSD\b|\bprice|\bcost|\bper month|\bsubscription/i);
  });

  test('anonymous calls, keys of other tiers and other methods are not counted', () => {
    const store = new MemoryStore();
    const call = client({ MCP_API_KEYS: KEYS, MCP_TRIAL_COUNTER: 'on' }, { trialStore: store });
    for (let i = 0; i < FREE_TRIAL_CALLS + 1; i += 1) {
      expect(computed(call(null))).toBe(true);
      expect(computed(call(paid.key))).toBe(true);
    }
    call(trial.key, { jsonrpc: '2.0', id: 3, method: 'tools/list' });
    expect(store.snapshot()).toEqual({});
  });

  test('the allowance reads "not counted yet" while the flag is off, and the count while it is on', () => {
    const off = createTrialCounter({ env: {}, store: new MemoryStore() });
    expect(off.allowance({ tier: 'trial', keyId: trial.keyId })).toEqual({ counted: false, note: 'not counted yet' });
    const on = createTrialCounter({ env: { MCP_TRIAL_COUNTER: 'on' }, store: new MemoryStore() });
    on.record({ tier: 'trial', keyId: trial.keyId });
    on.record({ tier: 'trial', keyId: trial.keyId });
    expect(on.allowance({ tier: 'trial', keyId: trial.keyId })).toEqual({ counted: true, used: 2, left: 48, limit: 50 });
    expect(on.allowance({ tier: 'free', keyId: null })).toEqual({ counted: false, note: 'not counted: no trial key' });
  });

  test('a flag value other than "on" leaves the counter off', () => {
    for (const value of ['1', 'true', 'ON ', 'yes', '']) {
      expect(createTrialCounter({ env: { MCP_TRIAL_COUNTER: value }, store: new MemoryStore() }).enabled).toBe(false);
    }
  });

  test('the file store keeps only key ids and counts, and survives a restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-counter-'));
    const file = path.join(dir, 'counts.txt');
    const env = { MCP_API_KEYS: KEYS, MCP_TRIAL_COUNTER: 'on' };
    client(env, { trialStore: new FileStore(file) })(trial.key);
    client(env, { trialStore: new FileStore(file) })(trial.key);
    expect(fs.readFileSync(file, 'utf8')).toBe(`${trial.keyId}\n${trial.keyId}\n`);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/pipe_burst|outside_diameter|192\.0\.2/);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  describe('two file stores on one count file (overlapping processes during a restart)', () => {
    let dir;
    let file;
    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trial-counter-'));
      file = path.join(dir, 'counts.txt');
    });
    afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

    test('an increment by one store is not erased by a later increment of another', () => {
      const first = new FileStore(file);
      const second = new FileStore(file);
      first.increment('k_123456');
      second.increment('k_456789');
      const reopened = new FileStore(file);
      expect(reopened.get('k_123456')).toBe(1);
      expect(reopened.get('k_456789')).toBe(1);
      expect(fs.readFileSync(file, 'utf8')).toBe('k_123456\nk_456789\n');
    });

    test('both stores add to the same key and read the shared count', () => {
      const first = new FileStore(file);
      const second = new FileStore(file);
      for (let i = 0; i < 3; i += 1) { first.increment('k_abcdef'); second.increment('k_abcdef'); }
      expect(first.get('k_abcdef')).toBe(6);
      expect(second.get('k_abcdef')).toBe(6);
      expect(new FileStore(file).get('k_abcdef')).toBe(6);
    });

    test('four processes incrementing at once lose no count', async () => {
      const { spawn } = require('child_process');
      const counter = require.resolve('../../mcp-server/trial-counter');
      const script = `const { FileStore } = require(${JSON.stringify(counter)});
        const store = new FileStore(${JSON.stringify(file)});
        for (let i = 0; i < 25; i += 1) store.increment('k_123456');`;
      const runs = Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['-e', script], { stdio: 'inherit' });
        child.on('error', reject);
        child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`child exited ${code}`))));
      }));
      await Promise.all(runs);
      expect(new FileStore(file).get('k_123456')).toBe(100);
    }, 30000);

    test('a lock left by a killed process and two writers racing past it lose no count (forced interleaving)', () => {
      // The second reader's r2/r3 repro: A sees the dead process's lock as stale, then B takes it over and reads the
      // count; only then does A act on its stale view. The store's own code runs; the hooks only reorder it.
      fs.writeFileSync(`${file}.lock`, '');
      const old = new Date(Date.now() - 60000);
      fs.utimesSync(`${file}.lock`, old, old);
      const staleView = fs.statSync(`${file}.lock`);
      const a = new FileStore(file);
      const b = new FileStore(file);
      const real = { existsSync: fs.existsSync, readFileSync: fs.readFileSync, statSync: fs.statSync };
      let inA = false;
      let fired = false;
      const runAFirst = () => {
        if (fired || inA) return;
        fired = true;
        inA = true;
        try { a.increment('k_123456'); } finally { inA = false; }
      };
      fs.statSync = (p, ...rest) => (inA && String(p).endsWith('.lock') ? staleView : real.statSync(p, ...rest));
      fs.existsSync = p => {
        const value = real.existsSync(p);
        if (p === file && !inA) runAFirst();
        return value;
      };
      fs.readFileSync = (p, ...rest) => {
        const value = real.readFileSync(p, ...rest);
        if (p === file && !inA) runAFirst();
        return value;
      };
      try {
        b.increment('k_123456');
      } finally {
        Object.assign(fs, real);
      }
      expect(fired).toBe(true);
      expect(new FileStore(file).get('k_123456')).toBe(2);
    });

    test('a lock file is never made or needed, so a lock left by an older release blocks nothing', () => {
      fs.writeFileSync(`${file}.lock`, '');
      const store = new FileStore(file);
      expect(store.increment('k_123456')).toBe(1);
      expect(store.increment('k_123456')).toBe(2);
      expect(fs.readdirSync(dir).sort()).toEqual(['counts.txt', 'counts.txt.lock']);
    });

    test('lines that do not end in a key id are dropped, and other text is not read as a count', () => {
      fs.writeFileSync(file, ['k_123456', '', 'k_12345', 'K_ABCDEF', '{"k_abcdef":4}', 'k_abcdef ', 'k_123456', 'not json'].join('\n'));
      const store = new FileStore(file);
      expect(store.get('k_123456')).toBe(2);
      expect(store.get('k_abcdef')).toBe(0);
    });

    test('a partial line left by a write cut short does not hide the next call', () => {
      fs.writeFileSync(file, 'k_123456\nk_12');
      const store = new FileStore(file);
      expect(store.get('k_123456')).toBe(1);
      expect(store.increment('k_123456')).toBe(2);
      expect(fs.readFileSync(file, 'utf8')).toBe('k_123456\nk_12k_123456\n');
    });

    test('a count file that cannot be read is an error, not zero counts', () => {
      fs.mkdirSync(file);
      expect(() => new FileStore(file)).toThrow(/EISDIR/);
    });

    test('a key id that could not be read back is refused', () => {
      const store = new FileStore(file);
      const refused = ['k_12345', 'K_123456', 'k_1234567', 'k_12345g', ' k_123456', 'k_123456\n', '', null, undefined, 7, NaN,
        true, 7n, {}, ['k_123456'], new Date(0), new String('k_123456'), Symbol('k_123456')];
      for (const id of refused) {
        expect(() => store.increment(id)).toThrow(/key id/);
        expect(() => store.get(id)).toThrow(/key id/);
      }
      expect(fs.existsSync(file)).toBe(false);
    });
  });
});
