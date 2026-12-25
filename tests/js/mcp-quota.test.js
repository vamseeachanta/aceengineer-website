'use strict';

const { Readable } = require('node:stream');
const { createHandler, nodeHandler, TOOLS } = require('../../mcp-server/server');
const { mintKey } = require('../../mcp-server/access');
const { memoryStore } = require('../../mcp-server/quota-store');
const golden = require('./fixtures/mcp-golden');

const first = mintKey('1');
const second = mintKey('1');
const third = mintKey('2');
const tool = TOOLS.find(t => t.name === 'pipe_burst');
const call = { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: tool.name, arguments: tool.example } };
const modern = { ...call, params: { ...call.params, _meta: {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientCapabilities': {},
} } };
const start = Date.UTC(2027, 11, 31, 23, 59, 59);
const limits = {
  monthly: { 1: { calls: 1, tokens: 10000 }, 2: { calls: 5, tokens: 1 } },
  daily: { calls: 1, tokens: 5000 },
};
const env = {
  MCP_API_KEYS: [first, second, third].map(k => k.entry).join(','),
  MCP_LOG_SALT: 'test-only-network-salt',
  MCP_QUOTA_ENABLED: '1',
  MCP_QUOTA_LIMITS: JSON.stringify(limits),
};
const server = (options = {}) => createHandler({ env, clock: () => start, quotaStore: memoryStore(), ...options });
const request = (key = first, message = call, clientIp = '192.0.2.1') => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(key && { authorization: `Bearer ${key.key}` }) },
  body: JSON.stringify(message),
  clientIp,
});
const result = reply => JSON.parse(reply.body).result;

afterEach(() => jest.restoreAllMocks());

test('without the switch the handler returns identical bytes synchronously and skips the store', () => {
  const read = jest.fn();
  const disabled = server({ env: { ...env, MCP_QUOTA_ENABLED: undefined }, quotaStore: { read } });
  const baseline = createHandler({ env: { MCP_API_KEYS: env.MCP_API_KEYS } });
  for (const key of [first, null]) {
    for (const message of [call, modern]) {
      const req = request(key, message);
      const reply = disabled(req);
      expect(reply.status).toBe(200);
      expect(reply).toEqual(baseline(req));
      expect(reply.headers['Access-Control-Expose-Headers']).not.toContain('Remaining');
    }
  }
  expect(read).not.toHaveBeenCalled();
});

test('two instances share a key across addresses and renew at the UTC month boundary', async () => {
  let now = start;
  const options = { clock: () => now, quotaStore: memoryStore() };
  const a = server(options);
  const b = server(options);
  const reply = await a(request());
  const tokens = Math.ceil(result(reply).content[0].text.length / 4);
  expect(reply.body).toBe(server({ env: { MCP_API_KEYS: first.entry } })(request()).body);
  expect(reply.headers['MCP-Calls-Remaining']).toBe('0');
  expect(reply.headers['MCP-Tokens-Remaining']).toBe(String(10000 - tokens));
  expect(reply.headers['Access-Control-Expose-Headers']).toContain('MCP-Calls-Remaining, MCP-Tokens-Remaining');

  const blocked = await b(request(first, modern, '192.0.2.2'));
  expect(blocked.status).toBe(200);
  expect(result(blocked)).toMatchObject({ isError: true, resultType: 'complete' });
  expect(result(blocked).content[0].text).toMatch(/monthly allowance.*1 call.*10000 reply tokens.*2028-01-01.*UTC/);
  expect(blocked.headers['MCP-Tokens-Remaining']).toBe(String(10000 - tokens));
  expect(result(await b(request(second))).isError).toBe(false);
  now += 1000;
  expect(result(await b(request())).isError).toBe(false);
});

test('the last reply can use up the token allowance while calls remain', async () => {
  const handle = server();
  const reply = await handle(request(third, modern));
  expect(result(reply).isError).toBe(false);
  expect(reply.headers).toMatchObject({ 'MCP-Calls-Remaining': '4', 'MCP-Tokens-Remaining': '0' });
  const blocked = result(await handle(request(third)));
  expect(blocked.isError).toBe(true);
  expect(blocked.content[0].text).toMatch(/5 calls.*1 reply token.*2028-01-01/);
});

test('extra calls apply to one key for one month and preserve its current count', async () => {
  let now = start;
  const options = { clock: () => now, quotaStore: memoryStore() };
  await server(options)(request());
  const extraCalls = { '2027-12': { [first.keyId]: 2 } };
  const handle = server({ ...options, env: { ...env, MCP_QUOTA_LIMITS: JSON.stringify({ ...limits, extraCalls }) } });
  expect((await handle(request())).headers['MCP-Calls-Remaining']).toBe('1');
  expect((await handle(request(second))).headers['MCP-Calls-Remaining']).toBe('0');
  now += 1000;
  expect((await handle(request())).headers['MCP-Calls-Remaining']).toBe('0');
});

