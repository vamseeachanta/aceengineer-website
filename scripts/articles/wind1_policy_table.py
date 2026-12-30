"""Build the rows of Table A3, the dated policy events, for Appendix A.

Reads the stored copy of the worldenergydata policy event file and matches each
source address to its number in the source list of Appendix D, so an event whose
source is not in that list stops the build.

    uv run python scripts/articles/wind1_policy_table.py > rows.html
"""

from __future__ import annotations

import csv
import html
import re

from wind1_bottom_up_figures import DATA, ROOT

APPENDIX_D = ROOT / "content/blog/offshore-wind-farms-what-goes-in-cost-and-limits/sources-limits-and-series-map.html"
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
EFFECT = {"helps": "▲ helped", "hurts": "▽ held back", "mixed": "Open"}


def source_numbers() -> dict[str, int]:
    """Map every address in the source list to its number."""
    text = APPENDIX_D.read_text(encoding="utf-8")
    return {html.unescape(url): int(n)
            for n, item in re.findall(r'<li id="ref-(\d+)">(.*?)</li>', text, re.S)
            for url in re.findall(r'href="([^"]+)"', item)}


def show_date(iso: str) -> str:
    year, *rest = iso.split("-")
    month = [MONTHS[int(rest[0]) - 1]] if rest else []
    day = [str(int(rest[1]))] if len(rest) > 1 else []
    return " ".join(day + month + [year])


def main() -> None:
    numbers = source_numbers()
    with open(DATA / "offshore_wind_policy_events.csv", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            refs = ", ".join(f'<a href="sources-limits-and-series-map.html#ref-{n}">[{n}]</a>'
                             for n in sorted(numbers[u] for u in r["source_urls"].split()))
            print(f'<tr><td class="t">{show_date(r["date"])}</td><td class="t">{r["region"]}</td>'
                  f'<td class="t">{r["type"]}</td><td class="t">{html.escape(r["event"], quote=False)} {refs}</td>'
                  f'<td class="t">{EFFECT[r["effect"]]}</td></tr>')


if __name__ == "__main__":
    main()
