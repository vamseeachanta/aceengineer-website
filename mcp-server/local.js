#!/usr/bin/env node
'use strict';

// Local mode runs the public server's tool handler (server.js createHandler)
// over standard input and output for MCP clients that start a local process.
//
//   npm run mcp:local
//   node mcp-server/local.js [--results-dir <folder>]
//
// - Transport: MCP stdio. One JSON-RPC message per line on stdin, one reply per
//   line on stdout. stdout carries nothing else.
// - The process opens no network connection, starts no other process and logs no
//   input or result. The start banner on stderr states the commit, a digest of
//   the server source and data, and each tool with its version and edition basis.
// - --results-dir <folder> writes each successful tool result to that folder as
//   one JSON file with its digest. Off by default; without it nothing is written.
//
// docs/mcp/LOCAL.md gives the client settings.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createHandler, TOOLS, SERVER_INFO, LEGACY_VERSIONS, MODERN_VERSIONS } = require('./server');
const { resultDigest, toolVersion } = require('./digest');

const REPO_ROOT = path.join(__dirname, '..');
const SOURCE_DIR = __dirname;
// Effectively no rate limit: one user on one machine. The hosted limit exists for a shared endpoint.
const NO_LIMIT = Number.MAX_SAFE_INTEGER;
const USAGE = 'Usage: node mcp-server/local.js [--results-dir <folder>]\n'
  + 'MCP over stdio. Nothing is sent over the network and nothing is written unless --results-dir is given.\n';

// ---------------------------------------------------------------------------
// Commit and source digest, read from files only (no git process)
// ---------------------------------------------------------------------------

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** The directory that holds HEAD, and the one that holds shared refs (they differ in a git worktree). */
function gitDirs(root) {
  const dotGit = path.join(root, '.git');
  let stat;
  try {
    stat = fs.statSync(dotGit);
  } catch {
    return null;
  }
  let gitDir = dotGit;
  if (stat.isFile()) {
    const match = /^gitdir:\s*(.+)$/m.exec(readText(dotGit) || '');
    if (!match) return null;
    gitDir = path.resolve(root, match[1].trim());
  }
  const common = readText(path.join(gitDir, 'commondir'));
  return { gitDir, commonDir: common ? path.resolve(gitDir, common.trim()) : gitDir };
}

function resolveRef(dirs, ref) {
  for (const dir of [dirs.gitDir, dirs.commonDir]) {
    const loose = readText(path.join(dir, ref));
    if (loose && /^[0-9a-f]{40}\s*$/.test(loose)) return loose.trim();
  }
  const packed = readText(path.join(dirs.commonDir, 'packed-refs')) || '';
  for (const line of packed.split('\n')) {
    const [sha, name] = line.trim().split(' ');
    if (name === ref && /^[0-9a-f]{40}$/.test(sha)) return sha;
  }
  return null;
}

/**
 * The commit of the checkout, from MCP_LOCAL_COMMIT (for a copy without .git) or from .git/HEAD.
 * Returns null when neither gives a 40-character hexadecimal SHA.
 */
function readCommit(root = REPO_ROOT, env = process.env) {
  const given = String(env.MCP_LOCAL_COMMIT || '').trim().toLowerCase();
  if (/^[0-9a-f]{40}$/.test(given)) return given;
  const dirs = gitDirs(root);
  if (!dirs) return null;
  const head = (readText(path.join(dirs.gitDir, 'HEAD')) || '').trim();
  if (/^[0-9a-f]{40}$/.test(head)) return head;
  const match = /^ref:\s*(\S+)$/.exec(head);
  return match ? resolveRef(dirs, match[1]) : null;
}

function filesUnder(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap(entry => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return filesUnder(full, base);
      return entry.isFile() ? [path.relative(base, full).split(path.sep).join('/')] : [];
    });
}

/**
 * SHA-256 over every file in mcp-server/ (code and bundled data), path and content.
 * It changes with any local edit, which the commit alone does not show.
 */
function sourceDigest(dir = SOURCE_DIR) {
  const hash = crypto.createHash('sha256');
  for (const file of filesUnder(dir)) {
    hash.update(`${file}\0`);
    hash.update(fs.readFileSync(path.join(dir, file)));
    hash.update('\0');
  }
  return `sha256:${hash.digest('hex')}`;
}

function editionText(tool) {
  if (!tool.editionBasis) return 'none cited';
  if (typeof tool.editionBasis === 'function') return 'set by the inputs; given in each result';
  return String(tool.editionBasis);
}

function portedText(tool) {
  if (!tool.portedFrom || !tool.portedFrom.length) return 'not ported';
  return `${tool.portedPackage || 'digitalmodel'} ${tool.portedFrom.join(', ')}`;
}

/** The start statement: everything needed to repeat a result later. No input or result appears in it. */
function startInfo({ commit, digest, resultsDir }) {
  const version = toolVersion({ server: `${SERVER_INFO.name} ${SERVER_INFO.version}`, commit });
  return {
    server: `${SERVER_INFO.name} ${SERVER_INFO.version}`,
    mode: 'local stdio, no network',
    commit: commit || 'unknown',
    source_digest: digest,
    node: process.version,
    protocol_versions: [...MODERN_VERSIONS, ...LEGACY_VERSIONS],
    results_dir: resultsDir || 'off',
    tools: TOOLS.map(tool => ({
      name: tool.name,
      version: version,
      ported_from: portedText(tool),
      edition_basis: editionText(tool),
    })),
  };
}

