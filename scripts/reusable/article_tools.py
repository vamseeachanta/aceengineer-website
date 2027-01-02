#!/usr/bin/env python3
"""Build article sources from reviewed YAML and check local links offline.

From the repository root, after npm run build:
  uv run python scripts/reusable/article_tools.py check_article_links tests/python/fixtures/article-checks.yaml

pages article.yaml [more article files ...] [series.yaml] [--dry]
  slug: guides/overview        # relative to content/blog, without .html
  title: Overview
  description: Scope of the guide.
  author: Approved byline
  published: 2026-12-18
  modified: 2026-12-18
  section: Guides
  series: {name: Field guide, label: Part A}   # optional

  A series file has this shape. Order is list order. Each published page
  must exist or be scaffolded in the same run. Drafts may be absent.
  name: Field guide
  parts:
    - {path: guides/overview.html, label: Part A, state: published}
  appendices:
    - {path: methods.html, label: Methods, state: unpublished}

  Edit inside the body markers. Scaffolding refuses unmarked files.
  Navigation alone can also insert before a single closing article tag.

generate_blog_index_cards blog-index.yaml [--dry]
  articles:  # complete ordered list of managed cards, existing summary names
    - path: guides/overview.html
      topic: Engineering checks and AI-assisted work
      excerpt: Scope of the guide.

check_article_links article-checks.yaml
  groups: {guides: [blog/guides/overview.html]}   # paths under dist
  local_url_roots: [https://www.aceengineer.com]
  allowed_redirects: {}   # exact /old -> /new paths, target still checked

Use only owner-reviewed inputs. No publication, approvals or baseline updates.
"""
from __future__ import annotations

import argparse
import json
import posixpath
import re
import socket
import sys
import unicodedata
from collections import defaultdict
from datetime import date, datetime
from functools import lru_cache
from html import escape, unescape
from html.parser import HTMLParser
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import unquote, urljoin, urlsplit

import idna
import yaml

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from scripts.seo.audit import MetadataParser, page_url

ORIGIN = "https://www.aceengineer.com"
BLOG = Path("content/blog")
DIST = Path("dist")
BODY = "<!-- article-tools:body -->"
END_BODY = "<!-- /article-tools:body -->"


def require(condition, message):
    if not condition:
        raise ValueError(message)


class ReviewedLoader(yaml.SafeLoader):
    """Reject aliases, merges and silent last-key-wins overrides."""

    def compose_node(self, parent, index):
        require(not self.check_event(yaml.AliasEvent), "YAML aliases are unsupported")
        return super().compose_node(parent, index)

    def construct_mapping(self, node, deep=False):
        result = {}
        for key, value in node.value:
            key = self.construct_object(key)
            require(isinstance(key, str) and key and key not in result,
                    f"invalid or duplicate key {key!r}")
            result[key] = self.construct_object(value, deep=deep)
        return result


def read(path):
    return path.read_bytes().decode("utf-8")


def manifest(path):
    require(path.is_file(), f"missing or invalid input file: {path}")
    data = yaml.load(read(path), Loader=ReviewedLoader)
    require(isinstance(data, dict) and data, f"{path}: expected a YAML mapping")
    return data


def fields(row, required, optional=""):
    require(isinstance(row, dict), f"expected a mapping with {required}")
    missing = set(required.split()) - row.keys()
    extra = row.keys() - set((required + " " + optional).split())
    require(not missing, f"missing fields: {sorted(missing)}")
    require(not extra, f"unknown fields: {sorted(extra)}")


def rows(value, field):
    require(isinstance(value, list) and value, f"{field}: expected a nonempty list")
    return value


def text(value, field):
    require(isinstance(value, str) and value.strip() and "{{" not in value
            and not re.search(r"[\x00-\x1f]", value), f"invalid or unsafe {field}")
    return value


