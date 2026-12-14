'use strict';

// Vercel serverless function: the public, read-only MCP endpoint at
// https://www.aceengineer.com/api/mcp. All logic is in ../mcp-server.

const { nodeHandler } = require('../mcp-server/server');

module.exports = nodeHandler();
module.exports.config = { api: { bodyParser: false } };
