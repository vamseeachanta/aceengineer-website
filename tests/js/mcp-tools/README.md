# Per-tool input cases

One module per MCP tool added after the tool lists were generated, named `<tool>.js`.
`tests/js/mcp-server.test.js` reads every module here, so a new tool edits no shared test.

```js
'use strict';
const { SENTINEL } = require('./_sentinel');

module.exports = {
  // [label, mutate the example arguments, pattern the refusal text must match]
  badInputs: [
    ['missing field', a => { delete a.some_field; }, /some_field: field required/],
    ['above range', a => { a.some_field = SENTINEL; }, /some_field: must be at most 100/],
  ],
  // Numeric fields that must refuse a JSON number overflowing binary64.
  overflowFields: ['some_field'],
};
```

Tests of the tool's own behaviour go in `tests/js/mcp-tool-<slug>.test.js`, which can start with
`const { server, TOOLS, SENTINEL, golden } = require('./mcp-tools/_helpers');`.
