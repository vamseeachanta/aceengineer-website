'use strict';

// Preloaded (node --require) into the local MCP server by tests/js/mcp-local.test.js.
// Every Node function that opens a network connection or starts a process is
// replaced by one that writes "GUARD <name>" to stderr and throws. With
// GUARD_NO_WRITES=1, every function that writes or creates a file does the same.

const fs = require('fs');

const writeSync = fs.writeSync;
function report(name) {
  writeSync(2, `GUARD ${name}\n`);
  throw new Error(`blocked by test guard: ${name}`);
}
function block(target, names, prefix) {
  for (const name of names) {
    if (typeof target[name] !== 'function') continue;
    const label = `${prefix}.${name}`;
    target[name] = function blocked() { report(label); };
  }
}

const net = require('net');
block(net.Socket.prototype, ['connect'], 'net.Socket.prototype');
block(net, ['connect', 'createConnection'], 'net');
block(require('tls'), ['connect'], 'tls');
block(require('dgram'), ['createSocket'], 'dgram');
block(require('http'), ['request', 'get'], 'http');
block(require('https'), ['request', 'get'], 'https');
block(require('http2'), ['connect'], 'http2');
const dns = require('dns');
block(dns, ['lookup', 'lookupService', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'reverse'], 'dns');
block(dns.promises, ['lookup', 'lookupService', 'resolve', 'resolve4', 'resolve6', 'resolveAny', 'reverse'], 'dns.promises');
block(require('child_process'), ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'], 'child_process');
require('worker_threads').Worker = function blocked() { report('worker_threads.Worker'); };
globalThis.fetch = function blocked() { report('fetch'); };
if (typeof globalThis.WebSocket === 'function') globalThis.WebSocket = function blocked() { report('WebSocket'); };

if (process.env.GUARD_NO_WRITES === '1') {
  block(fs, ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createWriteStream', 'mkdir', 'mkdirSync',
    'mkdtemp', 'mkdtempSync', 'copyFile', 'copyFileSync', 'cp', 'cpSync', 'rename', 'renameSync', 'symlink', 'symlinkSync',
    'truncate', 'truncateSync'], 'fs');
  block(fs.promises, ['writeFile', 'appendFile', 'mkdir', 'mkdtemp', 'copyFile', 'cp', 'rename', 'symlink', 'truncate', 'open'], 'fs.promises');
  const open = fs.open;
  const openSync = fs.openSync;
  const writes = flags => typeof flags === 'number' ? (flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR)) !== 0
    : typeof flags === 'string' && /[wa+]/.test(flags);
  fs.openSync = function guardedOpenSync(file, flags, ...rest) {
    if (writes(flags)) report('fs.openSync');
    return openSync.call(fs, file, flags, ...rest);
  };
  fs.open = function guardedOpen(file, flags, ...rest) {
    if (writes(flags)) report('fs.open');
    return open.call(fs, file, flags, ...rest);
  };
  fs.writeSync = function guardedWriteSync(fd, ...rest) {
    if (fd > 2) report('fs.writeSync');
    return writeSync.call(fs, fd, ...rest);
  };
}
