# Deckhand Chronicles release package: format used for DHC1

Not published. Sources of the format, in order of authority:

1. The newsletter playbook (last updated 9 Dec 2026), sections 1, 3 and 6.
2. The released site pages: `content/blog/hse-statistics-reading-an-incident.html` (HSE1),
   `content/blog/mudmat-installation-weather-windows.html` (installation optimization Part 1),
   `content/blog/fracture-mechanics-fundamentals.html` (fitness for service Part 2).
3. The earlier LinkedIn kit style:
   navy #0b3d5c ground, teal #2BB2A6 rule, teal-lift #3FC4B8 text, wordmark "Ace" white and "Engineer" teal.

The desk's own package template and the W49 and W50 weekly editions sit on the
Windows desk machines and could not be read from this machine. The layout below follows the playbook's file
list (title.txt, post.txt, cover.png, figure PNGs, body-flat.html).

## Three layers per article (playbook section 1)

1. **Profile post** (`post.txt`): the approved brief only. One fact title line, three fact bullets, then
   3 to 5 hashtags. No "Full article" line and no website link.
2. **Newsletter edition**: the whole article as static content. Each chart, figure and table becomes a 1,200 px
   image with its title kept as text. Under the summary graphic: "Make engineering enjoyable again", then
   "Interactive version with clickable charts: <site URL>". At the end: the interactive-version link and the
   follow line. Words that only fit the interactive page ("click", "toggle", "hover") become plain wording.
   Cover image 1280 x 720.
3. **Website page** on aceengineer.com: the interactive version. It goes live first so the edition's links work.

## Folder per article: `.planning/dhc1/packages/<day>-<KEY>/`

| File | Content |
|---|---|
| `package.md` | All fields below in one page, plus the link check table |
| `title.txt` | Newsletter title, one line |
| `post.txt` | Profile post text, exactly as it is to be pasted |
| `cover.json`, `cover.png`, `cover.html` | Cover spec, the 1280 x 720 image, and its source |

`package.md` fields, in this order:

- **Newsletter title**: the article title as approved (or as drafted, for owner approval).
- **Subtitle**: one line under the title. The series and part, for example
  "Offshore installation optimization · Part 2".
- **Short summary**: the edition description, at most 2 sentences (about 250 characters), taken from the
  article's own opening facts. For approved articles, wording comes from the approved text.
- **Tagline**: `Make engineering enjoyable again` (exact, as on every released page).
- **Cover graphic**: `cover.png` (1280 x 720).
- **Profile post text**: as in `post.txt`.
- **Website page**: the public URL `https://www.aceengineer.com/blog/<slug>.html` and the branch or commit it is on.
- **Edition lines**: the two fixed lines placed under the summary graphic, and the closing lines:
  - `Make engineering enjoyable again`
  - `Interactive version with clickable charts: <site URL>`
  - closing: `Interactive version with clickable charts: <site URL>` then
    `For more engineering articles, follow The Deckhand Chronicles on LinkedIn.`
- **Figures for the edition**: each figure and table id and title, for the 1,200 px export.
- **Desk steps not done here**: `to_linkedin.py`, `flatten.py`, figure PNGs and `body-flat.html` are built
  on the desk machine from the site page; the owner presses Publish or Schedule.
- **Link check**: every external link in the page and package, with its HTTP status.

## Fixed public text

- Masthead (site pages): "The Deckhand Chronicles is AceEngineer's newsletter on using AI in everyday engineering work."
- Follow line (site pages): `For more engineering articles, follow <a href="https://www.linkedin.com/newsletters/7531065859318972417/">The Deckhand Chronicles on LinkedIn</a>.`
- Sign-off on release copy: `Approved: Vamsee Achanta, <date>`.
- No em or en dashes, no "we" outside the fixed masthead lines, no client names, job numbers, hosts or local paths.

## Cover graphic

`uv run python .planning/dhc1/tools/make_cover.py <cover.json> <cover.png>` (renders with system Chrome through
Playwright; set NODE_PATH to a node_modules folder that has Playwright, default `./node_modules`). `cover.json` keys: `kicker`
("The Deckhand Chronicles · <series>, Part <n>"), `title`, `subtitle`, `motif` (wave, bars, grid, wind, plant,
racks, calc, list, vessel). Long titles: keep the title to four lines at 600 px; shorten nothing in an
approved title, move the subtitle down with `subtitle_top` instead.
