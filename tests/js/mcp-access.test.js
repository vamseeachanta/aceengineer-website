/**
 * Stage-2 access for the public MCP endpoint: per-IP limits for anonymous
 * calls, optional API keys (hashed list in MCP_API_KEYS), and the usage log.
 */
const path = require('path');
const { execFileSync } = require('child_process');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const access = require('../../mcp-server/access');
const { CLIENTS } = require('../../mcp-server/client-class');
const golden = require('./fixtures/mcp-golden');

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'mcp-keys.mjs');
const JSON_HEADERS = { 'content-type': 'application/json' };
const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
};
const PING = { jsonrpc: '2.0', id: 1, method: 'ping' };
const TOOL = TOOLS.find(t => t.name === 'pipe_burst');
const CALL = { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: TOOL.name, arguments: TOOL.example } };

const paid = access.mintKey('paid');
const team = access.mintKey('team');
const KEYS_ENV = `${paid.entry},\n ${team.entry}`;

function client(options = {}) {
  const lines = [];
  const handle = createHandler({ env: {}, log: entry => lines.push(entry), ...options });
  const post = (message, { ip = '192.0.2.10', headers = {} } = {}) => {
    const reply = handle({
      method: 'POST',
      headers: { ...JSON_HEADERS, ...headers },
      body: JSON.stringify(message),
      clientIp: ip,
    });
    return { ...reply, json: reply.body ? JSON.parse(reply.body) : null };
  };
  return { post, lines, handle };
}

const bearer = key => ({ authorization: `Bearer ${key}` });

describe('anonymous rate limit per IP', () => {
  test('defaults to 300 a minute, then 429 with a JSON-RPC error and Retry-After', () => {
    let now = 15000; // 45 s before the minute ends
    const { post } = client({ clock: () => now });
    for (let i = 0; i < 300; i += 1) expect(post(PING).status).toBe(200);
    const limited = post(PING);
    expect(limited.status).toBe(429);
    expect(limited.headers['Retry-After']).toBe('45');
    expect(limited.json.jsonrpc).toBe('2.0');
    expect(limited.json.id).toBeNull();
    expect(limited.json.error.code).toBe(-32029);
    expect(limited.json.error.data).toEqual({ tier: 'free', limit_per_minute: 300, retry_after_s: 45 });
    expect(post(PING, { ip: '192.0.2.11' }).status).toBe(200);
    now = 60000;
    expect(post(PING).status).toBe(200);
  });

  test('a burst of 400 from one address gets 429 from request 301', () => {
    const { post } = client({ clock: () => 0 });
    const statuses = Array.from({ length: 400 }, () => post(PING).status);
    expect(statuses.slice(0, 300).every(s => s === 200)).toBe(true);
    expect(statuses.slice(300).every(s => s === 429)).toBe(true);
  });

  test('MCP_RATE_LIMIT_ANON sets the limit; invalid values fall back to the default', () => {
    const three = client({ clock: () => 0, env: { MCP_RATE_LIMIT_ANON: '3' } });
    for (let i = 0; i < 3; i += 1) expect(three.post(PING).status).toBe(200);
    expect(three.post(PING).json.error.data.limit_per_minute).toBe(3);
    for (const bad of ['0', '-5', 'many', '2.5']) {
      expect(access.limitsFrom({}, { MCP_RATE_LIMIT_ANON: bad }).anon).toBe(300);
    }
    expect(access.limitsFrom({}, {})).toEqual({ anon: 300, key: 3000 });
  });

  test('anonymous replies are unchanged: no tier in _meta', () => {
    const { post } = client({ env: { MCP_API_KEYS: KEYS_ENV } });
    const legacy = post(CALL).json.result;
    expect(legacy._meta).toBeUndefined();
    expect(legacy.isError).toBe(false);
    const modern = post({ ...CALL, params: { ...CALL.params, _meta: MODERN_META } }).json.result;
    expect(modern.resultType).toBe('complete');
    expect(modern._meta).toBeUndefined();
    const list = post({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: { _meta: MODERN_META } }).json.result;
    expect(Object.keys(list._meta)).toEqual(['io.modelcontextprotocol/serverInfo']);
  });
});