def iso(value):
    if type(value) is date:
        return value.isoformat()
    require(isinstance(value, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", value),
            "expected a YYYY-MM-DD date")
    return date.fromisoformat(value).isoformat()


def local(root, name):
    path = root / name
    require(not Path(name).is_absolute() and ".." not in Path(name).parts
            and path.resolve() == path.absolute(), f"unsafe path or symlink: {path}")
    require(not path.exists() or path.is_file() or root == DIST,
            f"expected a regular file: {path}")
    return path


def article_path(value):
    path = text(value, "article path").removeprefix("./")
    require(re.fullmatch(r"(?:[a-z0-9_-]+/)*[a-z0-9_-]+\.html", path)
            and Path(path).name != "index.html", f"unsafe article path: {path}")
    return local(BLOG, path)


def write(plan, dry):
    # All input validation and rendering finishes before the first write.
    changed = [p for p, html in plan.items() if not p.exists() or read(p) != html]
    if not dry:
        for path in changed:
            path.parent.mkdir(parents=True, exist_ok=True)
            with TemporaryDirectory(dir=path.parent) as folder:
                tmp = Path(folder) / path.name
                tmp.write_bytes(plan[path].encode("utf-8"))
                tmp.chmod(path.stat().st_mode & 0o777 if path.exists() else 0o644)
                tmp.replace(path)
    print(json.dumps({"dry": dry, "changed": sorted(map(str, changed))}))


def structured(node):
    data = json.dumps({"@context": "https://schema.org", **node}, ensure_ascii=False,
                      indent=2).replace("<", "\\u003c")
    return f'<script type="application/ld+json">\n{data}\n</script>'


def scaffold(data):
    fields(data, "slug title description author published modified section", "series")
    path = article_path(text(data["slug"], "slug") + ".html")
    title, description, author, section = (
        text(data[key], key) for key in ("title", "description", "author", "section"))
    published, modified = iso(data["published"]), iso(data["modified"])
    require(published <= modified, "modified precedes published")
    url = page_url(path.relative_to("content").as_posix(), ORIGIN)
    post = {
        "@type": "BlogPosting", "@id": url + "#article", "mainEntityOfPage": url,
        "headline": title, "description": description, "articleSection": section,
        "author": {"@type": "Person", "name": author},
        "publisher": {"@id": ORIGIN + "/#organization"},
        "datePublished": published, "dateModified": modified,
    }
    series_line = ""
    if "series" in data:
        series = data["series"]
        fields(series, "name label")
        name, label = (text(series[k], k) for k in ("name", "label"))
        post["isPartOf"] = {"@type": "CreativeWorkSeries", "name": name}
        series_line = f'<p class="part">{escape(name)} · {escape(label)}</p>\n'
    crumbs = [("Home", ORIGIN + "/"), ("Blog", ORIGIN + "/blog/"), (title, url)]
    trail = {"@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i, "name": name, "item": item}
        for i, (name, item) in enumerate(crumbs, 1)]}
    body = "\n"
    if path.exists():
        old = read(path)
        require(old.count(BODY) == old.count(END_BODY) == 1 and
                old.index(BODY) < old.index(END_BODY), f"{path}: missing or damaged body markers")
        body = old.split(BODY)[1].split(END_BODY)[0]
    title, description = escape(title), escape(description)
    return path, f"""---
rootPath: "{'../' * len(path.relative_to(BLOG).parts)}"
---
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} | AceEngineer</title>
<meta name="description" content="{description}">
<meta name="author" content="{escape(author)}">
<meta property="og:title" content="{title}">
<meta property="og:description" content="{description}">
<meta property="og:type" content="article">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{ORIGIN}/assets/img/logo.png">
<meta property="article:published_time" content="{published}">
<meta property="article:modified_time" content="{modified}">
<meta property="article:section" content="{escape(section)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{title}">
<meta name="twitter:description" content="{description}">
<include src="partials/head-common.html"></include>
{structured(post)}
{structured(trail)}
</head>
<body class="theme-page">
<include src="partials/nav.html"></include>
<main id="main" class="container">
<article>
<h1>{title}</h1>
{series_line}<p class="blog-meta">{escape(author)} · <time datetime="{published}">{published}</time></p>
{BODY}{body}{END_BODY}
</article>
</main>
<include src="partials/footer.html"></include>
</body>
</html>
"""


def site_page(page):
    """Accept a relative .html path under a site root, such as blog/page.html."""
    require(re.fullmatch(r"[\w./-]+\.html", text(page, "page")) and not page.startswith("/")
            and Path(page).as_posix() == page and ".." not in page.split("/"),
            f"invalid site page: {page}")
    return page


