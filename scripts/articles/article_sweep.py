"""Inventory of blog articles against the article standard (what a script can see).

Usage, from the repository root:
  python3 scripts/articles/article_sweep.py content/blog [--json OUT.json] [--outline OUT.txt]

For each published article source (content/blog/**/*.html except index.html) it reports
the title, words before the first appendix, whether an executive summary exists and
whether a graphic sits in it or directly under it, the tables in the main text and which
look like ranges, the main-text sections that look like appendix material, where a
Deckhand / reproduce section sits, and how the series list is drawn.
The outline file lists every heading and table so a reader can judge the rest quickly.
Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

HEADINGS = {"h1", "h2", "h3"}
GRAPHIC_TAGS = {"svg", "img", "canvas", "figure", "picture", "iframe"}
VOID = {"br", "img", "hr", "meta", "link", "input", "source", "col", "wbr", "area", "base", "embed", "param", "track"}
SKIP_TEXT = {"script", "style", "svg", "noscript", "head"}

APPENDIX_RE = re.compile(r"^\s*(appendix\b|appendices\b|annex\b|[A-H]\d?\.\s|[A-H]\d\s)", re.I)
REFS_RE = re.compile(r"^\s*(\d+\.?\s*)?(references|sources|bibliography)\b", re.I)
SUMMARY_RE = re.compile(r"(executive summary|^summary$|in brief|at a glance|the answer|key findings?|bottom line)", re.I)
RANGE_HEAD_RE = re.compile(r"\b(low|high|min(imum)?|max(imum)?|range|p10|p50|p90|median|spread)\b", re.I)
RANGE_CELL_RE = re.compile(r"\d[\d.,]*\s*(?:–|-|to)\s*\d[\d.,]*")
APPX_TOPIC_RE = re.compile(
    r"(equation|derivation|theory|method|how the work was done|revision|prompt|reproduc|"
    r"worked (example|calculation)|sensitivity|detail|data source|code|checks?\b|verification|"
    r"case \d|by case|full list|inputs?\b)", re.I)
REPRO_RE = re.compile(r"(reproduc|reusable prompt|deckhand)", re.I)
SUMMARY_CLASSES = {"answer", "exec", "summary", "key-message", "hs-brief", "summary-stats", "exec-p"}
SERIES_RE = re.compile(r"(series|road map|roadmap|next in this)", re.I)


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.stack: list[str] = []
        self.skip = 0
        self.events: list[dict] = []  # ordered: heading, table, graphic, details, words
        self.title = ""
        self._in_title = False
        self._heading: dict | None = None
        self._table: dict | None = None
        self._table_depth = 0
        self._cell: list[str] | None = None
        self._row: list[str] | None = None
        self._row_is_head = False
        self.words = 0
        self._sblock: dict | None = None

    # ---- helpers
    def _emit(self, **e) -> None:
        e["words_before"] = self.words
        self.events.append(e)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title":
            self._in_title = True
        if tag in SKIP_TEXT:
            self.skip += 1
        if tag == "script" and a.get("data-article-part"):
            self._emit(kind="part", part=a["data-article-part"], line=self.getpos()[0])
        if tag in GRAPHIC_TAGS and not (self.skip > (1 if tag == "svg" else 0)):
            cls = a.get("class", "") or ""
            # skip icons
            if not (tag == "svg" and ("ic" in cls.split() or a.get("aria-hidden") == "true")):
                self._emit(kind="graphic", tag=tag, line=self.getpos()[0])
        if tag in HEADINGS and self._table is None:
            self._heading = {"kind": "heading", "level": int(tag[1]), "id": a.get("id", ""), "text": "",
                             "line": self.getpos()[0]}
        cls_tokens = (a.get("class") or "").split()
        if (self._sblock is None and tag in ("p", "div", "section", "aside")
                and SUMMARY_CLASSES.intersection(cls_tokens)):
            self._sblock = {"kind": "summblock", "cls": " ".join(cls_tokens), "depth": len(self.stack),
                            "start": self.words, "line": self.getpos()[0]}
        if tag == "details":
            self._emit(kind="details", cls=a.get("class", ""), line=self.getpos()[0])
        if tag == "section" and (a.get("id") == "road" or "smap" in (a.get("class") or "")):
            self._emit(kind="roadblock", line=self.getpos()[0])
        if tag == "table":
            self._table_depth += 1
            if self._table_depth == 1:
                self._table = {"kind": "table", "rows": [], "caption": "", "line": self.getpos()[0], "head": []}
        if self._table is not None:
            if tag == "tr":
                self._row, self._row_is_head = [], False
            elif tag in ("td", "th"):
                self._cell = []
                if tag == "th":
                    self._row_is_head = True
        if tag not in VOID:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag in SKIP_TEXT and self.skip:
            self.skip -= 1
        if tag in HEADINGS and self._heading is not None and self._table is None:
            self._heading["text"] = re.sub(r"\s+", " ", self._heading["text"]).strip()
            self._emit(**self._heading)
            self._heading = None
        if self._table is not None:
            if tag in ("td", "th") and self._cell is not None and self._row is not None:
                self._row.append(re.sub(r"\s+", " ", "".join(self._cell)).strip())
                self._cell = None
            elif tag == "tr" and self._row is not None:
                if self._row_is_head and not self._table["rows"] and not self._table["head"]:
                    self._table["head"] = self._row
                else:
                    self._table["rows"].append(self._row)
                self._row = None
        if tag == "table":
            self._table_depth -= 1
            if self._table_depth == 0 and self._table is not None:
                self._emit(**self._table)
                self._table = None
        while self.stack:
            if self.stack.pop() == tag:
                break
        if self._sblock is not None and len(self.stack) <= self._sblock["depth"]:
            b, self._sblock = self._sblock, None
            self.events.append({**b, "words": self.words - b["start"], "words_before": b["start"]})

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self.skip:
            return
        if self._heading is not None:
            self._heading["text"] += data
        if self._cell is not None:
            self._cell.append(data)
        if self._table is not None and self.stack and self.stack[-1] == "caption":
            self._table["caption"] += data
        self.words += len(data.split())


def table_is_range(t: dict) -> bool:
    head = " ".join(t["head"] + (t["rows"][0] if t["rows"] and not t["head"] else []))
    if RANGE_HEAD_RE.search(head):
        return True
    cells = [c for r in t["rows"] for c in r[1:]]
    ranged = sum(1 for c in cells if RANGE_CELL_RE.fullmatch(c.replace("$", "").replace("%", "").strip()))
    return len(t["rows"]) >= 3 and ranged >= 3


def numeric_share(t: dict) -> float:
    cells = [c for r in t["rows"] for c in r[1:] if c]
    if not cells:
        return 0.0
    return sum(1 for c in cells if re.search(r"\d", c)) / len(cells)


def analyse(path: Path, root: Path) -> dict:
    p = Page()
    src = path.read_text(encoding="utf-8", errors="replace")
    p.feed(src)
    ev = p.events
    heads = [e for e in ev if e["kind"] == "heading"]
    h1 = next((h["text"] for h in heads if h["level"] == 1), "")
    total = p.words
    # first appendix / references boundary
    appx = next((h for h in heads if h["level"] <= 2 and APPENDIX_RE.match(h["text"])), None)
    refs = next((h for h in heads if h["level"] <= 2 and REFS_RE.match(h["text"])), None)
    first_details_appx = next((e for e in ev if e["kind"] == "details" and "ap-appendix" in (e["cls"] or "")), None)
    cands = [x for x in (appx, first_details_appx) if x]
    bound = min((x["words_before"] for x in cands), default=None)
    end_main = bound if bound is not None else (refs["words_before"] if refs else total)
    main_words = end_main - (heads[0]["words_before"] if heads else 0)

    def in_main(e):
        return e["words_before"] < end_main

    # summary and graphic
    summ = next((h for h in heads if h["level"] <= 3 and SUMMARY_RE.search(h["text"])), None)
    summ_words, graphic_near = None, False
    blocks = [e for e in ev if e["kind"] == "summblock" and in_main(e)]
    if not summ and blocks:
        b = blocks[0]
        nxt_h = next((h for h in heads if h["level"] <= 2 and h["words_before"] > b["words_before"]), None)
        stop = nxt_h["words_before"] if nxt_h else end_main
        summ = {"text": f"[class {b['cls']}]", "words_before": b["words_before"]}
        summ_words = b["words"]
        graphic_near = any(e["kind"] in ("graphic", "part") and b["words_before"] <= e["words_before"]
                           <= b["words_before"] + b["words"] + 80 for e in ev)
    elif summ:
        nxt = next((h for h in heads if h["words_before"] > summ["words_before"] and h["level"] <= summ["level"]), None)
        stop = nxt["words_before"] if nxt else end_main
        summ_words = stop - summ["words_before"] - len(summ["text"].split())
        # graphic inside the summary or within 60 words after it (before the next section starts)
        graphic_near = any(e["kind"] in ("graphic", "part") and summ["words_before"] <= e["words_before"] <= stop + 60
                           for e in ev)
    # tables
    tables = [e for e in ev if e["kind"] == "table"]
    main_tables = [t for t in tables if in_main(t)]
    range_tables = [t for t in main_tables if table_is_range(t)]
    long_tables = [t for t in main_tables if len(t["rows"]) > 8]
    # sections in the main text that read like appendix material
    h2_main = [h for h in heads if h["level"] == 2 and in_main(h)]
    appx_like = []
    for i, h in enumerate(h2_main):
        nxt = h2_main[i + 1]["words_before"] if i + 1 < len(h2_main) else end_main
        words = nxt - h["words_before"]
        if APPX_TOPIC_RE.search(h["text"]) and not SUMMARY_RE.search(h["text"]):
            appx_like.append({"text": h["text"], "words": words})
    # deckhand / reproduce
    repro = [h for h in heads if h["level"] <= 3 and REPRO_RE.search(h["text"])]
    repro_out = [{"text": h["text"], "id": h["id"], "level": h["level"], "in_main": in_main(h)} for h in repro]
    mcp_links = len(re.findall(r'href="[^"]*/mcp/?(?:["#?])', src))
    deckhand_mentions = len(re.findall(r"Deckhand", src))
    # series
    series_heads = [h for h in heads if SERIES_RE.search(h["text"])]
    shared_series = bool(re.search(r'data-article-part="series"', src))
    gen_road = "<!-- gen:road -->" in src
    rm_block = bool(re.search(r'class="rm-row"|class="rm smap"|class="smap"', src))
    parts_used = sorted({e["part"] for e in ev if e["kind"] == "part"})
    rel = path.relative_to(root).as_posix()
    return {
        "page": rel,
        "title_tag": re.sub(r"\s+", " ", p.title).strip(),
        "h1": h1,
        "h1_words": len(h1.split()),
        "h1_question": h1.strip().endswith("?") or bool(re.match(r"(?i)(what|how|why|where|when|which|who|can|does|is)\b", h1)),
        "words_total": total,
        "words_main": max(main_words, 0),
        "summary": summ["text"] if summ else "",
        "summary_words": summ_words,
        "graphic_at_summary": graphic_near,
        "tables_main": len(main_tables),
        "tables_total": len(tables),
        "range_tables": [(t["caption"] or " | ".join(t["head"][:4]))[:80] for t in range_tables],
        "long_tables_main": [((t["caption"] or " | ".join(t["head"][:3]))[:60], len(t["rows"])) for t in long_tables],
        "appendix_headings": sum(1 for h in heads if h["level"] <= 2 and APPENDIX_RE.match(h["text"])),
        "appendix_folds": sum(1 for e in ev if e["kind"] == "details"),
        "appendix_like_main": appx_like,
        "repro_sections": repro_out,
        "mcp_links": mcp_links,
        "deckhand_mentions": deckhand_mentions,
        "series_headings": [h["text"] for h in series_heads],
        "series_shared_map": shared_series,
        "series_generated_block": gen_road,
        "series_rm_block": rm_block,
        "article_parts": parts_used,
        "outline": [(h["level"], h["text"][:100], h["words_before"]) for h in heads] +
                   [("T", (t["caption"] or " | ".join(t["head"][:5]))[:100], t["words_before"], len(t["rows"]),
                     round(numeric_share(t), 2)) for t in tables],
    }


def pages(root: Path) -> list[Path]:
    return sorted(p for p in root.rglob("*.html") if p.name != "index.html")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("root", type=Path)
    ap.add_argument("--json", type=Path)
    ap.add_argument("--outline", type=Path)
    a = ap.parse_args(argv)
    rows = [analyse(p, a.root) for p in pages(a.root)]
    if a.json:
        a.json.write_text(json.dumps([{k: v for k, v in r.items() if k != "outline"} for r in rows], indent=1))
    if a.outline:
        with a.outline.open("w") as fh:
            for r in rows:
                fh.write(f"\n=== {r['page']}  ({r['words_main']} main / {r['words_total']} words)\n")
                for o in sorted(r["outline"], key=lambda x: x[2]):
                    if o[0] == "T":
                        fh.write(f"      [table {o[3]} rows, num {o[4]}] {o[1]}\n")
                    else:
                        fh.write(f"  {'  ' * (o[0] - 1)}h{o[0]} {o[1]}  @{o[2]}\n")
    if not a.json and not a.outline:
        json.dump([{k: v for k, v in r.items() if k != "outline"} for r in rows], sys.stdout, indent=1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
