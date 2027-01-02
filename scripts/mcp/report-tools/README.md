# Report entries, one file per tool

A tool added after the calculation report (#457) puts its report entries in `<tool>.js` here instead of
editing `report-labels.js`, `report-plots.js` and `report-answer.js`. Those three read every file in this
directory (`../report-tool-files.js`). A file may not require them: helpers are passed in.

```js
'use strict';

module.exports = {
  // Quantity, symbol, unit for each input and result field the shared table lacks (format of report-labels.js).
  // A field already in the shared table must have the same entry.
  labels: {
    some_input_m: ['Some input', 'x', 'm'],
    some_result_kn: ['Some result', 'F', 'kN'],
    // A generic result key whose shared entry names another tool's quantity gets an entry for this tool only,
    // keyed '<tool>.<key>', or '<tool>.<path>.<key>' for one nested object ('<tool>.dominant.name').
    // The results table reads the path first, then the key, then the shared entry.
    'some_tool.name': ['Some element'],
  },
  // The plot entry (format at the top of report-plots.js). `n` formats a number, `q(i, key)` gives value and unit,
  // `words` turns snake_case into words.
  plot: ({ n, q, words }) => ({
    checked: i => `Some check for ${q(i, 'some_input_m')}`,
    still: 'what the engineer must still check outside this tool',
    limit: { none: 'No limit is an input.' },
    sweep: { input: 'some_input_m', span: [0.5, 1.5], y: 'some_result_kn' },
  }),
  // The result sentence: either the field whose value it states, or answer(inputs, result, n) returning a sentence.
  primary: 'some_result_kn',
};
```