# Keep refusing the four UTS #46 deviations instead of guessing a mapping.
DEVIATIONS = "\u00df\u03c2\u200c\u200d"
# Forbidden domain code points (https://url.spec.whatwg.org/#forbidden-domain-code-point):
# the forbidden host code points, C0 controls, "%" and U+007F.
FORBIDDEN_HOST = frozenset(" #/:<>?@[\\]^|%\x7f" + "".join(map(chr, range(0x20))))


def ascii_host(host):
    """Normalize a domain or IPv4 hostname for offline origin comparison.

    Accept "" for an absent host, otherwise text() with strict UTF-8 escapes.
    Preserve empty labels in plain ASCII domains. Validate Unicode and Punycode
    names as whole domains with IDNA. Unicode input must use characters assigned
    in Unicode 3.2, excluding deviations. Refuse forbidden characters and
    unsupported numeric hosts with ValueError.
    """
    if isinstance(host, str) and host == "":
        return ""
    decoded = unquote(text(host, "URL host"), errors="strict")
    unsupported = f"unsupported URL host: {decoded!r}"
    # An xn-- label can make the Bidi Rule apply to every label (idna >= 3.22).
    if decoded.isascii() and not re.search(r"(?:^|\.)xn--", decoded, re.I):
        result = decoded.lower()
    else:
        require(not any(char in decoded for char in DEVIATIONS), unsupported)
        require(all(unicodedata.ucd_3_2_0.category(char) != "Cn" for char in decoded), unsupported)
        try:
            result = idna.encode(decoded, uts46=True).decode("ascii")
        except idna.IDNAError as exc:
            raise ValueError(unsupported) from exc
    require(not FORBIDDEN_HOST & set(decoded + result), unsupported)

    # https://url.spec.whatwg.org/#concept-ipv4-parser
    # A numeric final label selects IPv4 parsing, even in a malformed address.
    address = result.removesuffix(".")
    if re.fullmatch(r"[0-9]+|0x[0-9a-f]*", address.rpartition(".")[2]):
        try:
            return socket.inet_ntoa(socket.inet_aton(address))
        except OSError as exc:
            raise ValueError(unsupported) from exc
    return result


def origin(url):
    """Accept absolute URL text without backslashes. HTTP(S) requires an
    unbracketed domain or IPv4 host accepted by ascii_host().

    Return scheme://host[:port], dropping the scheme's default port as the URL
    Standard does (https://url.spec.whatwg.org/#port-state). Bad ports are refused.
    """
    parts = urlsplit(text(url, "URL"))
    require(parts.scheme and "\\" not in url, f"invalid absolute URL: {url}")
    default = {"http": 80, "https": 443}.get(parts.scheme)
    if default is not None:
        # .hostname strips brackets even for non-IPv6 literals such as [v1.example.com].
        require("[" not in parts.netloc.rpartition("@")[2], "unsupported URL host: bracketed literal")
        require(parts.hostname, f"missing URL host: {url}")
    try:
        port = parts.port
    except ValueError as exc:
        raise ValueError(f"invalid port in URL: {url}") from exc
    return f"{parts.scheme}://{ascii_host(parts.hostname or '')}" + (
        "" if port is None or port == default else f":{port}")


def url_root(value):
    """Accept an http(s) origin with ASCII host and optional port; normalize it."""
    root = text(value, "URL root").lower().removesuffix("/")
    require(re.fullmatch(r"https?://[a-z0-9.-]+(:\d+)?", root, re.ASCII),
            f"invalid origin: {root}")
    return origin(root)


def target(page, value, roots):
    """Port of target() in PR #295, shared by series, index and built checks.

    Accept a site_page(), an empty or safe URL reference from an attribute,
    and a nonempty list of url_root() values. Refuse bad ports and backslashes.
    Returns None for another origin, else (path without leading slash, fragment)."""
    require(isinstance(value, str), f"expected URL text, got {type(value).__name__}")
    if value:
        text(value, "URL")
    roots = [url_root(root) for root in rows(roots, "URL roots")]
    require("\\" not in value, f"unsafe URL: {value}")
    base = page_url(site_page(page), roots[0])
    # urljoin would silently supply the current host for "https://" or "//".
    if value.startswith("//"):
        value = urlsplit(base).scheme + ":" + value
    absolute = value if urlsplit(value).scheme else urljoin(base, value)
    if origin(absolute) not in roots:
        return None
    url = urlsplit(absolute)
    path = unquote(url.path or "/", errors="strict")
    require(path.startswith("/") and not path.startswith("//") and "\\" not in path
            and ".." not in path.split("/") and "\0" not in path, f"unsafe URL: {value}")
    return path[1:], unquote(url.fragment, errors="strict")


