'use strict';

// Keep draft discovery and smoke cases separate from the released registry.
function loadDraft() {
  const previous = process.env.MCP_DRAFT_TOOLS;
  let helpers;
  try {
    process.env.MCP_DRAFT_TOOLS = '1';
    jest.isolateModules(() => { helpers = require('./_helpers'); });
  } finally {
    if (previous === undefined) delete process.env.MCP_DRAFT_TOOLS;
    else process.env.MCP_DRAFT_TOOLS = previous;
  }
  return helpers;
}

module.exports = loadDraft;
