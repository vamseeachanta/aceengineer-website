'use strict';

// Refused inputs for tool_details (read by tests/js/mcp-server.test.js).
module.exports = {
  // Reads the tool catalogue and cites no engineering source.
  uncited: true,
  badInputs: [
    ['a name that is not a tool', a => { a.tool = 'pipe_bursting'; }, /tool: no Deckhand tool named pipe_bursting; call find_tool/],
    ['a name with spaces', a => { a.tool = 'pipe burst'; }, /tool: /],
    ['a name that is not text', a => { a.tool = 7; }, /tool: /],
    ['no tool', a => { delete a.tool; }, /tool/],
    ['an unknown field', a => { a.domain = 'subsea'; }, /unknown field/],
  ],
};
