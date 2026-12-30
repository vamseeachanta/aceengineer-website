'use strict';

// Shared set-up for the per-tool test files tests/js/mcp-tool-<slug>.test.js.
const fs = require('fs');
const path = require('path');
const { createHandler, TOOLS, NOTICE, ENDPOINT } = require('../../../mcp-server/server');
const golden = require('../fixtures/mcp-golden');
const { SENTINEL } = require('./_sentinel');

const ROOT = path.join(__dirname, '..', '..', '..');
const JSON_HEADERS = { 'content-type': 'application/json' };

function server(options = {}) {
  const handle = createHandler({ env: {}, ...options });
  const post = (message, headers = {}) => {
    const reply = handle({ method: 'POST', headers: { ...JSON_HEADERS, ...headers }, body: JSON.stringify(message) });
    return { ...reply, json: reply.body ? JSON.parse(reply.body) : null };
  };
  const call = (name, args, id = 1) => post({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }).json.result;
  return { handle, post, call };
}

const toolNamed = name => TOOLS.find(t => t.name === name);

/** The per-tool case modules tests/js/mcp-tools/<tool>.js, by tool name (see README.md). Read on call, not on load. */
function toolCases() {
  return Object.fromEntries(fs.readdirSync(__dirname).filter(f => f.endsWith('.js') && !f.startsWith('_')).sort()
    .map(f => [f.slice(0, -3), require(path.join(__dirname, f))]));
}

/** Rows a per-tool module adds to a shared table, with the tool name first: `limitCases` or `unitSlips`. */
const toolRows = key => Object.entries(toolCases()).flatMap(([name, cases]) => (cases[key] || []).map(row => [name, ...row]));

module.exports = { server, TOOLS, NOTICE, ENDPOINT, SENTINEL, golden, ROOT, JSON_HEADERS, toolNamed, toolCases, toolRows };
