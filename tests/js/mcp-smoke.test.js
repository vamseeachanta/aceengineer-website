/**
 * scripts/mcp-smoke.mjs runs against a local HTTP server built from the same
 * handler as api/mcp.js, so the test needs no network.
 */
const http = require('http');
const path = require('path');
const { execFile } = require('child_process');
const { nodeHandler, TOOLS } = require('../../mcp-server/server');

const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'mcp-smoke.mjs');

function listen(handler) {
  return new Promise(resolve => {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function runSmoke(url, env = {}) {
  return new Promise(resolve => {
    execFile(process.execPath, [SCRIPT, url], { timeout: 60000, env: { ...process.env, MCP_API_KEY: '', ...env } }, (error, stdout) => {
      resolve({ code: error ? error.code : 0, stdout });
    });
  });
}

const quiet = nodeHandler({ env: {}, log: () => {} });

test('every tool passes against the local server', async () => {
  const server = await listen(quiet);
  try {
    const { code, stdout } = await runSmoke(`http://127.0.0.1:${server.address().port}/api/mcp`);
    expect(code).toBe(0);
    for (const tool of TOOLS) expect(stdout).toMatch(new RegExp(`^PASS  ${tool.name} `, 'm'));
    expect(stdout).toMatch(/^PASS  initialize /m);
    expect(stdout).toMatch(/^PASS  server\/discover /m);
    expect(stdout).toMatch(new RegExp(`^PASS  tools/list +${TOOLS.length} tools`, 'm'));
    expect(stdout).not.toMatch(/^FAIL/m);
  } finally {
    server.close();
  }
}, 60000);

test('a changed number fails that tool and the exit code', async () => {
  // Wrap the handler so one tool's numeric result is altered on the way out.
  const tampered = (req, res) => {
    const end = res.end.bind(res);
    res.end = body => {
      const text = String(body || '');
      end(text.includes('"fatigue_life_years":') ? text.replace(/"fatigue_life_years":([0-9.]+)/g, '"fatigue_life_years":1') : body);
    };
    return quiet(req, res);
  };
  const server = await listen(tampered);
  try {
    const { code, stdout } = await runSmoke(`http://127.0.0.1:${server.address().port}/api/mcp`);
    expect(code).toBe(1);
    expect(stdout).toMatch(/^FAIL  sn_fatigue_life /m);
    expect(stdout).toMatch(/^PASS  pipe_burst /m);
  } finally {
    server.close();
  }
}, 60000);

test('an unreachable endpoint exits with code 2', async () => {
  const server = await listen(quiet);
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const { code, stdout } = await runSmoke(`http://127.0.0.1:${port}/api/mcp`);
  expect(code).toBe(2);
  expect(stdout).toMatch(/^FAIL  initialize /m);
}, 60000);

test('with MCP_API_KEY the smoke test sends the key and reports the tier', async () => {
  const { mintKey } = require('../../mcp-server/access');
  const minted = mintKey('paid');
  const keyed = nodeHandler({ env: { MCP_API_KEYS: minted.entry }, log: () => {} });
  const server = await listen(keyed);
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/mcp`;
    const good = await runSmoke(url, { MCP_API_KEY: minted.key });
    expect(good.code).toBe(0);
    expect(good.stdout).toMatch(/^PASS  initialize .*tier paid/m);
    const anon = await runSmoke(url);
    expect(anon.code).toBe(0);
    expect(anon.stdout).toMatch(/^PASS  initialize .*tier free/m);
    const bad = await runSmoke(url, { MCP_API_KEY: mintKey('paid').key });
    expect(bad.code).toBe(2);
    expect(bad.stdout).toMatch(/^FAIL  initialize .*HTTP 401/m);
  } finally {
    server.close();
  }
}, 60000);
