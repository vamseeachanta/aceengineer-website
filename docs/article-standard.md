# Article standard for aceengineer.com

Source: the owner's reviews of 31 December 2026. The owner: "even more smooth and holistic for people to actually dive in ... simplify it for the audience, in terms of how they will use it, and give them the confidence that they can use it effectively."

## Order of every engineering article

1. Title as the reader's question or its answer.
2. Executive summary, stands alone, at most 120 words, no reference to later sections: the question, the answer with its main number, who needs it and for which decision, what it does not decide.
3. "What you can do here": three lines. What is covered (regions, sizes, codes, years), what you may bring (your own data and in which form), what you get back.
4. The tool on the page, before any theory: choices with a worked example already filled in, so the first result shows without typing; answer in one sentence, then one chart, then the table. Own values allowed. A value between two stored cases is marked "Interpolated" and the exact calculation is offered; outside the range no number is given. No raw data file as the way in.
5. "Why you can trust it": what it was checked against, the largest difference, and the limits. Short, with numbers.
6. "Reproduce it with Deckhand": one short prompt to paste into an AI assistant connected to Deckhand, the numbers it returns (called and dated), one link to /mcp/.
7. Method, equations, sources and long tables below that, in folds (`<details>`), nothing removed that a checker needs.
8. Limits, "Continual improvement", references.

## Style

Plain English, short sentences, main text above the folds at most about 700 words. Works on a phone and with the keyboard. Notice at the tool: "Screening result. Verify with a qualified engineer before use." No price, no client, no private person, no machine or seat.

## Notes for this repository

- Tool logic goes in `assets/js/` (see Routing in `AGENTS.md`), with a Jest test; the page holds only the wiring. Example: `assets/js/workability-engine.js` for `content/blog/workability-from-a-wave-scatter-diagram.html`.
- A reader's own data is worked out in the browser. If a page calls a live Deckhand tool instead, it says so to the reader before anything is sent.
- The job footer asks every page to end with "Continual improvement", so references come before it.