test('anonymous calls share a daily network hash and reset at UTC midnight', async () => {
  let now = Date.UTC(2028, 1, 28, 23, 59, 59);
  const quotaStore = memoryStore();
  const add = jest.spyOn(quotaStore, 'add');
  const options = { clock: () => now, quotaStore };
  const a = server(options);
  const b = server(options);
  const reply = await a(request(null, call, '2001:db8::1'));
  expect(add).toHaveBeenCalledWith(expect.stringMatching(/^mcp:[a-f0-9]{12}:2028-02-28$/),
    Math.ceil(result(reply).content[0].text.length / 4), (now + 1000) / 1000);
  const blocked = result(await b(request(null, call, '2001:db8::2')));
  expect(blocked.isError).toBe(true);
  expect(blocked.content[0].text).toMatch(/daily allowance.*2028-02-29/);
  expect(result(await b(request(null, call, '2001:db8:1::2'))).isError).toBe(false);
  now += 1000;
  expect(result(await a(request(null, call, '2001:db8::1'))).isError).toBe(false);
  expect(add.mock.calls[2][0].split(':')[1]).not.toBe(add.mock.calls[0][0].split(':')[1]);
});

test('two simultaneous calls can exceed the limit by one and both are counted', async () => {
  const quotaStore = memoryStore();
  const a = server({ quotaStore });
  const b = server({ quotaStore });
  const replies = await Promise.all([a(request()), b(request())]);
  for (const reply of replies) expect(result(reply).isError).toBe(false);
  expect((await quotaStore.read(`mcp:${first.keyId}:2027-12`)).calls).toBe(2);
  expect(result(await a(request())).isError).toBe(true);
});

test('a burst of five simultaneous calls all pass the check and all count', async () => {
  const quotaStore = memoryStore();
  const add = jest.spyOn(quotaStore, 'add');
  const handle = server({ quotaStore });
  const replies = await Promise.all(Array.from({ length: 5 }, () => handle(request(null))));
  for (const reply of replies) expect(result(reply).isError).toBe(false);
  // daily.calls is 1, so the burst is over the call limit by 5 - 1 = 4.
  const [key] = add.mock.calls[0];
  expect(add.mock.calls.every(([k]) => k === key)).toBe(true);
  expect((await quotaStore.read(key)).calls).toBe(5);
  expect(result(await handle(request(null))).isError).toBe(true);
});

const workerReply = (text, isError = false) => ({
  state: isError ? 'refused' : 'ok',
  result: { isError, content: [{ type: 'text', text }], ...(isError ? {} : { structuredContent: {} }) },
});

test('forwarded calls are admitted and counted from the worker reply text', async () => {
  const quotaStore = memoryStore();
  const forward = jest.fn()
    .mockResolvedValueOnce(workerReply('Input refused.', true))
    .mockResolvedValueOnce(workerReply('x'.repeat(41)));
  const log = jest.fn();
  const handle = server({ quotaStore, forward, log });
  const refused = await handle(request());
  expect(result(refused).isError).toBe(true);
  expect(refused.headers['MCP-Calls-Remaining']).toBe('1');
  const reply = await handle(request());
  expect(result(reply).content[0].text).toBe('x'.repeat(41));
  // ceil(41 / 4) = 11 tokens; 10000 - 11 = 9989.
  expect(reply.headers).toMatchObject({ 'MCP-Calls-Remaining': '0', 'MCP-Tokens-Remaining': '9989' });
  expect(await quotaStore.read(`mcp:${first.keyId}:2027-12`)).toEqual({ calls: 1, tokens: 11 });
  const blocked = await handle(request());
  expect(result(blocked).isError).toBe(true);
  expect(result(blocked).content[0].text).toMatch(/monthly allowance/);
  expect(forward).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'quota_reached', ok: false }));
});

test('a burst of forwarded replies can exceed the token limit by their reply tokens', async () => {
  const quotaStore = memoryStore();
  const add = jest.spyOn(quotaStore, 'add');
  const tight = { ...env, MCP_QUOTA_LIMITS: JSON.stringify({ ...limits, daily: { calls: 100, tokens: 10 } }) };
  const forward = jest.fn().mockResolvedValue(workerReply('x'.repeat(44)));
  const handle = server({ env: tight, quotaStore, forward });
  const replies = await Promise.all(Array.from({ length: 5 }, () => handle(request(null))));
  for (const reply of replies) expect(result(reply).isError).toBe(false);
  // ceil(44 / 4) = 11 tokens each; 5 x 11 = 55, which is 55 - 10 = 45 over the limit.
  expect(await quotaStore.read(add.mock.calls[0][0])).toEqual({ calls: 5, tokens: 55 });
  expect(result(await handle(request(null))).isError).toBe(true);
  expect(forward).toHaveBeenCalledTimes(5);
});