function bannerText(info) {
  const lines = [
    `AceEngineer MCP server, local mode: ${info.server}`,
    `commit ${info.commit}`,
    `source ${info.source_digest} (all files in mcp-server/)`,
    `node ${info.node}; protocol ${info.protocol_versions.join(', ')}`,
    'network: none; log of inputs and results: none',
    `results folder: ${info.results_dir}`,
    `tools (${info.tools.length}):`,
    ...info.tools.map(t => `  ${t.name} ${t.version}; ported from: ${t.ported_from}; edition basis: ${t.edition_basis}`),
  ];
  return `${lines.join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const options = { resultsDir: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--results-dir') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--results-dir needs a folder');
      options.resultsDir = path.resolve(value);
      i += 1;
    } else if (arg.startsWith('--results-dir=')) {
      const value = arg.slice('--results-dir='.length);
      if (!value) throw new Error('--results-dir needs a folder');
      options.resultsDir = path.resolve(value);
    } else throw new Error(`Unknown argument ${arg}`);
  }
  return options;
}

function safeName(text) {
  return String(text).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
}

/**
 * One local session. handleLine(text) returns the reply line, or null for a notification.
 * The handler is the hosted one; only its environment differs: no API keys, no usage log, no rate limit.
 */
function createSession({ commit = null, digest = null, resultsDir = null, clock = () => new Date() } = {}) {
  const handle = createHandler({
    env: commit ? { VERCEL_GIT_COMMIT_SHA: commit } : {},
    callsPerMinute: NO_LIMIT,
    keyCallsPerMinute: NO_LIMIT,
  });
  let sequence = 0;

  function record(message, structured) {
    sequence += 1;
    const now = clock();
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    const file = path.join(resultsDir, `${stamp}-${String(sequence).padStart(4, '0')}-${safeName(structured.tool)}.json`);
    const entry = {
      format: 'aceengineer-mcp-local-result/1',
      tool: structured.tool,
      arguments: message.params.arguments === undefined ? {} : message.params.arguments,
      digest: resultDigest(structured),
      digest_basis: 'sha256 of the canonical JSON of result without its review block (mcp-server/digest.js resultDigest)',
      commit: commit || 'unknown',
      source_digest: digest,
      written_at: now.toISOString(),
      result: structured,
    };
    fs.writeFileSync(file, `${JSON.stringify(entry, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  }

  function handleLine(line) {
    const text = String(line).trim();
    if (!text) return null;
    const reply = handle({ method: 'POST', headers: { 'content-type': 'application/json' }, body: text, clientIp: '127.0.0.1' });
    if (!reply.body) return null;
    if (resultsDir) {
      const body = JSON.parse(reply.body);
      const structured = body.result && body.result.isError === false ? body.result.structuredContent : null;
      if (structured) {
        try {
          record(JSON.parse(text), structured);
        } catch (error) {
          // The user asked for a record of every result: refuse to return one that was not written.
          const code = typeof error.code === 'string' ? ` (${error.code})` : '';
          return JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            error: { code: -32603, message: `The result could not be written to the results folder${code}. No result is returned.` },
          });
        }
      }
    }
    return reply.body;
  }

  return { handleLine };
}

function main(argv = process.argv.slice(2), io = { stdin: process.stdin, stdout: process.stdout, stderr: process.stderr }) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    io.stderr.write(`${error.message}\n${USAGE}`);
    process.exitCode = 2;
    return;
  }
  if (options.help) {
    io.stderr.write(USAGE);
    return;
  }
  // stdout is the protocol channel. Nothing in the server logs, and nothing else may print to it.
  console.log = () => {};
  console.info = () => {};
  if (options.resultsDir) {
    try {
      fs.mkdirSync(options.resultsDir, { recursive: true });
      fs.accessSync(options.resultsDir, fs.constants.W_OK);
    } catch (error) {
      io.stderr.write(`The results folder cannot be written: ${options.resultsDir} (${error.code || 'error'})\n`);
      process.exitCode = 2;
      return;
    }
  }
  const commit = readCommit();
  const digest = sourceDigest();
  io.stderr.write(bannerText(startInfo({ commit, digest, resultsDir: options.resultsDir })));
  const session = createSession({ commit, digest, resultsDir: options.resultsDir });

  let buffered = '';
  io.stdin.setEncoding('utf8');
  io.stdin.on('data', chunk => {
    buffered += chunk;
    let newline = buffered.indexOf('\n');
    while (newline !== -1) {
      const line = buffered.slice(0, newline);
      buffered = buffered.slice(newline + 1);
      const reply = session.handleLine(line);
      if (reply !== null) io.stdout.write(`${reply}\n`);
      newline = buffered.indexOf('\n');
    }
  });
  io.stdin.on('end', () => {
    const reply = session.handleLine(buffered);
    if (reply !== null) io.stdout.write(`${reply}\n`);
  });
}

if (require.main === module) main();

module.exports = { createSession, readCommit, sourceDigest, startInfo, bannerText, parseArgs, main };
