Status: for owner approval (PR #272). Nothing is posted. Part 1 is proposed for Fri 18 Dec 2026 from `../fri18-F-DC1/`; `part-1-post.txt` carries the 20 December 2026 figures (151 GW, 41 GW); `../fri18-F-DC1/post.txt` keeps the 18 Dec text (150 GW, 40 GW) as that slot's record. Parts 2 to 5 keep the January dates below.

# Package: AI data centers as megaprojects, Parts 1 to 5 (January 2027)

## Length: what was used and why

- **Website lead post: 400 to 700 words, one infographic first.** At 238 words a minute for non-fiction
  ([Brysbaert 2019](https://www.gwern.net/doc/psychology/linguistics/2019-brysbaert.pdf), 190 studies), that is 2 to 3 minutes.
- **Further parts: 500 to 900 words, one idea each.** 2 to 4 minutes.
- **LinkedIn: 1,200 to 1,500 characters.** The limit is
  [3,000 characters](https://authoredup.com/blog/linkedin-character-limit). Published "best length" studies come from
  vendors and disagree; one suggests [1,300 to 1,600](https://supergrow.ai/blog/how-long-should-a-linkedin-post-be).
  The feed cuts a post at roughly [140 characters on mobile and 210 on desktop](https://medium.com/@artyom.shimanski/the-linkedin-see-more-cutoff-why-210-characters-decide-your-posts-fate-bc05bf211e0f),
  so the first line carries the point.

## Parts and proposed dates

Story words leave out tables, figures, captions and reference marks.

| Part | Title | Story words | Figures | Tables | Proposed date | Files here |
|---|---|---|---|---|---|---|
| 1 | AI data centers as megaprojects: what one gigawatt costs and what limits it | 656 | 2 | 1 | Fri 18 Dec 2026 | `part-1-*` |
| 2 | What a gigawatt of AI costs: two estimates, not one | 512 | 3 | 0 | Thu 7 Jan 2027 | `part-2-*` |
| 3 | Why the power equipment sets the opening date of an AI campus | 547 | 2 | 0 | Tue 12 Jan 2027 | `part-3-*` |
| 4 | Who is building the AI campuses, and how much of it is real | 536 | 3 | 0 | Thu 14 Jan 2027 | `part-4-*` |
| 5 | How to check the budget of an announced AI campus | 528 | 2 | 0 | Tue 19 Jan 2027 | `part-5-*` |
| A | Appendix A: cost data, method, assumptions and sources | reference | 2 | 12 | with Part 1 | |
| B | Appendix B: the campus tables | reference | 1 | 5 | with Part 1 | |

All seven website pages go live together when PR #272 is merged, because the parts link to each other and to the appendices.
The LinkedIn posts then follow the dates above. The offshore wind and LNG series are being split in the same way:
set the three calendars side by side before fixing dates, so that two series do not post on the same day.

## Each LinkedIn edition

`part-<n>-post.txt` (text with the website link) and `part-<n>-infographic.png` (1,200 px wide, the part's Figure 1).
Part 1 has a second image, `part-1-economics.png` (its Figure 2, NPV and IRR), for a comment or a second slide.

## How the power article (PR #281) fits

It follows as Parts 6 to 9, in the same format, from Thu 21 Jan 2027 at the same pace (21, 26, 28 Jan, 2 Feb).
Part 3 here says why power sets the date; Parts 6 to 9 say which supply to choose. Proposed split:

| Part | One idea | From sections of the draft |
|---|---|---|
| 6 (lead) | Powering a 1 GW campus: grid for the long term, a gas bridge only where the grid is years away | Summary, 10 |
| 7 | What each supply costs per MWh | 3 to 7 |
| 8 | How long each supply takes | 2, 3, 7 |
| 9 | Which supply fits which campus | 8, 9, 11 |
| Appendix C | Tables, permits, LCOE inputs and sources | the rest |

To change in that draft when it is split (it is not touched by this PR):

- It calls itself Part 2 and names later Parts 3 to 6. Those numbers are now taken. Its old Part 6, the pipeline of
  campuses, is Part 4 here. Typical design, site selection and strategy follow Part 9, with no dates.
- Turbine lead times differ between the two drafts: about three years here (GE Vernova, April 2026), more than five
  years for large units there (EPRI). Part 8 should explain the difference.
- Average step-up transformer lead time, same source: 143 weeks here, 144 there. Check the source and use one.

## Figures and data

The infographics come from `scripts/articles/ai_data_center_infographics.py`. Its inputs are the output of the
digitalmodel campus cost and NPV/IRR tools, the worldenergydata campus table and its cited economics inputs; `--refresh` rebuilds them.