describe('optional API key', () => {
  const env = { MCP_API_KEYS: KEYS_ENV };

  test('no header: free tier, same as today', () => {
    const { post, lines } = client({ env });
    expect(post(CALL).status).toBe(200);
    expect(lines[0]).toMatchObject({ event: 'mcp_tool_call', tier: 'free' });
    expect(lines[0].key_id).toBeUndefined();
  });

  test('valid key: tier in the result _meta, legacy and 2026-07-28 requests', () => {
    const { post, lines } = client({ env });
    const legacy = post(CALL, { headers: bearer(paid.key) });
    expect(legacy.status).toBe(200);
    expect(legacy.json.result._meta).toEqual({ 'com.aceengineer/tier': 'paid' });
    expect(legacy.json.result.structuredContent.tool).toBe('pipe_burst');

    const modern = post({ ...CALL, params: { ...CALL.params, _meta: MODERN_META } }, {
      headers: {
        ...bearer(team.key),
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2026-07-28',
        'mcp-method': CALL.method,
        'mcp-name': CALL.params.name,
      },
    });
    expect(modern.status).toBe(200);
    expect(modern.json.result.resultType).toBe('complete');
    expect(modern.json.result._meta).toEqual({ 'com.aceengineer/tier': 'team' });
    const list = post({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: { _meta: MODERN_META } }, { headers: bearer(team.key) });
    expect(list.json.result._meta['com.aceengineer/tier']).toBe('team');
    expect(list.json.result._meta['io.modelcontextprotocol/serverInfo'].name).toBe('aceengineer');

    expect(post(PING, { headers: { authorization: `bearer   ${paid.key}` } }).json.result._meta)
      .toEqual({ 'com.aceengineer/tier': 'paid' });
    expect(lines.filter(l => l.event === 'mcp_tool_call').map(l => [l.tier, l.key_id]))
      .toEqual([['paid', paid.keyId], ['team', team.keyId]]);
  });

  test('a valid key has its own higher limit, shared across addresses', () => {
    const { post } = client({ clock: () => 0, env: { ...env, MCP_RATE_LIMIT_ANON: '2', MCP_RATE_LIMIT_KEY: '5' } });
    for (let i = 0; i < 2; i += 1) expect(post(PING).status).toBe(200);
    expect(post(PING).status).toBe(429);
    for (let i = 0; i < 5; i += 1) {
      expect(post(PING, { ip: `198.51.100.${i}`, headers: bearer(paid.key) }).status).toBe(200);
    }
    const limited = post(PING, { headers: bearer(paid.key) });
    expect(limited.status).toBe(429);
    expect(limited.json.error.data).toMatchObject({ tier: 'paid', limit_per_minute: 5 });
    expect(post(PING, { headers: bearer(team.key) }).status).toBe(200);
  });

  test('unknown key: 401 with a JSON-RPC error, not a silent downgrade', () => {
    const { post, lines } = client({ env });
    const other = access.mintKey('paid').key;
    for (const token of [other, `${paid.key}x`, 'not-a-key', paid.hash]) {
      const reply = post(CALL, { headers: bearer(token) });
      expect(reply.status).toBe(401);
      expect(reply.json).toMatchObject({ jsonrpc: '2.0', id: null, error: { code: -32001 } });
      expect(reply.json.error.message).toMatch(/not recognised/);
      expect(reply.headers['WWW-Authenticate']).toMatch(/^Bearer /);
      expect(reply.body).not.toContain(token);
    }
    expect(lines.every(l => l.event === 'mcp_auth_failed' && l.reason === 'unknown_key')).toBe(true);
  });

  test('revoked key: removing its entry from MCP_API_KEYS refuses it', () => {
    expect(client({ env }).post(PING, { headers: bearer(paid.key) }).status).toBe(200);
    const revoked = client({ env: { MCP_API_KEYS: team.entry } });
    expect(revoked.post(PING, { headers: bearer(paid.key) }).status).toBe(401);
    expect(revoked.post(PING, { headers: bearer(team.key) }).status).toBe(200);
  });

  test('wrong scheme: 401 that names the expected header form', () => {
    const { post } = client({ env });
    for (const value of [`Basic ${paid.key}`, paid.key, 'Bearer', `Bearer ${paid.key} extra`]) {
      const reply = post(PING, { headers: { authorization: value } });
      expect(reply.status).toBe(401);
      expect(reply.json.error.message).toMatch(/Authorization: Bearer <key>/);
    }
    expect(post(PING, { headers: { authorization: '  ' } }).status).toBe(200);
  });

  test('refused keys spend the anonymous allowance of their address', () => {
    const { post } = client({ clock: () => 0, env: { ...env, MCP_RATE_LIMIT_ANON: '2' } });
    expect(post(PING, { headers: bearer('wrong') }).status).toBe(401);
    expect(post(PING, { headers: bearer('wrong') }).status).toBe(401);
    expect(post(PING, { headers: bearer('wrong') }).status).toBe(429);
    expect(post(PING).status).toBe(429);
  });

  test('with MCP_API_KEYS unset, keys are off and the header is ignored', () => {
    const { post } = client();
    const reply = post(CALL, { headers: bearer(paid.key) });
    expect(reply.status).toBe(200);
    expect(reply.json.result._meta).toBeUndefined();
    expect(post(PING, { headers: { authorization: 'Basic abc' } }).status).toBe(200);
  });

  test('malformed entries are skipped and reported once, without their content', () => {
    const lines = [];
    createHandler({ env: { MCP_API_KEYS: `${paid.entry},k_zz:paid:abc,secretish` }, log: e => lines.push(e) });
    expect(lines).toEqual([{ event: 'mcp_config', malformed_key_entries: 2 }]);
    const list = access.parseKeyList(`${paid.entry} k_zz:paid:abc`);
    expect([...list.keys.keys()]).toEqual([paid.keyId]);
  });

  test('CORS allows the Authorization header and exposes WWW-Authenticate', () => {
    const reply = createHandler({ env: {} })({ method: 'OPTIONS', headers: {} });
    expect(reply.status).toBe(204);
    expect(reply.headers['Access-Control-Allow-Headers']).toMatch(/\bAuthorization\b/);
    expect(reply.headers['Access-Control-Expose-Headers']).toMatch(/WWW-Authenticate/);
  });
});

