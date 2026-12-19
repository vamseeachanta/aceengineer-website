# Built-site audit, 18 December 2026

All 190 built pages were checked for links, pictures, accessibility, loading and search tags.
Each page was rendered at 390 px and 1350 px wide with off-site requests blocked.
`tests/js/site-health.test.js` now holds the rules that can be checked without a browser.

## Found and fixed

| Area | Finding | Fix |
|---|---|---|
| Accessibility | Footer headings had a contrast of 1.11:1 on 38 pages; a footer link had 3.47:1 on 166 pages | The footer sets its own heading and link colours in `theme.css` |
| Accessibility | Badges, notices, table headings and status words were below 4.5:1 on 57 pages | Darker shades of the same colours |
| Accessibility | Wide tables and code could not be scrolled by keyboard in Safari | `scroll-focus.js` makes boxes that overflow focusable |
| Loading | The 3.6 MB chart library blocked the first paint on 17 pages | The script is deferred; charts draw when it has run |
| Pictures | Five demo animations were GIFs of 0.8 to 1.5 MB | WebP versions with the same timing; a still for visitors who ask for reduced motion |
| Pictures | Seven charts were base64 text inside two pages | The same files, stored as PNG and loaded separately |
| Layout shift | The logo and 21 other pictures reserved no space | Width and height attributes |
| Page width | Three pages were wider than a phone screen and one was wider than a desktop window | Scrolling table, wrapping addresses and identifiers, full-width menu and footer |
| Links | 15 links in two Typhoon pages led to files removed from GitHub | They lead to the same sections on this site |

Internal links, canonical addresses, `og:` tags, the sitemap and structured data had no defects.

## Left open

- The three pages under `content/digitalmodel/` are byte-for-byte copies. Their contrast, width and 487 KB animation need fixing in the source repository.
- These external links return 404: the HMH shear-ram PDF (reference r14 of the Macondo drill-pipe article), the drilling-days CSV in the D&C QA/QC hub, the retired sandbox addresses in `api-catalog.html`, and the Cambridge sloshing book in the copied CFD study.
- `logo.png` (1024 by 184) is the default share picture, but a large share card expects about 1200 by 630. A draft card is in `assets/drafts/`.
- 63 titles are longer than 70 characters and 57 descriptions are longer than 170. Search results may cut them. No text was changed.
- A chart bundle with only the chart types in use would be smaller than the full 3.6 MB library.
- The animations repeat without a pause button. The still picture covers only visitors who ask for reduced motion.