def navigation(data, plan, details):
    fields(data, "name parts", "appendices")
    name = escape(text(data["name"], "name"))
    entries = {}
    for group in ("parts", "appendices"):
        if group == "appendices" and data.get(group, []) == []:
            continue
        for item in rows(data[group], group):
            fields(item, "path label state")
            path = article_path(item["path"])
            require(path not in entries, f"duplicate member: {path}")
            require(item["state"] in ("published", "unpublished"), f"{path}: invalid state")
            entries[path] = escape(text(item["label"], "label")), item["state"]
            if path not in plan and (path.exists() or item["state"] == "published"):
                plan[path] = read(path)

    for path, detail in details.items():
        if path in entries:
            require(detail["name"] == data["name"] and escape(detail["label"]) == entries[path][0],
                    f"{path}: conflicting series details")

    start, end = "<!-- article-tools:series -->", "<!-- /article-tools:series -->"
    for page in sorted(entries.keys() & plan.keys()):
        source = plan[page]
        require(source.count("</article>") == 1, f"{page}: expected one article")
        items = []
        for sibling, (label, state) in entries.items():
            if sibling == page:
                item = f'<strong aria-current="page">{label}</strong>'
            elif state == "published":
                href = posixpath.relpath(sibling.as_posix(), page.parent.as_posix())
                resolved = target(page.as_posix(), href, [ORIGIN])
                require(resolved == (sibling.as_posix(), "") and sibling in plan,
                        f"{page}: unresolved sibling {href}")
                item = f'<a href="{href}">{label}</a>'
            else:
                item = f"<span>{label}</span>"
            items.append(f"<li>{item}</li>")
        nav = "\n".join([start, f'<nav aria-label="{name}"><ol>', *items, "</ol></nav>", end])
        if start in source or end in source:
            require(source.count(start) == source.count(end) == 1 and
                    source.index(start) < source.index(end), f"{page}: damaged series markers")
            plan[page] = source.split(start)[0] + nav + source.split(end)[1]
        else:
            before = END_BODY if END_BODY in source else "</article>"
            require(source.count(before) == 1, f"{page}: ambiguous insertion point")
            plan[page] = source.replace(before, nav + "\n" + before)


def pages(inputs):
    plan, details = {}, {}
    series = None
    for data in inputs:
        if "parts" in data:
            require(series is None, "expected at most one series")
            series = data
        else:
            path, source = scaffold(data)
            require(path not in plan, f"duplicate article: {path}")
            plan[path] = source
            if "series" in data:
                details[path] = data["series"]
    if series:
        navigation(series, plan, details)
    return plan


def metadata(path):
    """Use the existing SEO audit reader for source JSON-LD and canonicals."""
    parser = MetadataParser()
    parser.feed(read(path))
    parser.close()
    blocks = [json.loads(block) for block in parser.blocks]
    posts = [b for b in blocks if isinstance(b, dict)
             and b.get("@type") in ("Article", "BlogPosting", "TechArticle")]
    require(len(posts) == 1, f"{path}: expected one article JSON-LD block")
    post = posts[0]
    author = post.get("author")
    if isinstance(author, dict):
        author = author.get("name")
    canonical = parser.values["canonical"] or parser.values["og:url"]
    if not canonical:
        canonical = [post.get("mainEntityOfPage", "/" + path.relative_to("content").as_posix())]
    require(len(canonical) == 1, f"{path}: ambiguous canonical")
    href = canonical[0]
    if isinstance(href, dict):
        href = href.get("@id")
    resolved = target(path.relative_to("content").as_posix(), text(href, "canonical"), [ORIGIN])
    require(resolved and resolved[0].startswith("blog/") and not resolved[1],
            f"{path}: invalid blog canonical")
    dest = article_path(resolved[0][5:])
    require(dest.is_file(), f"{path}: missing canonical destination {dest}")
    published = text(post.get("datePublished"), "datePublished")
    if "T" in published:
        # The listing uses the calendar date as published, without a timezone conversion.
        published = datetime.fromisoformat(published.replace("Z", "+00:00")).date().isoformat()
    return (dest.relative_to(BLOG).as_posix(), escape(text(post.get("headline"), "headline")),
            iso(published), escape(text(author, "author")))


