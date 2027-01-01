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
    expect(on.admit({ tier: 'trial', keyId: trial.keyId })).toEqual({ admitted: true, allowance: { counted: true, used: 1, left: 49, limit: 50 } });
    on.admit({ tier: 'trial', keyId: trial.keyId });
    expect(on.allowance({ tier: 'trial', keyId: trial.keyId })).toEqual({ counted: true, used: 2, left: 48, limit: 50 });
    expect(on.allowance({ tier: 'free', keyId: null })).toEqual({ counted: false, note: 'not counted: no trial key' });
  });

  test('a flag value other than "on" leaves the counter off', () => {
    for (const value of ['1', 'true', 'ON ', 'yes', '']) {
      expect(createTrialCounter({ env: { MCP_TRIAL_COUNTER: value }, store: new MemoryStore() }).enabled).toBe(false);
    }
  });

  describe('the file store: one directory shared by overlapping processes (for example during a restart)', () => {
    let dir;
    const ENV = { MCP_API_KEYS: KEYS, MCP_TRIAL_COUNTER: 'on' };
    const fill = (d, id, n) => { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); for (let i = 1; i <= n; i += 1) fs.writeFileSync(path.join(d, `${id}.${i}`), '', { mode: 0o600 }); };
    beforeEach(() => {
      dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'trial-counter-')), 'counts');
    });
    afterEach(() => fs.rmSync(path.dirname(dir), { recursive: true, force: true }));

    test('keeps only key ids and call numbers, in empty files, and survives a restart', () => {
      client(ENV, { trialStore: new FileStore(dir) })(trial.key);
      client(ENV, { trialStore: new FileStore(dir) })(trial.key);
      expect(fs.readdirSync(dir).sort()).toEqual([`${trial.keyId}.1`, `${trial.keyId}.2`]);
      for (const name of fs.readdirSync(dir)) {
        expect(fs.statSync(path.join(dir, name)).size).toBe(0);
        expect(fs.statSync(path.join(dir, name)).mode & 0o777).toBe(0o600);
      }
      expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
      expect(new FileStore(dir).get(trial.keyId)).toBe(2);
    });

    test('two writers seeing the same count after a restart keep both calls and leave the old lock alone', () => {
      const lock = `${dir}.lock`;
      fs.writeFileSync(lock, 'old owner');
      fs.utimesSync(lock, 1, 1);
      const first = new FileStore(dir);
      const second = new FileStore(dir);
      const read = first.get.bind(first);
      // Pause the first writer after reading zero until the second has claimed slot 1.
      jest.spyOn(first, 'get').mockImplementationOnce(id => {
        const used = read(id);
        expect(second.claim(id, FREE_TRIAL_CALLS)).toBe(1);
        return used;
      });
      expect(first.claim('k_123456', FREE_TRIAL_CALLS)).toBe(2);
      expect(new FileStore(dir).get('k_123456')).toBe(2);
      expect(fs.readFileSync(lock, 'utf8')).toBe('old owner');
    });

    test('both stores refuse invalid key ids and limits before spending a call', () => {
      for (const store of [new MemoryStore(), new FileStore(dir)]) {
        for (const value of [true, false, null, undefined, NaN, Infinity, 1n, '50', 'P1D', '1+2j',
          new Date(1), [1], new Int32Array([1]), { masked: true }, { real: 1, imag: 2 }]) {
          expect(() => store.claim(value, FREE_TRIAL_CALLS)).toThrow(/key id/);
          expect(() => store.claim('k_123456', value)).toThrow(/limit/);
        }
        for (const limit of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
          expect(() => store.claim('k_123456', limit)).toThrow(/limit/);
        }
        expect(store.claim('k_123456', 0)).toBeNull();
        expect(store.get('k_123456')).toBe(0);
      }
      expect(fs.readdirSync(dir)).toEqual([]);
    });

    test('r6 point 1: two requests at 49 calls give one answer, one notice and a count of 50 (forced interleaving)', () => {
      // The second reader's repro: A reads 49, then B's whole request runs, then A goes on with its view of 49.
      fill(dir, trial.keyId, 49);
      const storeA = new FileStore(dir);
      const storeB = new FileStore(dir);
      const callA = client(ENV, { trialStore: storeA });
      const callB = client(ENV, { trialStore: storeB });
      let resultB;
      const read = storeA.get.bind(storeA);
      let paused = false;
      storeA.get = id => {
        const value = read(id);
        if (!paused) { paused = true; resultB = callB(trial.key); }
        return value;
      };
      const resultA = callA(trial.key);
      expect(paused).toBe(true);
      const results = [resultA, resultB];
      expect(results.filter(computed)).toHaveLength(1);
      expect(results.filter(r => r.structuredContent && r.structuredContent.notice === TRIAL_NOTICE)).toHaveLength(1);
      expect(new FileStore(dir).get(trial.keyId)).toBe(50);
      expect(fs.existsSync(path.join(dir, `${trial.keyId}.51`))).toBe(false);
    });

    test('r6 point 1: four processes claiming 25 calls each at 30 used are admitted 20 times in all, ending at 50', async () => {
      const { spawn } = require('child_process');
      const counter = require.resolve('../../mcp-server/trial-counter');
      const script = `const { FileStore } = require(${JSON.stringify(counter)});
        const store = new FileStore(${JSON.stringify(dir)});
        const admitted = [];
        for (let i = 0; i < 25; i += 1) {
          const slot = store.claim('k_123456', 50);
          if (slot !== null) admitted.push(slot);
        }
        require('node:fs').writeFileSync(process.argv[1], JSON.stringify(admitted));`;
      new FileStore(dir);
      fill(dir, 'k_123456', 30);
      const runs = Array.from({ length: 4 }, (_, i) => new Promise((resolve, reject) => {
        const output = path.join(path.dirname(dir), `claims-${i}.json`);
        const child = spawn(process.execPath, ['-e', script, output], { stdio: 'inherit' });
        child.on('error', reject);
        child.on('close', code => (code === 0 ? resolve(output) : reject(new Error(`child exited ${code}`))));
      }));
      const outputs = await Promise.all(runs);
      const admitted = outputs.flatMap(file => JSON.parse(fs.readFileSync(file, 'utf8')));
      expect(admitted.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => 31 + i));
      expect(new FileStore(dir).get('k_123456')).toBe(50);
    }, 30000);

    test('r6 point 2: a call whose count could not be written is not counted and the next call is answered', () => {
      fill(dir, trial.keyId, 49);
      const store = new FileStore(dir);
      const handle = createHandler({ env: ENV, trialStore: store });
      const body = JSON.stringify(CALL);
      const headers = { 'content-type': 'application/json', authorization: `Bearer ${trial.key}` };
      const realOpen = fs.openSync;
      fs.openSync = () => { const e = new Error('ENOSPC: no space left on device'); e.code = 'ENOSPC'; throw e; };
      let failed;
      try {
        failed = handle({ method: 'POST', headers, body, clientIp: '192.0.2.20' });
      } finally {
        fs.openSync = realOpen;
      }
      expect(JSON.parse(failed.body).error.message).toBe('Internal error');
      expect(new FileStore(dir).get(trial.keyId)).toBe(49);
      expect(computed(client(ENV, { trialStore: new FileStore(dir) })(trial.key))).toBe(true);
      expect(new FileStore(dir).get(trial.keyId)).toBe(50);
    });

    test('r6 point 2: a call is counted by one exclusive create, with no bytes to cut short', () => {
      const store = new FileStore(dir);
      const real = { writeSync: fs.writeSync, writeFileSync: fs.writeFileSync, appendFileSync: fs.appendFileSync };
      const refuse = () => { throw new Error('a counted call must not write bytes'); };
      Object.assign(fs, { writeSync: refuse, writeFileSync: refuse, appendFileSync: refuse });
      try {
        expect(store.claim('k_123456', 50)).toBe(1);
      } finally {
        Object.assign(fs, real);
      }
      expect(fs.readdirSync(dir)).toEqual(['k_123456.1']);
    });

    test('call 50 leaves none, call 51 gets the notice and is not counted', () => {
      fill(dir, trial.keyId, 48);
      const call = client(ENV, { trialStore: new FileStore(dir) });
      expect(computed(call(trial.key))).toBe(true);
      expect(new FileStore(dir).get(trial.keyId)).toBe(49);
      expect(computed(call(trial.key))).toBe(true);
      const notice = call(trial.key);
      expect(notice.structuredContent.notice).toBe(TRIAL_NOTICE);
      expect(notice.structuredContent.allowance).toEqual({ counted: true, used: 50, left: 0, limit: 50 });
      expect(fs.readdirSync(dir)).toHaveLength(50);
    });

    test('separate key ids are counted apart, and stores opened later read both', () => {
      new FileStore(dir).claim('k_123456', 50);
      new FileStore(dir).claim('k_456789', 50);
      const reopened = new FileStore(dir);
      expect(reopened.get('k_123456')).toBe(1);
      expect(reopened.get('k_456789')).toBe(1);
    });

    test('other names in the directory are not read as counts', () => {
      new FileStore(dir);
      for (const name of ['k_123456', 'k_123456.', 'k_123456.x', 'K_123456.1', 'k_12345.1', 'counts.txt', 'k_123456.1.tmp', 'k_abcdef.2']) {
        fs.writeFileSync(path.join(dir, name), 'k_123456\n');
      }
      const store = new FileStore(dir);
      expect(store.get('k_123456')).toBe(0);
      expect(store.get('k_abcdef')).toBe(0); // slot 2 without slot 1 is a gap, not a count
    });

    test('a store path that is a file, or that cannot be read, is an error, not zero counts', () => {
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      fs.writeFileSync(dir, 'k_123456\n');
      expect(() => new FileStore(dir)).toThrow();
      fs.rmSync(dir);
      const store = new FileStore(dir);
      fill(dir, 'k_123456', 1);
      fs.chmodSync(dir, 0o000);
      try {
        if (process.getuid && process.getuid() !== 0) expect(() => store.get('k_123456')).toThrow(/EACCES/);
      } finally {
        fs.chmodSync(dir, 0o700);
      }
    });

    test('a key id that is not k_ and six hex digits is refused', () => {
      const store = new FileStore(dir);
      const refused = ['k_12345', 'K_123456', 'k_1234567', 'k_12345g', ' k_123456', 'k_123456\n', '../k_123456', 'k_123456/x',
        '', null, undefined, 7, NaN, Infinity, true, false, 7n, {}, ['k_123456'], new Date(0), new String('k_123456'),
        Symbol('k_123456'), new Int32Array([1])];
      for (const id of refused) {
        expect(() => store.claim(id, 50)).toThrow(/key id/);
        expect(() => store.get(id)).toThrow(/key id/);
      }
      expect(fs.readdirSync(dir)).toEqual([]);
    });
  });
});
