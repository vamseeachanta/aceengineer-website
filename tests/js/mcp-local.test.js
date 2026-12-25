/**
 * Local MCP mode (mcp-server/local.js, issue #443): the hosted handler over stdio,
 * with no network connection, no other process, no log and no file unless
 * --results-dir is given. docs/mcp/LOCAL.md is checked by starting each client
 * setting it gives.
 */
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { TOOLS } = require('../../mcp-server/server');
const { resultDigest } = require('../../mcp-server/digest');
const local = require('../../mcp-server/local');
const { checkCase } = require('../../scripts/mcp-live-check');
const golden = require('./fixtures/mcp-golden');

const ROOT = path.join(__dirname, '..', '..');
const LOCAL = path.join(ROOT, 'mcp-server', 'local.js');
const GUARD = path.join(__dirname, 'fixtures', 'mcp-local', 'no-network.js');
const LEAK = path.join(__dirname, 'fixtures', 'mcp-local', 'leaky-tool.js');
const PAGE = path.join(ROOT, 'docs', 'mcp', 'LOCAL.md');
const MARKER = '123.456789';

jest.setTimeout(120000);

function tempDir(label) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `mcp-local-${label}-`));
}

function listFiles(dir) {
  return fs.readdirSync(dir, { recursive: true }).sort();
}