def card(href, title, published, author, excerpt):
    return f"""<div class="blog-post">
    <h2 class="h-size-h3"><a href="{href}">{title}</a></h2>
    <div class="blog-meta"><strong>Published:</strong> {published} | <strong>Author:</strong> {author}</div>
    <p class="blog-excerpt">{excerpt}</p>
    <div class="read-more"><a href="{href}" class="btn btn-primary" aria-label="Read article: {title}">Read Article</a></div>
</div>"""


def managed(kind, items):
    if not items:
        return ""
    return "\n".join([f"<!-- article-tools:{kind} -->", *items, f"<!-- /article-tools:{kind} -->"])


def existing_links(html):
    urls = re.findall(r"""<a\b[^>]*?\bhref=["'](.*?)["']""", html, re.I)
    return {dest[0] for url in urls
            if (dest := target("blog/index.html", unescape(url), [ORIGIN]))}


def index_cards(data):
    fields(data, "articles")
    path = local(BLOG, "index.html")
    source = read(path)
    # Only remove our own output. Preserve handwritten topics and older cards.
    source = re.sub(r"<!-- article-tools:(topic|cards) -->"
                    r"(?:(?!<!-- /?article-tools:).)*?<!-- /article-tools:\1 -->",
                    "", source, flags=re.S)
    require(not re.search(r"<!-- /?article-tools:", source), f"{path}: damaged index markers")
    sections = list(re.finditer(r'<section class="article-topics">.*?</section>', source, re.S))
    require(len(sections) == 1, f"{path}: expected one article-topics section")
    section = sections[0]
    after = source[section.end():]
    # A mention in a footer or a sidebar is not an existing listing.
    existing = set()
    for heading in re.findall(r'<div class="blog-post">\s*<h[23]\b[^>]*>(.*?)</h[23]>', after, re.S):
        existing.update(existing_links(heading))
    cards, seen, topics = [], {}, defaultdict(list)
    for row in rows(data["articles"], "articles"):
        fields(row, "path topic excerpt")
        topic = text(row["topic"], "topic")
        excerpt = escape(text(row["excerpt"], "excerpt"))
        href, title, published, author = metadata(article_path(row["path"]))
        values = (title, published, author, topic, excerpt)
        require(seen.setdefault(href, values) == values, f"conflicting rows for {href}")
        if "blog/" + href not in existing:
            cards.append(card(href, title, published, author, excerpt))
            existing.add("blog/" + href)
        topics[topic].append((href, title))

    def add_links(match):
        summary, listing = match.groups()
        topic = unescape(summary).strip()
        linked = existing_links(listing)
        items = []
        for href, title in topics.pop(topic, []):
            if "blog/" + href not in linked:
                items.append(f'<li><a href="{href}">{title}</a></li>')
                linked.add("blog/" + href)
        return match[0] + managed("topic", items)

    updated = re.sub(r"<summary>([^<]+)</summary>\s*<ul>(.*?)\s*(?=</ul>)",
                     add_links, section[0], flags=re.S)
    require(not topics, f"missing topic summaries: {sorted(topics)}")
    return {path: source[:section.start()] + updated + managed("cards", cards) + after}


def srcset_urls(value):
    """Return every candidate URL of a srcset attribute value (str), following
    https://html.spec.whatwg.org/multipage/images.html#parsing-a-srcset-attribute
    up to descriptor parsing. Candidates with invalid descriptors are kept, so the
    checker errs towards checking a file a browser might skip."""
    require(isinstance(value, str), f"expected srcset text, got {type(value).__name__}")
    space, urls, i = " \t\n\f\r", [], 0
    while True:
        while i < len(value) and value[i] in space + ",":
            i += 1
        if i >= len(value):
            return urls
        start = i
        while i < len(value) and value[i] not in space:
            i += 1
        url = value[start:i]
        if url.endswith(","):
            urls.append(url.rstrip(","))
            continue
        urls.append(url)
        # Skip the descriptors: they end at the first comma outside parentheses.
        in_parens = False
        while i < len(value):
            char, i = value[i], i + 1
            if in_parens:
                in_parens = char != ")"
            elif char == "(":
                in_parens = True
            elif char == ",":
                break


