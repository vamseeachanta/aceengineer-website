'use strict';

const { randomBytes } = require('node:crypto');
const { Readable } = require('node:stream');
const { mintKey } = require('../../mcp-server/access');
const { nodeHandler, MAX_BODY_BYTES } = require('../../mcp-server/server');
const { createForwarder } = require('../../mcp-server/forward');
const { workerHandler } = require('../../mcp-server/worker');

const env = {
  MCP_BACKEND: 'self',
  MCP_SELF_ORIGIN: 'https://worker.example',
  MCP_SHARED_SECRET: randomBytes(32).toString('base64url'),
  VERCEL_GIT_COMMIT_SHA: 'a'.repeat(40),
};
const headers = { 'content-type': 'application/json' };
const auth = { ...headers, 'x-mcp-secret': env.MCP_SHARED_SECRET };
const args = { length_m: 1000, expansion_coefficient_per_c: 0.000012, temperature_change_c: 50 };
const call = { jsonrpc: '2.0', id: 'case', method: 'tools/call', params: { name: 'thermal_growth', arguments: args } };
const worker = workerHandler(env);

// Exercise both HTTP adapters without binding a socket.
async function invoke(handler, options) {
  const req = Object.assign(Readable.from([Buffer.from(options.body || '')]), options);
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(body) { this.body = body; },
  };
  await handler(req, res);
  return res;
}

async function transport(url, init) {
  const res = await invoke(worker, { ...init, url: url.pathname });
  return new Response(res.body, { status: res.statusCode, headers: res.headers });
}

function gateway(config = env, send = transport, options = {}) {
  const events = [];
  const fetch = jest.fn(send);
  const handle = nodeHandler({ ...options, env: config, forward: createForwarder(config, fetch), log: e => events.push(e) });
  async function post(message = call, extra = {}) {
    const reply = await invoke(handle, {
      method: 'POST', headers: { ...headers, ...extra }, body: JSON.stringify(message),
    });
    return { status: reply.statusCode, body: reply.body && JSON.parse(reply.body) };
  }
  return { post, events, fetch };
}

function checkGrowth(reply) {
  expect(reply.status).toBe(200);
  expect(reply.body.id).toBe(call.id);
  // Hand calculation: 1000 m * 0.000012 / C * 50 C = 0.6 m.
  expect(reply.body.result.structuredContent.result.free_growth_m).toBeCloseTo(0.6, 10);
}

test.each([undefined, 'vercel', 'unexpected'])('mode %s stays on the function', async mode => {
  const client = gateway({ ...env, MCP_BACKEND: mode });
  checkGrowth(await client.post());
  expect(client.fetch).not.toHaveBeenCalled();
});

test.each([
  { MCP_SHARED_SECRET: '' }, { VERCEL_GIT_COMMIT_SHA: '' },
  { MCP_SELF_ORIGIN: 'http://worker.example' }, { MCP_SELF_ORIGIN: 'https://user@localhost' },
  { MCP_SELF_ORIGIN: 'https://worker.example/path' }, { MCP_SELF_ORIGIN: 'invalid' },
])('bad configuration stays local without sending the secret (%#)', async change => {
  const client = gateway({ ...env, ...change });
  checkGrowth(await client.post());
  expect(client.fetch).not.toHaveBeenCalled();
});

test('modern keyed call keeps access, metadata and the public ID on the gateway', async () => {
  const key = mintKey('team');
  const client = gateway({ ...env, MCP_API_KEYS: key.entry });
  const _meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} };
  const message = { ...call, params: { ...call.params, _meta } };
  const reply = await client.post(message, {
    authorization: `Bearer ${key.key}`, cookie: 'ignored', 'x-mcp-secret': 'ignored', 'mcp-name': call.params.name,
  });
  checkGrowth(reply);
  expect(reply.body.result).toMatchObject({ resultType: 'complete', _meta: { 'com.aceengineer/tier': 'team' } });
  expect(client.fetch).toHaveBeenCalledTimes(1);
  const [url, init] = client.fetch.mock.calls[0];
  expect(url.href).toBe('https://worker.example/calculate');
  expect(init.redirect).toBe('error');
  expect(init.headers).toEqual(auth);
  expect(JSON.parse(init.body)).toEqual(call.params);
  expect(client.events).toEqual([
    { event: 'mcp_route', backend: 'self' },
    expect.objectContaining({ event: 'mcp_tool_call', key_id: key.keyId, status: 'ok' }),
  ]);
  for (const secret of [env.MCP_SHARED_SECRET, key.key]) expect(JSON.stringify([client.events, reply])).not.toContain(secret);
});

test('preflight, protocol checks, discovery and notifications stay on the gateway', async () => {
  const client = gateway({ ...env, MCP_API_KEYS: mintKey().entry });
  expect((await client.post(call, { authorization: 'Bearer invalid' })).status).toBe(401);
  expect((await client.post(call, { origin: 'null' })).status).toBe(403);
  expect((await client.post(call, { 'mcp-protocol-version': 'invalid' })).status).toBe(400);
  expect((await client.post({ ...call, id: undefined })).status).toBe(202);
  expect((await client.post({ ...call, method: 'tools/list' })).body.result.tools.length).toBeGreaterThan(0);
  expect((await client.post({ ...call, params: { name: 'missing' } })).body.error.code).toBe(-32602);
  expect((await client.post({ ...call, pad: 'x'.repeat(MAX_BODY_BYTES) })).status).toBe(413);
  expect(client.fetch).not.toHaveBeenCalled();
});

