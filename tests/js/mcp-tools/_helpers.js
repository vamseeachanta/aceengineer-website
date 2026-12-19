'use strict';

// Shared set-up for the per-tool test files tests/js/mcp-tool-<slug>.test.js.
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

module.exports = { server, TOOLS, NOTICE, ENDPOINT, SENTINEL, golden, ROOT, JSON_HEADERS, toolNamed };