test('with the allowance off, forwarded calls return a Promise and local calls do not', async () => {
  const off = { ...env, MCP_QUOTA_ENABLED: '' };
  const forward = jest.fn().mockResolvedValue(workerReply('y'));
  const forwarded = server({ env: off, forward })(request());
  expect(forwarded).toBeInstanceOf(Promise);
  expect(result(await forwarded).content[0].text).toBe('y');
  const local = server({ env: off })(request());
  expect(local).not.toBeInstanceOf(Promise);
  expect(result(local).isError).toBe(false);
});

test('only known tool calls read the store and only successful replies count', async () => {
  const quotaStore = memoryStore();
  const read = jest.spyOn(quotaStore, 'read');
  const add = jest.spyOn(quotaStore, 'add');
  const log = jest.fn();
  const handle = server({ quotaStore, log });
  for (const method of ['ping', 'initialize', 'tools/list']) {
    expect(handle(request(first, { ...call, method })).status).toBe(200);
  }
  expect(handle(request(first, { ...call, params: { name: 'missing' } })).status).toBe(200);
  expect(handle(request({ key: 'invalid' })).status).toBe(401);
  expect(handle(request(first, { ...call, params: { ...call.params, _meta: {
    'io.modelcontextprotocol/protocolVersion': 'unsupported',
  } } })).status).toBe(400);
  expect(read).not.toHaveBeenCalled();

  const refused = golden.cases.find(c => c.tool === tool.name && c.refused);
  for (const args of [{}, refused.arguments]) {
    expect(result(await handle(request(first, { ...call, params: { name: tool.name, arguments: args } }))).isError).toBe(true);
  }
  const compute = jest.spyOn(tool, 'compute').mockImplementationOnce(() => { throw new Error(); });
  expect(result(await handle(request())).isError).toBe(true);
  expect(add).not.toHaveBeenCalled();
  expect(result(await handle(request())).isError).toBe(false);
  expect(result(await handle(request())).isError).toBe(true);
  expect(add).toHaveBeenCalledTimes(1);
  expect(compute).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'quota_reached', ok: false }));
});

test.each(['read', 'add'])('an outage during %s leaves the reply intact and logs no store details', async operation => {
  const quotaStore = memoryStore();
  quotaStore[operation] = jest.fn().mockRejectedValue(new Error(first.key));
  const log = jest.fn();
  const reply = await server({ log, quotaStore })(request());
  expect(reply).toEqual(server({ env: { MCP_API_KEYS: first.entry } })(request()));
  expect(log).toHaveBeenCalledWith({ event: 'mcp_quota_unavailable', operation });
  expect(JSON.stringify(log.mock.calls)).not.toContain(first.key);
});

const redisEnv = { ...env, MCP_QUOTA_REDIS_URL: 'https://example.invalid', MCP_QUOTA_REDIS_TOKEN: 'test' };
const response = result => ({ ok: true, json: async () => ({ result }) });

test('the HTTP adapter waits for Redis and sends only the key ID, month, counts and expiry', async () => {
  const fetch = jest.spyOn(global, 'fetch').mockResolvedValueOnce(response(null)).mockResolvedValueOnce(response('[1,750]'));
  const handle = nodeHandler({ env: redisEnv, clock: () => start, log: jest.fn() });
  const { method, headers, body } = request();
  const req = Object.assign(Readable.from([body]), { method, headers });
  const res = { setHeader: jest.fn(), end: jest.fn() };
  await handle(req, res);
  expect(res.statusCode).toBe(200);
  expect(res.setHeader).toHaveBeenCalledWith('MCP-Tokens-Remaining', '9250');
  const text = result({ body: res.end.mock.calls[0][0] }).content[0].text;
  const key = `mcp:${first.keyId}:2027-12`;
  expect(fetch.mock.calls.map(([, options]) => JSON.parse(options.body))).toEqual([
    ['GET', key],
    ['EVAL', expect.stringContaining('EXAT'), 1, key, Math.ceil(text.length / 4), Date.UTC(2028, 0, 1) / 1000],
  ]);
});

test('invalid configuration leaves the handler synchronous and omits sensitive details from logs', () => {
  const log = jest.fn();
  const handle = server({ env: { ...redisEnv, MCP_QUOTA_LIMITS: first.key }, log });
  expect(handle(request()).status).toBe(200);
  expect(log.mock.calls[0]).toEqual([{ event: 'mcp_quota_unavailable', operation: 'config' }]);
});

test('a stalled Redis request aborts and the calculation still runs', async () => {
  const log = jest.fn();
  const fetch = jest.spyOn(global, 'fetch').mockImplementation((url, { signal }) =>
    new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))));
  const reply = await server({ env: redisEnv, quotaStore: undefined, log })(request());
  expect(result(reply).isError).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith({ event: 'mcp_quota_unavailable', operation: 'read' });
}, 2000);