describe('usage log', () => {
  const ALLOWED = {
    mcp_tool_call: ['client', 'duration_ms', 'event', 'ip_hash', 'key_id', 'ok', 'status', 'tier', 'tool'],
    mcp_rate_limited: ['event', 'ip_hash', 'key_id', 'tier'],
    mcp_auth_failed: ['event', 'ip_hash', 'reason'],
  };

  function leaves(value, out = []) {
    if (Array.isArray(value)) value.forEach(v => leaves(v, out));
    else if (value && typeof value === 'object') Object.values(value).forEach(v => leaves(v, out));
    else out.push(value);
    return out;
  }

  test('one line per tool call with tool, tier, duration, success and hashed client', () => {
    const { post, lines } = client({ env: { MCP_API_KEYS: KEYS_ENV } });
    post(CALL);
    post({ ...CALL, params: { name: TOOL.name, arguments: {} } });
    post(CALL, { headers: bearer(paid.key) });
    post(PING);
    post({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    expect(lines).toHaveLength(3);
    expect(lines.map(l => [l.tool, l.tier, l.ok, l.status])).toEqual([
      ['pipe_burst', 'free', true, 'ok'],
      ['pipe_burst', 'free', false, 'invalid_input'],
      ['pipe_burst', 'paid', true, 'ok'],
    ]);
    for (const line of lines) {
      expect(Number.isInteger(line.duration_ms)).toBe(true);
      expect(line.ip_hash).toMatch(/^[0-9a-f]{12}$/);
    }
  });

  test('every golden case logs only the allowed fields and no argument value', () => {
    // Public synthetic fixture: random identifiers can contain an input year
    // by chance. Freeze identifiers and time without changing any assertions.
    const key = `ace_abcdef_${'a'.repeat(43)}`;
    const paid = { key, hash: access.sha256Hex(key) };
    const now = Date.UTC(2027, 0, 5, 10);
    const dateNow = jest.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const { post, lines } = client({ clock: () => now, env: {
        MCP_API_KEYS: `k_abcdef:paid:${paid.hash}`,
        MCP_LOG_SALT: 'usage-log-public-test-fixture',
      } });
      golden.cases.forEach((c, i) => {
        post({ jsonrpc: '2.0', id: i, method: 'tools/call', params: { name: c.tool, arguments: c.arguments } }, {
          ip: '203.0.113.77',
          headers: i % 2 ? bearer(paid.key) : {},
        });
      });
      post(PING, { headers: bearer('wrong-key-value-123') });
      expect(lines.length).toBe(golden.cases.length + 1);
      // The tool and client fields hold a listed name. An argument value such as "lease" or "other" may be
      // one, so those fields are checked against their lists and the rest is searched.
      const text = lines.map(({ tool, client, ...rest }) => JSON.stringify(rest)).join('\n');
      for (const line of lines) {
        if ('tool' in line) expect(TOOLS.map(t => t.name)).toContain(line.tool);
        if ('client' in line) expect(CLIENTS).toContain(line.client);
        for (const key of Object.keys(line)) expect(ALLOWED[line.event]).toContain(key);
      }
      for (const value of leaves(golden.cases.map(c => c.arguments))) {
        if (typeof value === 'string' && value.length >= 3) {
          expect(text).not.toContain(value);
        }
      }
      for (const secret of ['203.0.113.77', paid.key, paid.hash, 'wrong-key-value-123']) expect(text).not.toContain(secret);
    } finally {
      dateNow.mockRestore();
    }
  });

  test('the hashed client is stable within a day and salt, and differs across days and salts', () => {
    let now = Date.UTC(2027, 0, 5, 10);
    const salted = access.ipHasher({ MCP_LOG_SALT: 'a-long-test-salt-value' }, () => now);
    const sameSalt = access.ipHasher({ MCP_LOG_SALT: 'a-long-test-salt-value' }, () => now);
    const other = access.ipHasher({ MCP_LOG_SALT: 'another-long-salt-value' }, () => now);
    const first = salted('192.0.2.1');
    expect(sameSalt('192.0.2.1')).toBe(first);
    expect(other('192.0.2.1')).not.toBe(first);
    expect(salted('192.0.2.2')).not.toBe(first);
    now += 24 * 3600 * 1000;
    expect(salted('192.0.2.1')).not.toBe(first);
  });
});

describe('scripts/mcp-keys.mjs', () => {
  test('mint prints a key and an MCP_API_KEYS entry that the server accepts', () => {
    const out = execFileSync(process.execPath, [SCRIPT, 'mint', '--tier', 'paid'], { encoding: 'utf8' });
    const key = /^Key \(give to the user once\): (\S+)$/m.exec(out)[1];
    const entry = /^MCP_API_KEYS entry: (\S+)$/m.exec(out)[1];
    expect(key).toMatch(access.KEY_PATTERN);
    expect(entry).toBe(`k_${key.slice(4, 10)}:paid:${access.sha256Hex(key)}`);
    const { post } = client({ env: { MCP_API_KEYS: entry } });
    expect(post(PING, { headers: bearer(key) }).json.result._meta).toEqual({ 'com.aceengineer/tier': 'paid' });
  });

  test('hash reads a key on stdin and prints the same entry', () => {
    const out = execFileSync(process.execPath, [SCRIPT, 'hash', '--tier', 'team'], { input: `${team.key}\n`, encoding: 'utf8' });
    expect(out.trim().split('\n').pop()).toBe(`MCP_API_KEYS entry: ${team.entry}`);
  });

  test('bad input exits non-zero', () => {
    expect(() => execFileSync(process.execPath, [SCRIPT, 'mint', '--tier', 'Bad Tier'], { stdio: 'pipe' })).toThrow();
    expect(() => execFileSync(process.execPath, [SCRIPT, 'hash'], { input: 'nope\n', stdio: 'pipe' })).toThrow();
    expect(() => execFileSync(process.execPath, [SCRIPT], { stdio: 'pipe' })).toThrow();
  });
});
