# Article standard for aceengineer.com

Aim: a reader can start using the result quickly, sees how to use it for their own case, and has the evidence to trust it.

## Order of every engineering article

1. Title as the reader's question or its answer. The title and the question in the executive summary are the only exceptions to the rule in `AGENTS.md` against question-style sentences; everywhere else that rule wins.
2. Executive summary, stands alone, at most 120 words, no reference to later sections: the question, the answer with its main number, who needs it and for which decision, what it does not decide.
3. "What you can do here": three lines. What is covered (regions, sizes, codes, years), what you may bring (your own data and in which form), what you get back.
4. The tool on the page, before any theory: choices with a worked example already filled in, so the first result shows without typing; answer in one sentence, then one chart, then the table. Own values allowed. A value between two stored cases is marked "Interpolated" and the exact calculation is offered; outside the range no number is given. No raw data file as the way in.
5. "Why you can trust it": what it was checked against, the largest difference, and the limits. Short, with numbers.
6. "Reproduce it with Deckhand": one short prompt to paste into an AI assistant connected to Deckhand, the numbers it returns (called and dated), one link to /mcp/.
7. Method, equations, sources and long tables below that, in folds (`<details>`), nothing removed that a checker needs.
8. Limits, references, then "Continual improvement".

## Style

Plain English, short sentences, main text above the folds at most about 700 words. Works on a phone and with the keyboard. Notice at the tool: "Screening result. Verify with a qualified engineer before use." No price, no client, no private person, no machine or seat.

## Notes for this repository

- Tool logic goes in `assets/js/` (see Routing in `AGENTS.md`), with a Jest test; the page holds only the wiring. Example: `assets/js/workability-engine.js` for `content/blog/workability-from-a-wave-scatter-diagram.html`.
- A reader's own data is worked out in the browser. If a page calls a live Deckhand tool instead, it says so to the reader before anything is sent.
- Every page ends with a "Continual improvement" section, so references come before it.