class Links(HTMLParser):
    """Collect addresses and anchor names as in #295 without fetching anything.

    IDs and names inside <template> are inert, so they are not anchors:
    https://html.spec.whatwg.org/multipage/scripting.html#the-template-element
    Addresses there are still checked, as script may insert the content."""

    def __init__(self, path):
        super().__init__()
        self.anchors = set()
        self.urls = set()
        self.templates = 0
        self.feed(read(path))
        self.close()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if not self.templates:
            if attrs.get("id"):
                self.anchors.add(attrs["id"])
            if tag == "a" and attrs.get("name"):
                self.anchors.add(attrs["name"])
        self.templates += tag == "template"
        for key in ("href", "src", "poster"):
            if attrs.get(key):
                self.urls.add((attrs[key].strip(), tag in ("a", "area") and key == "href"))
        for url in srcset_urls(attrs.get("srcset") or ""):
            self.urls.add((url, False))

    def handle_startendtag(self, tag, attrs):
        # "/>" does not close an HTML element such as <template/>; void elements have no end.
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag):
        if tag == "template" and self.templates:
            self.templates -= 1


def redirects(mapping):
    require(isinstance(mapping, dict), "allowed_redirects must map paths to destinations")
    for key, dest in mapping.items():
        for path in (key, dest):
            require(re.fullmatch(r"/[a-zA-Z0-9._/-]*", text(path, "redirect")) and
                    posixpath.normpath(path) == (path.rstrip("/") or "/") and "//" not in path,
                    f"invalid redirect path: {path}")
        visited = set()
        while key in mapping:
            require(key not in visited, f"redirect loop at {key}")
            visited.add(key)
            key = mapping[key]
    return mapping


def check_links(data):
    fields(data, "groups local_url_roots allowed_redirects")
    roots = [url_root(value) for value in rows(data["local_url_roots"], "local_url_roots")]
    allowed = redirects(data["allowed_redirects"])
    groups = data["groups"]
    require(isinstance(groups, dict) and groups, "expected named page groups")
    parse = lru_cache(maxsize=None)(Links)
    missing = []
    for group, files in groups.items():
        for page in rows(files, group):
            source = local(DIST, site_page(page))
            origin = {"group": group, "page": page}
            if not source.is_file():
                missing.append({**origin, "kind": "missing_file", "file": page})
                continue
            for value, anchor in sorted(parse(source).urls):
                resolved = target(page, value, roots)
                if not resolved:
                    continue
                file, fragment = resolved
                route = "/" + file
                while route in allowed:
                    route = allowed[route]
                file = route[1:] + ("index.html" if route.endswith("/") else "")
                path = local(DIST, file)
                report = {**origin, "url": value, "file": file}
                if not path.is_file():
                    missing.append({**report, "kind": "missing_file"})
                elif (anchor and fragment and file.endswith(".html")
                      and fragment not in parse(path).anchors):
                    missing.append({**report, "kind": "missing_anchor", "anchor": fragment})
    return missing


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)
    for name, aliases, description in [
        ("pages", ["scaffold_article_metadata", "generate_series_navigation"],
         "scaffold articles and/or render a series in one validated batch"),
        ("generate_blog_index_cards", [], "update managed cards and topic links"),
        ("check_article_links", [], "print a JSON list of broken built links"),
    ]:
        sub = commands.add_parser(name, aliases=aliases, help=description)
        sub.add_argument("input", type=Path, nargs="+" if name == "pages" else 1)
        if name != "check_article_links":
            sub.add_argument("--dry", action="store_true", help="show changed paths without writing")
    args = parser.parse_args(argv)
    try:
        inputs = [manifest(path) for path in args.input]
        if args.command == "scaffold_article_metadata":
            require(all("slug" in data for data in inputs), "expected article input")
        if args.command == "generate_series_navigation":
            require(len(inputs) == 1 and "parts" in inputs[0], "expected one series input")
        if args.command == "check_article_links":
            missing = check_links(inputs[0])
            print(json.dumps(missing, sort_keys=True))
            return int(bool(missing))
        plan = index_cards(inputs[0]) if args.command == "generate_blog_index_cards" else pages(inputs)
        write(plan, args.dry)
    except (OSError, ValueError, yaml.YAMLError, RuntimeError) as exc:
        parser.error(str(exc))
    return 0


if __name__ == "__main__":
    sys.exit(main())
