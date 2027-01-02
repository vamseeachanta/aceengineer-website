# Article standard for aceengineer.com

Source: the owner's text of 1 January 2027 (`~/ws/_pm/article-standard.txt`), copied here unchanged apart from Markdown layout. Notes for this repository follow it.

From the owner's reviews of 31 Dec 2026 and 1 Jan 2027. The owner: "even more smooth and holistic for people to actually dive in ... simplify it for the audience, in terms of how they will use it". And on 1 Jan: let people go through the article, get the information and move on. Every article reads and looks the same.

## Order of every engineering article

1. Title: short and factual, the subject in a few words ("Subsea pipeline wall thickness"). Headings too: state the subject or the finding. No question, no "what the public record says".
2. Executive summary, stands alone, at most 120 words, no reference to later sections: the question, the answer with its main number, who needs it and for which decision, what it does not decide. Directly under it one graphic that carries the answer (timeline, range bars or a schematic of a real public project), with short text on it and a tooltip per item.
3. "What you can do here": three lines. What is covered, what you may bring (your own data and in which form), what you get back.
4. The tool on the page where there is one, before any theory: choices with a worked example already filled in, so the first result shows without typing; answer in one sentence, then one chart. Own values allowed. A value between two stored cases is marked "Interpolated" and the exact calculation is offered; outside the range no number is given. No raw data file as the way in. Labels name the project, not the reader: "Project design pressure", not "Your design pressure".
5. A real public example where one exists: an existing project drawn as a schematic, with its published values beside ours, source named. Generic only when no public one is found, and then it says so.
6. Results as charts. Several options or sources: horizontal range bars (low to high) with the median marked; that median is the value used in any economics that follow. Sizes, plans or projects over time: bubble chart (year, size) that also shows where the worked case lies among the real ones. History: 20 years, with a switch to 10 and 5 years, averages for each, and a moving average. A table stays in the main text only if it is short and the reader decides from it.
7. "Why you can trust it": what it was checked against, the largest difference, and the limits. Short, with numbers.
8. Limits, "Continual improvement", and the series map as the shared graphic (same look in every article of a series, this part marked).
9. Appendices, lettered, at the end, each in a fold: equations and theory, method, long tables, detail by case, and "Reproduce it with Deckhand" (one short prompt, the numbers it returns, called and dated, one link to /mcp/). Nothing a checker needs is removed. References last. Every citation is a link to its reference, and every mention of a section, table, figure or appendix is a link to it; check with `python3 ~/ws/_pm/ref_links.py check PAGE.html` before the work is called done.

## Where codes are compared

Help the reader choose. The choice depends on the region and its regulator, the approval or certifying body (DNV, BV, ABS and others) and the client; show those first, then the numbers, and do not recommend one.

## Style

Plain English, short sentences, main text before the appendices at most about 700 words. Works on a phone, with the keyboard and without a mouse (tooltip text is also in the page). Use the shared article parts of the site (range bars, timeline, bubble, moving average, schematic, series map, appendix) and do not draw a private version. Notice at the tool: "Screening result. Verify with a qualified engineer before use." No price, no client, no private person, no machine or seat.

## Notes for this repository

- Tool logic goes in `assets/js/` (see Routing in `AGENTS.md`), with a Jest test; the page holds only the wiring. Example: `assets/js/workability-engine.js` for `content/blog/workability-from-a-wave-scatter-diagram.html`.
- The shared article parts are described in `docs/article-parts.md`. Appendix folds use the shared appendix part, lettered from A, so a link `#appendix-a` opens its fold.
- A reader's own data is worked out in the browser. If a page calls a live Deckhand tool instead, it says so to the reader before anything is sent.
- "Continual improvement" closes the main text, with the series map after it; the lettered appendices and then the references follow. Titles and headings carry no question mark; the summary states its question as a sentence, as `AGENTS.md` asks.
- Before a page is called done: its Jest tests, `npm run test:claims` and `python3 ~/ws/_pm/ref_links.py check` on the built page in `dist/`.

## Continual improvement

- Turn the order above into one shared check that every engineering article runs, so each page does not repeat it in its own test.
