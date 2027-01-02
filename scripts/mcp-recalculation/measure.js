'use strict';

// Only names and inputs cross into Node. Use the production JSON-RPC handler.
const { createHandler, TOOLS } = require('../../mcp-server/server');
const fs = require('node:fs');
const calls = JSON.parse(fs.readFileSync(0, 'utf8'));
const results = calls.map(({name, args}, id) => {
  const handle = createHandler({env: {}});
  const response = handle({
    method: 'POST', headers: {'content-type': 'application/json'},
    body: JSON.stringify({jsonrpc: '2.0', id, method: 'tools/call', params: {name, arguments: args}}),
  });
  const {result, error} = JSON.parse(response.body);
  if (error || result.isError) return {error: error?.message || result.content[0].text};
  return result.structuredContent.result;
});
process.stdout.write(JSON.stringify({tools: TOOLS.map(t => t.name), results}));
