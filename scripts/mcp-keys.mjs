#!/usr/bin/env node
// Mint an API key for the AceEngineer MCP server and print the line to add
// to the MCP_API_KEYS environment variable in Vercel. Only the hash goes to
// Vercel; the key itself is shown once and is not stored anywhere.
//
//   node scripts/mcp-keys.mjs mint [--tier paid]
//   node scripts/mcp-keys.mjs hash [--tier paid] < key.txt   (rebuild the entry for an existing key)
//
// MCP_API_KEYS holds entries of the form <key_id>:<tier>:<sha256>, separated
// by commas. To revoke a key, delete its entry and redeploy.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { mintKey, sha256Hex, KEY_PATTERN } = require('../mcp-server/access.js');

function usage(message) {
  if (message) console.error(message);
  console.error('Usage: node scripts/mcp-keys.mjs mint [--tier <name>]');
  console.error('       node scripts/mcp-keys.mjs hash [--tier <name>] < key.txt');
  process.exit(1);
}

const [command, ...rest] = process.argv.slice(2);
let tier = 'paid';
for (let i = 0; i < rest.length; i += 1) {
  if (rest[i] === '--tier' && rest[i + 1]) tier = rest[(i += 1)];
  else usage(`Unknown argument: ${rest[i]}`);
}
if (!/^[a-z0-9_-]{1,20}$/.test(tier)) usage('Tier must be 1 to 20 characters: a-z, 0-9, - or _');

if (command === 'mint') {
  const minted = mintKey(tier);
  console.log(`Key (give to the user once): ${minted.key}`);
  console.log(`Key ID (safe to record and appears in logs): ${minted.keyId}`);
  console.log(`MCP_API_KEYS entry: ${minted.entry}`);
} else if (command === 'hash') {
  const key = readFileSync(0, 'utf8').trim();
  const match = KEY_PATTERN.exec(key);
  if (!match) usage('stdin does not hold a key of the form ace_<6 hex>_<43 characters>');
  console.log(`Key ID: k_${match[1]}`);
  console.log(`MCP_API_KEYS entry: k_${match[1]}:${tier}:${sha256Hex(key)}`);
} else {
  usage(command ? `Unknown command: ${command}` : undefined);
}