test('a legitimate refusal is final', async () => {
  const client = gateway();
  const reply = await client.post({ ...call, params: { ...call.params, arguments: {} } });
  expect(reply.body.result.isError).toBe(true);
  expect(client.events[0].backend).toBe('self');
  expect(client.events[1].status).toBe('invalid_input');
});

test.each(['headers', 'body'])('deadline covers stalled %s and spends one allowance', async phase => {
  jest.useFakeTimers();
  try {
    const stall = () => new Promise(() => {});
    const send = phase === 'headers' ? stall : async () => ({
      status: 200, headers: new Headers(headers), body: { async *[Symbol.asyncIterator]() { await stall(); } },
    });
    const client = gateway(env, send, { callsPerMinute: 1, clock: () => 0 });
    const pending = client.post();
    await jest.advanceTimersByTimeAsync(0);
    const signal = client.fetch.mock.calls[0][1].signal;
    await jest.advanceTimersByTimeAsync(1999);
    expect(signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    checkGrowth(await pending);
    expect((await client.post()).status).toBe(429);
    expect(client.fetch).toHaveBeenCalledTimes(1);
    expect(client.events[0].backend).toBe('fallback');
    expect(client.events.filter(e => e.event === 'mcp_tool_call')).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});

test.each([
  async () => { throw new Error('offline'); },
  async () => new Response(null, { status: 503 }),
  async () => new Response('not JSON', { headers }),
  async (url, init) => {
    const valid = await (await transport(url, init)).text();
    return new Response(valid.padEnd(256 * 1024 + 1), { headers });
  },
  async (url, init) => transport(url, { ...init, headers }),
  ...['revision', 'request', 'digest'].map(field => async (url, init) => {
    const reply = await (await transport(url, init)).json();
    if (field === 'digest') reply.result.structuredContent.review.digest = 'invalid';
    else reply[field] = 'invalid';
    return new Response(JSON.stringify(reply), { headers });
  }),
])('unavailable or invalid worker reply falls back once (%#)', async send => {
  const client = gateway(env, send);
  checkGrowth(await client.post());
  expect(client.events[0].backend).toBe('fallback');
  expect(client.fetch).toHaveBeenCalledTimes(1);
});

test('health and calculations require the secret and the worker enforces limits', async () => {
  expect(() => workerHandler({ ...env, MCP_SHARED_SECRET: '' })).toThrow();
  for (const [url, method] of [['/healthz', 'GET'], ['/calculate', 'POST']]) {
    for (const supplied of [headers, { ...headers, 'x-mcp-secret': randomBytes(32).toString('base64url') }]) {
      expect((await invoke(worker, { url, method, headers: supplied })).statusCode).toBe(401);
    }
  }
  const health = await invoke(worker, { url: '/healthz', method: 'GET', headers: auth });
  expect(health.statusCode).toBe(200);
  expect(JSON.parse(health.body)).toEqual({ revision: env.VERCEL_GIT_COMMIT_SHA });
  const request = { method: 'POST', url: '/calculate', headers: auth };
  expect((await invoke(worker, { ...request, url: '/other' })).statusCode).toBe(404);
  expect((await invoke(worker, { ...request, body: '{' })).statusCode).toBe(400);
  expect((await invoke(worker, { ...request, body: 'x'.repeat(MAX_BODY_BYTES + 1) })).statusCode).toBe(413);
});

test('public entry point forwards all independent reference cases without fallback', async () => {
  const { cases } = require('./fixtures/mcp-golden');
  const { checkCase } = require('../../scripts/mcp-live-check');
  const runtime = jest.replaceProperty(process, 'env', { ...process.env, ...env, MCP_RATE_LIMIT_ANON: String(cases.reduce((n, c) => n + ((require('../../mcp-server/server').TOOLS.find(t => t.name === c.tool) || {}).stepCount || 1), 0)) });
  const send = jest.spyOn(globalThis, 'fetch').mockImplementation(transport);
  const logger = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    let handle;
    jest.isolateModules(() => { handle = require('../../api/mcp'); });
    for (const example of cases) {
      const params = { name: example.tool, arguments: example.arguments };
      const response = await invoke(handle, { method: 'POST', headers, body: JSON.stringify({ ...call, params }) });
      expect(response.statusCode).toBe(200);
      const diffs = checkCase(JSON.parse(response.body).result, example);
      expect({ tool: example.tool, diffs }).toEqual({ tool: example.tool, diffs: [] });
    }
    expect(send).toHaveBeenCalledTimes(cases.length);
    const events = logger.mock.calls.map(([entry]) => JSON.parse(entry));
    expect(events.filter(e => e.event === 'mcp_route' && e.backend === 'self')).toHaveLength(cases.length);
  } finally {
    runtime.restore();
    send.mockRestore();
    logger.mockRestore();
  }
});

test('a forwarded call with numbers as text gets the same envelope and the same _meta note as a local one', async () => {
  const asText = Object.fromEntries(Object.entries(args).map(([k, v]) => [k, String(v)]));
  const message = { ...call, params: { ...call.params, arguments: asText } };
  const client = gateway();
  const forwarded = await client.post(message);
  expect(client.fetch).toHaveBeenCalledTimes(1);
  checkGrowth(forwarded);
  const local = await gateway({ ...env, MCP_BACKEND: 'vercel' }).post(message);
  const real = await gateway().post();
  expect(forwarded.body.result.structuredContent).toEqual(real.body.result.structuredContent);
  expect(forwarded.body.result._meta).toEqual(local.body.result._meta);
  expect(forwarded.body.result._meta['com.aceengineer/text_read_as_values'])
    .toEqual(['expansion_coefficient_per_c', 'length_m', 'temperature_change_c']);
  expect(real.body.result._meta).toBeUndefined();
});
