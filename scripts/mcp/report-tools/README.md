# Report entries, one file per tool

A tool added after the calculation report (#457) puts its report entries in `<tool>.js` here instead of
editing `report-labels.js`, `report-plots.js` and `report-answer.js`. Those three read every file in this
directory (`../report-tool-files.js`). A file may not require them: helpers are passed in.
`report-plots.js` refuses a file whose plot gives `still` instead of a `checks` list, or that gives `primary`.

```js
'use strict';

module.exports = {
  // Quantity, symbol, unit for each input and result field the shared table lacks (format of report-labels.js).
  // A field already in the shared table must have the same entry.
  labels: {
    some_input_m: ['Some input', 'x', 'm'],
    some_result_kn: ['Some result', 'F', 'kN'],
  },
  // The plot entry (format at the top of report-plots.js). `n` formats a number, `q(i, key)` gives value and unit,
  // `words` turns snake_case into words.
  plot: ({ n, q, words }) => ({
    checked: i => `Some check for ${q(i, 'some_input_m')}`,
    checks: ['what the engineer must still check outside this tool', 'one item per entry'],
    limit: { none: 'No limit is an input.' },
    sweep: { input: 'some_input_m', span: [0.5, 1.5], y: 'some_result_kn' },
  }),
  // Optional: the result sentence. Without it the report states the value of sweep.y
  // ("The some result is 12.5 kN."), so a tool whose sweep is { none } must give answer().
  answer: (i, r, n) => `The some result is ${n(r.some_result_kn)} kN.`,
};
```
