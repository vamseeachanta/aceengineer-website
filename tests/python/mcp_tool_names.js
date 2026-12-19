'use strict';

// Prints the tool names the MCP server lists, as JSON. Used by test_mcp_install_snippets.py.
const { TOOLS } = require('../../mcp-server/server');

process.stdout.write(JSON.stringify(TOOLS.map(tool => tool.name)));
