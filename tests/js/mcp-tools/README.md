# Per-tool input cases

One module per MCP tool added after the tool lists were generated, named `<tool>.js`.
`tests/js/mcp-server.test.js`, `tests/js/mcp-limits.test.js` and `tests/js/mcp-unit-check.test.js` read every
module here, so a new tool edits no shared test.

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
  // A tool with `verdicts` only, read by tests/js/mcp-limits.test.js and tests/js/mcp-unit-check.test.js.
  // [label, arguments whose demand is s times the limit, verdict field, value at the limit, value beyond it]
  limitCases: [
    ['some limit', (s, tool) => ({ ...tool.example, some_capacity: 10 / s }), 'pass_fail', 'PASS', 'FAIL'],
  ],
  // [change to the example, field named in the warning, verdict withheld (or null), the slip it stands for]
  unitSlips: [
    [{ some_field: 8000 }, 'some_field', 'pass_fail', 'value in the wrong unit'],
  ],
  // Only for a method with no code clause to cite: the result then publishes no citations.
  uncited: true,
};
```

`tests/js/mcp-tools/_helpers.js` reads these modules (`toolCases()`, `toolRows(key)`); files whose names start
with `_` are shared helpers, not tools.

Tests of the tool's own behaviour go in `tests/js/mcp-tool-<slug>.test.js`, which can start with
`const { server, TOOLS, SENTINEL, golden } = require('./mcp-tools/_helpers');`.