/** A minimal MCP stdio client: newline-delimited JSON-RPC to a child process. */
function startClient(command, args, { cwd = ROOT, env = {} } = {}) {
  const child = spawn(command, args, {
    cwd,
    env: { PATH: process.env.PATH, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const pending = new Map();
  const stdoutLines = [];
  let stderr = '';
  let buffered = '';
  let nextId = 0;
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => { stderr += chunk; });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    buffered += chunk;
    let newline;
    while ((newline = buffered.indexOf('\n')) !== -1) {
      const line = buffered.slice(0, newline);
      buffered = buffered.slice(newline + 1);
      stdoutLines.push(line);
      const message = JSON.parse(line);
      const waiter = pending.get(message.id);
      if (waiter) {
        pending.delete(message.id);
        waiter(message);
      }
    }
  });
  const exited = new Promise(resolve => child.on('close', code => resolve(code)));
  const send = message => child.stdin.write(`${JSON.stringify(message)}\n`);
  return {
    request(method, params) {
      nextId += 1;
      const id = nextId;
      const reply = new Promise(resolve => pending.set(id, resolve));
      send({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
      return Promise.race([reply, exited.then(code => { throw new Error(`server exited (${code}): ${stderr}`); })]);
    },
    notify(method) {
      send({ jsonrpc: '2.0', method });
    },
    async close() {
      child.stdin.end();
      const code = await exited;
      return { code, stderr, stdoutLines, rest: buffered };
    },
  };
}

async function handshake(client) {
  const init = await client.request('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'mcp-local-test', version: '1' },
  });
  client.notify('notifications/initialized');
  return init;
}

const call = (client, name, args) => client.request('tools/call', { name, arguments: args });

function gitHead() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

describe('local mode with no results folder', () => {
  let session;
  let work;
  let home;

  beforeAll(async () => {
    work = tempDir('cwd');
    home = tempDir('home');
    const client = startClient(process.execPath, ['--require', GUARD, LOCAL], {
      cwd: work,
      env: { HOME: home, USERPROFILE: home, TMPDIR: work, GUARD_NO_WRITES: '1' },
    });
    const init = await handshake(client);
    const list = await client.request('tools/list');
    const examples = [];
    for (const tool of TOOLS) examples.push([tool.name, await call(client, tool.name, tool.example)]);
    const cases = [];
    for (const c of golden.cases) cases.push([c, await call(client, c.tool, c.arguments)]);
    const marked = await call(client, 'sling_tension', { load_kn: Number(MARKER), angle_from_vertical_deg: 30 });
    const attached = await client.request('tools/call', {
      name: 'sling_tension', arguments: { load_kn: Number(MARKER), angle_from_vertical_deg: 30 },
      _meta: { 'com.aceengineer/report': true },
    });
    const modern = await client.request('tools/list', {
      _meta: {
        'io.modelcontextprotocol/protocolVersion': '2026-07-28',
        'io.modelcontextprotocol/clientCapabilities': {},
      },
    });
    const closed = await client.close();
    session = { init, list, examples, cases, marked, attached, modern, ...closed };
  });

  afterAll(() => {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  });

  test('no network, process or file call is attempted', () => {
    expect(session.stderr).not.toMatch(/^GUARD /m);
  });

  test('no file is written in the working or home folder', () => {
    expect(listFiles(work)).toEqual([]);
    expect(listFiles(home)).toEqual([]);
  });

  test('an attachment without a results folder is a portable copy of the same calculation', () => {
    expect(session.attached.result.structuredContent).toEqual(session.marked.result.structuredContent);
    const { resource } = session.attached.result.content.at(-1);
    expect(resource.text).toContain('Unregistered copy');
    expect(resource.text).toContain(session.marked.result.structuredContent.review.digest);
  });

  test('stdout carries only JSON-RPC replies, one per request', () => {
    expect(session.rest).toBe('');
    const replies = session.stdoutLines.map(line => JSON.parse(line));
    expect(replies.every(reply => reply.jsonrpc === '2.0' && Number.isInteger(reply.id))).toBe(true);
    expect(replies.map(reply => reply.id)).toEqual(replies.map((_, i) => i + 1));
  });

  test('the handshake and tools/list are the hosted ones', () => {
    expect(session.init.result.protocolVersion).toBe('2025-11-25');
    expect(session.init.result.serverInfo.name).toBe('aceengineer');
    expect(session.init.result.serverInfo.title).toBe('Deckhand');
    expect(session.stderr).toContain('Deckhand, local mode');
    expect(session.list.result.tools.map(tool => tool.name)).toEqual(TOOLS.map(tool => tool.name));
    expect(session.modern.result.tools.map(tool => tool.name)).toEqual(TOOLS.map(tool => tool.name));
  });

  test('every tool example gives a result', () => {
    const failed = session.examples.filter(([, reply]) => !reply.result || reply.result.isError !== false).map(([name]) => name);
    expect(failed).toEqual([]);
  });

  test('every golden case matches', () => {
    expect(session.cases.length).toBe(golden.cases.length);
    const failed = session.cases
      .map(([c, reply]) => [`${c.tool}: ${c.label}`, checkCase(reply.result, c)])
      .filter(([, diffs]) => diffs.length);
    expect(failed).toEqual([]);
  });

  test('results carry the commit, and stderr repeats no input or result', () => {
    const envelope = session.marked.result.structuredContent;
    expect(envelope.inputs.load_kn).toBe(Number(MARKER));
    expect(envelope.code.commit).toBe(local.readCommit());
    expect(session.stderr).not.toContain(MARKER);
    expect(session.stderr).not.toContain(String(envelope.result.tension_per_leg_kn));
  });

  test('the start statement names the commit, source digest and every tool with its version', () => {
    const commit = local.readCommit();
    const head = gitHead();
    if (head) expect(commit).toBe(head);
    expect(session.stderr).toContain(`commit ${commit || 'unknown'}`);
    expect(session.stderr).toContain(`source ${local.sourceDigest()}`);
    expect(session.stderr).toContain('results folder: off');
    const version = commit ? `1.0.0+${commit.slice(0, 7)}` : '1.0.0';
    for (const tool of TOOLS) expect(session.stderr).toContain(`  ${tool.name} ${version}; ported from: `);
  });
});

test('the guard reports a tool that opens a socket or calls fetch', async () => {
  const work = tempDir('leak');
  const client = startClient(process.execPath, ['--require', GUARD, '--require', LEAK, LOCAL], { cwd: work, env: { HOME: work } });
  await handshake(client);
  const sling = await call(client, 'sling_tension', { load_kn: 100, angle_from_vertical_deg: 30 });
  const wave = await call(client, 'wave_number', TOOLS.find(tool => tool.name === 'wave_number').example);
  const { stderr } = await client.close();
  fs.rmSync(work, { recursive: true, force: true });
  expect(stderr).toMatch(/^GUARD net\.connect$/m);
  expect(stderr).toMatch(/^GUARD fetch$/m);
  expect(sling.result.isError).toBe(true);
  expect(wave.result.isError).toBe(true);
});

test('the results folder holds one JSON file per result, with its digest', async () => {
  const work = tempDir('results');
  const out = path.join(work, 'results', 'run-1');
  const client = startClient(process.execPath, ['--require', GUARD, LOCAL, '--results-dir', out], { cwd: work, env: { HOME: work } });
  await handshake(client);
  const sling = await call(client, 'sling_tension', { load_kn: 100, angle_from_vertical_deg: 30 });
  const wave = await call(client, 'wave_number', TOOLS.find(tool => tool.name === 'wave_number').example);
  const refused = await call(client, 'sling_tension', { load_kn: -1, angle_from_vertical_deg: 30 });
  const { stderr } = await client.close();
  expect(stderr).not.toMatch(/^GUARD /m);
  expect(stderr).toContain(`results folder: ${out}`);
  expect(refused.result.isError).toBe(true);

  const files = fs.readdirSync(out).sort();
  expect(files).toHaveLength(2);
  expect(files[0]).toMatch(/^DH-SLING-TENSION-\d{8}-0001\.json$/);
  expect(files[1]).toMatch(/^DH-WAVE-NUMBER-\d{8}-0001\.json$/);
  const records = files.map(file => JSON.parse(fs.readFileSync(path.join(out, file), 'utf8')));
  const replies = [sling, wave];
  records.forEach((record, i) => {
    const envelope = replies[i].result.structuredContent;
    expect(record.format).toBe('aceengineer-mcp-local-result/1');
    expect(record.report_id + '.json').toBe(files[i]);
    expect(record.date).toBe(record.written_at.slice(0, 10));
    expect(record.run_id).toBe(envelope.review.digest.slice(7, 19));
    expect(record.result).toEqual(envelope);
    expect(record.digest).toBe(resultDigest(record.result));
    expect(record.digest).toBe(envelope.review.digest);
    expect(record.commit).toBe(local.readCommit() || 'unknown');
    expect(record.source_digest).toBe(local.sourceDigest());
    expect(Number.isNaN(Date.parse(record.written_at))).toBe(false);
  });
  expect(records[0].arguments).toEqual({ load_kn: 100, angle_from_vertical_deg: 30 });
  expect(listFiles(work).filter(file => !file.startsWith('results'))).toEqual([]);
  fs.rmSync(work, { recursive: true, force: true });
});

describe('session details', () => {
  test('a saved result is read by the review command (review note on #451)', () => {
    const { readEnvelope } = require('../../scripts/mcp-review');
    const folder = tempDir('review');
    const session = local.createSession({ resultsDir: folder });
    const reply = JSON.parse(session.handleLine(JSON.stringify({
      jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'sling_tension', arguments: { load_kn: 100, angle_from_vertical_deg: 30 } },
    })));
    const [file] = fs.readdirSync(folder);
    const envelope = readEnvelope(fs.readFileSync(path.join(folder, file), 'utf8'));
    expect(envelope).toEqual(reply.result.structuredContent);
    expect(envelope.review.digest).toBe(resultDigest(envelope));
  });

  test('the register counts across restarts and starts again each UTC day', () => {
    const resultsDir = tempDir('register');
    const message = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'sling_tension', arguments: { load_kn: 100, angle_from_vertical_deg: 30 } } });
    try {
      for (const day of [20, 20, 21]) {
        const clock = () => new Date(Date.UTC(2026, 11, day));
        const session = local.createSession({ resultsDir, clock });
        expect(JSON.parse(session.handleLine(message)).result.isError).toBe(false);
      }
      expect(fs.readdirSync(resultsDir).sort()).toEqual([
        'DH-SLING-TENSION-20261220-0001.json', 'DH-SLING-TENSION-20261220-0002.json', 'DH-SLING-TENSION-20261221-0001.json',
      ]);
    } finally { fs.rmSync(resultsDir, { recursive: true, force: true }); }
  });

  test('a result that cannot be written is not returned', () => {
    const missing = path.join(tempDir('gone'), 'missing');
    const session = local.createSession({ resultsDir: missing });
    const reply = JSON.parse(session.handleLine(JSON.stringify({
      jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'sling_tension', arguments: { load_kn: 100, angle_from_vertical_deg: 30 } },
    })));
    expect(reply.id).toBe(7);
    expect(reply.result).toBeUndefined();
    expect(reply.error.message).toMatch(/could not be written to the results folder \(ENOENT\)/);
  });

  test('notifications get no reply and the hosted rate limit does not apply', () => {
    const session = local.createSession();
    expect(session.handleLine('{"jsonrpc":"2.0","method":"notifications/initialized"}')).toBeNull();
    expect(session.handleLine('   ')).toBeNull();
    for (let id = 1; id <= 400; id += 1) {
      const reply = JSON.parse(session.handleLine(JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' })));
      expect(reply.result).toEqual({});
    }
  });

  test('results carry the commit given to the session, with no API key or tier', () => {
    const commit = 'a'.repeat(40);
    const session = local.createSession({ commit });
    const reply = JSON.parse(session.handleLine(JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'sling_tension', arguments: { load_kn: 100, angle_from_vertical_deg: 30 } },
    })));
    expect(reply.result.structuredContent.code.commit).toBe(commit);
    expect(reply.result.structuredContent.review.tool_version).toBe('1.0.0+aaaaaaa');
    expect(reply.result._meta).toBeUndefined();
  });

  test('arguments', () => {
    expect(local.parseArgs([])).toEqual({ resultsDir: null, help: false });
    expect(local.parseArgs(['--results-dir', 'x']).resultsDir).toBe(path.resolve('x'));
    expect(local.parseArgs(['--results-dir=y']).resultsDir).toBe(path.resolve('y'));
    expect(() => local.parseArgs(['--results-dir'])).toThrow(/needs a folder/);
    expect(() => local.parseArgs(['--verbose'])).toThrow(/Unknown argument/);
  });

  test('the commit is read from .git files, including a worktree and packed refs, or MCP_LOCAL_COMMIT', () => {
    const dir = tempDir('git');
    const sha = 'b'.repeat(40);
    const common = path.join(dir, 'main', '.git');
    fs.mkdirSync(path.join(common, 'worktrees', 'wt'), { recursive: true });
    fs.writeFileSync(path.join(common, 'HEAD'), 'ref: refs/heads/main\n');
    fs.writeFileSync(path.join(common, 'packed-refs'), `# pack-refs\n${sha} refs/heads/main\n`);
    expect(local.readCommit(path.join(dir, 'main'), {})).toBe(sha);
    const wt = path.join(dir, 'wt');
    fs.mkdirSync(wt);
    fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(common, 'worktrees', 'wt')}\n`);
    fs.writeFileSync(path.join(common, 'worktrees', 'wt', 'HEAD'), 'ref: refs/heads/main\n');
    fs.writeFileSync(path.join(common, 'worktrees', 'wt', 'commondir'), '../..\n');
    expect(local.readCommit(wt, {})).toBe(sha);
    expect(local.readCommit(path.join(dir, 'none'), {})).toBeNull();
    expect(local.readCommit(path.join(dir, 'none'), { MCP_LOCAL_COMMIT: 'C'.repeat(40) })).toBe('c'.repeat(40));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('package.json starts local mode with npm run mcp:local and adds no dependency', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    expect(pkg.scripts['mcp:local']).toBe('node mcp-server/local.js');
    expect(pkg.dependencies).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// docs/mcp/LOCAL.md: every client setting starts a working server
// ---------------------------------------------------------------------------

function sections(text) {
  return Object.fromEntries(text.split(/^## /m).slice(1).map(part => {
    const newline = part.indexOf('\n');
    return [part.slice(0, newline).trim(), part.slice(newline + 1)];
  }));
}

function fences(text) {
  return [...text.matchAll(/^```(\w+)[^\n]*\n([\s\S]*?)^```[ \t]*$/gm)].map(m => ({ lang: m[1], body: m[2] }));
}

/** Server name, command and args of "claude|codex|gemini mcp add [--option value ...] <name> [--] <command> [args...]". */
function commandFromLine(line) {
  const rest = line.trim().split(/\s+/).slice(3);
  while (rest[0] && rest[0].startsWith('-') && rest[0] !== '--') rest.splice(0, rest[0].includes('=') ? 1 : 2);
  const name = rest.shift();
  if (rest[0] === '--') rest.shift();
  return { name, command: rest[0], args: rest.slice(1) };
}

/** The [mcp_servers.<name>] tables of a TOML snippet. Only command and args (a JSON-compatible array) are expected. */
function codexServers(body) {
  const servers = {};
  let current = null;
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const table = /^\[mcp_servers\.([A-Za-z0-9_-]+)\]$/.exec(line);
    if (table) {
      current = servers[table[1]] = {};
      continue;
    }
    const pair = /^([A-Za-z_]+)\s*=\s*(.+)$/.exec(line);
    if (!pair || !current) throw new Error(`unexpected TOML line: ${line}`);
    if (!['command', 'args'].includes(pair[1])) throw new Error(`unexpected key ${pair[1]}`);
    current[pair[1]] = JSON.parse(pair[2]);
  }
  return servers;
}

function settingsFromPage() {
  const parts = sections(fs.readFileSync(PAGE, 'utf8'));
  const found = [];
  for (const [heading, client] of [['Claude Code', 'claude'], ['OpenAI Codex CLI', 'codex'], ['Gemini CLI', 'gemini']]) {
    const blocks = fences(parts[heading] || '');
    for (const { lang, body } of blocks) {
      if (lang === 'bash') {
        for (const line of body.split('\n').filter(l => l.startsWith(`${client} mcp add`))) {
          found.push({ client, kind: 'command', ...commandFromLine(line) });
        }
      } else if (lang === 'json') {
        for (const [name, entry] of Object.entries(JSON.parse(body).mcpServers)) {
          if (client === 'claude') expect(entry.type).toBe('stdio');
          found.push({ client, kind: 'json', name, command: entry.command, args: entry.args });
        }
      } else if (lang === 'toml') {
        for (const [name, entry] of Object.entries(codexServers(body))) found.push({ client, kind: 'toml', name, ...entry });
      }
    }
  }
  return found;
}

describe('docs/mcp/LOCAL.md client settings', () => {
  const settings = settingsFromPage();

  test('each client has a command and a settings file entry', () => {
    const kinds = settings.map(s => `${s.client}:${s.kind}`).sort();
    expect(kinds).toEqual(['claude:command', 'claude:json', 'codex:command', 'codex:toml', 'gemini:command', 'gemini:json']);
    for (const s of settings) expect([s.name, s.command]).toEqual(['aceengineer-local', 'node']);
  });

  test('the page is linked from the install guide and the docs index', () => {
    expect(fs.readFileSync(path.join(ROOT, 'docs', 'mcp', 'INSTALL.md'), 'utf8')).toContain('(LOCAL.md)');
    expect(fs.readFileSync(path.join(ROOT, 'docs', 'README.md'), 'utf8')).toContain('(mcp/LOCAL.md)');
  });

  test.each(settings.map(s => [`${s.client} ${s.kind}`, s]))('%s starts the local server', async (_, setting) => {
    const work = tempDir('page');
    const args = setting.args.map(arg => arg
      .replace('/path/to/aceengineer-website', ROOT)
      .replace('/path/to/results', path.join(work, 'results')));
    expect(args[0]).toBe(LOCAL);
    const client = startClient(process.execPath, ['--require', GUARD, ...args], { cwd: work, env: { HOME: work } });
    const init = await handshake(client);
    const list = await client.request('tools/list');
    const reply = await call(client, 'sling_tension', { load_kn: 100, angle_from_vertical_deg: 30 });
    const { stderr, code } = await client.close();
    expect(code).toBe(0);
    expect(stderr).not.toMatch(/^GUARD /m);
    expect(init.result.serverInfo.name).toBe('aceengineer');
    expect(list.result.tools).toHaveLength(TOOLS.length);
    expect(reply.result.structuredContent.result.tension_per_leg_kn).toBeCloseTo(57.735026918962575, 12);
    const wanted = args.includes('--results-dir') ? 1 : 0;
    const out = path.join(work, 'results');
    expect(fs.existsSync(out) ? fs.readdirSync(out).length : 0).toBe(wanted);
    fs.rmSync(work, { recursive: true, force: true });
  });
});
