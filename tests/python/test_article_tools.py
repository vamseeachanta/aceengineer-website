"""Exercise the CLI against isolated source copies and the actual offline build."""
import json
import posixpath
import shutil
import subprocess
import sys
from html import escape
from pathlib import Path

import pytest
import yaml

from scripts.reusable import article_tools as tool
from scripts.seo.audit import read_page

ROOT = Path(__file__).resolve().parents[2]
BLOG = ROOT / "content/blog"
CHECKS = Path(__file__).parent / "fixtures/article-checks.yaml"
GROUPS = yaml.safe_load(CHECKS.read_text())["groups"]
TOPIC = "Production, field economics and LNG"


def invoke(root, *args, status=0):
    result = subprocess.run([sys.executable, tool.__file__, *args], cwd=root,
                            capture_output=True, text=True, timeout=30)
    assert result.returncode == status, (result.stdout, result.stderr)
    if status == 2:
        assert "error:" in result.stderr and "Traceback" not in result.stderr
        return result.stderr
    return json.loads(result.stdout)


def dump(path, data):
    path.write_text(yaml.safe_dump(data, allow_unicode=True))
    return path


def posting(html):
    return next(item for item in map(json.loads, read_page(html)["_jsonld"])
                if item["@type"] == "BlogPosting")


@pytest.mark.parametrize("group", GROUPS)
def test_real_article_and_appendix(tmp_path, group):
    paths = [value.removeprefix("blog/") for value in GROUPS[group]]
    # Both public series have five parts followed by appendices.
    part, appendix = paths[0], paths[5]
    blog = tmp_path / "content/blog"
    members = []
    for path in paths:
        label = posting((BLOG / path).read_text())["headline"]
        members.append({"path": path, "label": label, "state": "published"})
        if path != appendix:
            (blog / path).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(BLOG / path, blog / path)
    series = {"name": group, "parts": members[:5], "appendices": members[5:]}
    series["appendices"].append({"path": "next.html", "label": "Next", "state": "unpublished"})
    nav = dump(tmp_path / "series.yaml", series)
    original = (BLOG / appendix).read_text()
    post = posting(original)
    data = dict(slug=appendix[:-5], title=post["headline"], description=post["description"],
                author=post["author"]["name"], published=post["datePublished"],
                modified=post["dateModified"], section=post["articleSection"],
                series={"name": group, "label": post["headline"]})
    article = dump(tmp_path / "article.yaml", data)
    before = (blog / part).read_bytes()
    args = ["pages", article, nav]
    preview = invoke(tmp_path, *args, "--dry")
    assert len(preview["changed"]) == len(paths)
    assert not (blog / appendix).exists() and (blog / part).read_bytes() == before
    assert invoke(tmp_path, *args)["changed"] == preview["changed"]
    html = (blog / appendix).read_text()
    generated = posting(html)
    for key in ("mainEntityOfPage", "headline", "datePublished", "dateModified", "articleSection"):
        assert generated[key] == post[key]
    assert generated["author"]["name"] == data["author"]
    assert f'rootPath: "{"../" * len(Path(appendix).parts)}"' in html
    assert json.loads(read_page(html)["_jsonld"][1])["itemListElement"][-1]["item"] == post["mainEntityOfPage"]
    for page in paths:
        block = (blog / page).read_text().split("<!-- article-tools:series -->")[1]
        assert block.count('aria-current="page"') == 1
        block = block.split("<!-- /article-tools:series -->")[0]
        for sibling in paths:
            href = posixpath.relpath(sibling, posixpath.dirname(page) or ".")
            assert (f'href="{href}"' in block) == (sibling != page)
        assert "Next" in block and "next.html" not in block
    body = original.split("</h1>", 1)[1].split("</article>", 1)[0].replace("\n", "\r\n")
    (blog / appendix).write_bytes(html.replace(tool.BODY, tool.BODY + body).encode())
    assert invoke(tmp_path, *args)["changed"] == []
    data["title"] += " & <review>"
    invoke(tmp_path, "scaffold_article_metadata", dump(article, data))
    assert body.encode() in (blog / appendix).read_bytes()
    assert "&amp; &lt;review&gt;" in (blog / appendix).read_text()
    assert invoke(tmp_path, "generate_series_navigation", nav)["changed"] == []


@pytest.mark.parametrize("group", GROUPS)
def test_real_index(tmp_path, group):
    blog = tmp_path / "content/blog"
    blog.mkdir(parents=True)
    index = blog / "index.html"
    shutil.copy(BLOG / "index.html", index)
    original = index.read_text()
    paths = [value.removeprefix("blog/") for value in GROUPS[group]]
    articles = []
    for path in paths:
        (blog / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(BLOG / path, blog / path)
        post = posting((blog / path).read_text())
        articles.append(dict(path=path, topic=TOPIC, excerpt=post["description"]))
    alias = "alias.html"
    shutil.copy(blog / paths[0], blog / alias)
    manifest = dump(tmp_path / "blog-index.yaml",
                    {"articles": [*articles, dict(articles[0], path=alias)]})
    args = ["generate_blog_index_cards", manifest]
    assert invoke(tmp_path, *args, "--dry")["changed"] == ["content/blog/index.html"]
    assert index.read_text() == original
    invoke(tmp_path, *args)
    result = index.read_text()
    assert result.count('class="blog-post"') == original.count('class="blog-post"') + len(paths)
    assert "alias.html" not in result
    topics, cards = result.split("<!-- article-tools:cards -->")
    positions = [cards.index(f'href="{path}"') for path in paths]
    assert positions == sorted(positions)
    for path in paths:
        assert topics.count(f'href="{path}"') == 1
        post = posting((blog / path).read_text())
        for value in [post["headline"], post["datePublished"], post["author"]["name"]]:
            assert escape(value) in cards
    assert original.split("</section>", 1)[1] == result.split("<!-- /article-tools:cards -->")[1]
    assert invoke(tmp_path, *args)["changed"] == []
    dump(manifest, {"articles": [dict(articles[0], topic="Unknown")]})
    assert "topic" in invoke(tmp_path, *args, status=2)
    assert index.read_text() == result


def test_built_groups():
    assert len(GROUPS) >= 2
    for _ in range(2):
        assert invoke(ROOT, "check_article_links", CHECKS) == []


def test_redirects_fragments_and_assets(tmp_path):
    dist = tmp_path / "dist"
    (dist / "blog").mkdir(parents=True)
    (dist / "index.html").write_text('<h1 id="a b"></h1><a name="legacy"></a>')
    (dist / "blog/page.html").write_text("""
        <a href="../?q=x#a%20b">root</a><a href="/old#legacy">name</a>
        <a href="https://example.org/#absent">bad</a>
        <a href="//external.invalid/skip">external</a>
        <img srcset="missing.png 1x, /index.html 2x">
        <a href="/unapproved">missing</a>""")
    data = dict(groups={"test": ["blog/page.html"]}, local_url_roots=["https://example.org"],
                allowed_redirects={"/old": "/"})
    path = dump(tmp_path / "article-checks.yaml", data)
    args = ["check_article_links", path]
    errors = invoke(tmp_path, *args, status=1)
    assert errors == invoke(tmp_path, *args, status=1)
    assert [(e["kind"], e["file"], e.get("anchor")) for e in errors] == [
        ("missing_file", "unapproved", None), ("missing_anchor", "index.html", "absent"),
        ("missing_file", "blog/missing.png", None)]
    data["allowed_redirects"] = {"/old": "/old"}
    dump(path, data)
    assert "loop" in invoke(tmp_path, *args, status=2)


def test_fail_closed(tmp_path):
    blog = tmp_path / "content/blog"
    blog.mkdir(parents=True)
    path = tmp_path / "article.yaml"
    data = dict(slug="example", title="Example", description="Description", author="Team",
                published="2026-12-01", modified="2026-12-01", section="Guides")
    for change in [dict(slug="../escape"), dict(slug="index"), dict(title="{{ code }}"),
                   dict(modified="2026-11-30"), dict(waiver=True), dict(approved_number=1)]:
        invoke(tmp_path, "pages", dump(path, {**data, **change}), status=2)
    path.write_text("slug: a\nslug: b\n")
    assert "duplicate" in invoke(tmp_path, "pages", path, status=2)
    (blog / "escape").symlink_to(tmp_path, target_is_directory=True)
    invoke(tmp_path, "pages", dump(path, dict(data, slug="escape/page")), status=2)
    assert not (tmp_path / "page.html").exists()
    dump(path, data)
    series = dump(tmp_path / "series.yaml", {"name": "Guides", "parts": [
        dict(path="example.html", label="First", state="published"),
        dict(path="missing.html", label="Second", state="published")]})
    assert "missing.html" in invoke(tmp_path, "pages", path, series, status=2)
    assert not (blog / "example.html").exists()
    (blog / "example.html").write_text("<article>Keep this</article>")
    assert "body markers" in invoke(tmp_path, "pages", path, status=2)
    assert (blog / "example.html").read_text() == "<article>Keep this</article>"


def test_reviewed_updates_only(tmp_path):
    article = tmp_path / "article.yaml"
    series = tmp_path / "series.yaml"
    data = dict(slug="notes", title="Notes", description="Scope", author="Team",
                published="2026-12-01", modified="2026-12-01", section="Guides",
                series={"name": "Guides", "label": "A"})
    dump(article, data)
    part = dict(path="notes.html", label="A", state="published")
    other = dict(path="other.html", label="B", state="published")
    config = dict(name="Guides", parts=[part, other])
    blog = tmp_path / "content/blog"
    blog.mkdir(parents=True)
    sibling = blog / "other.html"
    sibling.write_text("<article>Second</article>")
    page = blog / "notes.html"
    args = ["pages", article, dump(series, config)]
    invoke(tmp_path, *args)
    assert 'href="other.html"' in page.read_text()
    other["state"] = "unpublished"
    part["label"] = "Changed"
    dump(series, config)
    assert "conflicting series" in invoke(tmp_path, *args, status=2)
    assert 'href="other.html"' in page.read_text()
    part["label"] = "A"
    dump(series, config)
    invoke(tmp_path, *args)
    assert 'href="other.html"' not in page.read_text()
    assert '<strong aria-current="page">B</strong>' in sibling.read_text()
    assert invoke(tmp_path, *args)["changed"] == []


def test_index_replaces_only_managed_output(tmp_path):
    blog = tmp_path / "content/blog"
    blog.mkdir(parents=True)
    index = blog / "index.html"
    index.write_text('<section class="article-topics"><details><summary>First</summary>'
                     '<ul><li>Keep</li></ul></details><details><summary>Second</summary>'
                     '<ul></ul></details></section><footer>Keep</footer>')
    path = "ai-native-structural-analysis.html"
    shutil.copy(BLOG / path, blog / path)
    manifest = tmp_path / "blog-index.yaml"
    row = dict(path=path, topic="First", excerpt="Before")
    args = ["generate_blog_index_cards", dump(manifest, {"articles": [row]})]
    invoke(tmp_path, *args)
    assert "Before" in index.read_text()
    row.update(topic="Second", excerpt="After & more")
    dump(manifest, {"articles": [row]})
    invoke(tmp_path, *args)
    first, second = index.read_text().split("<summary>Second</summary>")
    assert "Keep" in first and path not in first
    assert "Before" not in second and "After &amp; more" in second
    assert second.count(path) == 3 and second.endswith("<footer>Keep</footer>")
    dump(manifest, {"articles": [row, dict(row, excerpt="Conflicting")]})
    assert "conflicting" in invoke(tmp_path, *args, status=2)
    assert "Conflicting" not in index.read_text()


# Follow-up to #699 (after-merge read): each review case is a false pass on that merge.
GIF = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="
REVIEW_CASES = {
    "srcset": f'<img srcset="{GIF} 1x, /missing.png 2x">',
    "port": '<a href="https://www.aceengineer.com:443/blog/missing.html">go</a>',
    "encoded_host": '<a href="https://www%2Eaceengineer.com:443/missing.html">go</a>',
    # U+FF0E FULLWIDTH FULL STOP maps to "." in domain-to-ASCII (UTS #46).
    "encoded_unicode_dot": '<a href="https://www%EF%BC%8Eaceengineer.com:443/missing.html">go</a>',
    "template": '<a href="#absent">go</a><template><div id="absent"></div></template>',
}


def check_page(root, html, roots=("https://www.aceengineer.com",), status=1):
    (root / "dist/blog").mkdir(parents=True, exist_ok=True)
    (root / "dist/blog/page.html").write_text(html)
    data = dict(groups={"test": ["blog/page.html"]}, local_url_roots=list(roots),
                allowed_redirects={})
    return invoke(root, "check_article_links", dump(root / "checks.yaml", data), status=status)


@pytest.mark.parametrize("case, kind, file", [
    ("srcset", "missing_file", "missing.png"),
    ("port", "missing_file", "blog/missing.html"),
    ("encoded_host", "missing_file", "missing.html"),
    ("encoded_unicode_dot", "missing_file", "missing.html"),
    ("template", "missing_anchor", "blog/page.html"),
])
def test_review_false_passes(tmp_path, case, kind, file):
    errors = check_page(tmp_path, REVIEW_CASES[case])
    assert [(e["kind"], e["file"]) for e in errors] == [(kind, file)]


@pytest.mark.parametrize("value, urls", [
    # The HTML Standard splits on commas only after each URL and its descriptors.
    (f"{GIF} 1x, /a.png 2x", [GIF, "/a.png"]),
    (f"/a.png 1x,{GIF} 2x,/b.png", ["/a.png", GIF, "/b.png"]),
    ("a.png,b.png", ["a.png,b.png"]),        # no whitespace: one URL ending in text
    ("a.png,, b.png", ["a.png", "b.png"]),   # trailing commas end a candidate
    (" ,\t\na.png 100w,\fb.png  200w ,", ["a.png", "b.png"]),
    ("a.png (x, y) 1x, b.png", ["a.png", "b.png"]),  # comma inside parentheses
    ("a.png (unclosed, b.png", ["a.png"]),
    ("", []), (" , ,", []),
])
def test_srcset_candidates(value, urls):
    assert tool.srcset_urls(value) == urls


def test_default_ports_and_roots(tmp_path):
    base = "https://www.aceengineer.com"
    for href in ["https://%57ww.aceengineer.com/x.html",
                 "https://WWW.aceengineer.com:443/x.html", "https://www.aceengineer.com:/x.html",
                 "https://www.aceengineer.com:0443/x.html", "//www.aceengineer.com:443/x.html"]:
        assert tool.target("blog/page.html", href, [base]) == ("x.html", "")
    # Another port, or the other scheme's default port, is another origin.
    for href in ["https://www.aceengineer.com:80/x.html", "http://www.aceengineer.com/x.html",
                 "https://www.aceengineer.com:8443/x.html"]:
        assert tool.target("blog/page.html", href, [base]) is None
    assert tool.target("p.html", "http://h:80/y.html", ["http://h"]) == ("y.html", "")
    # A configured root that names its default port matches links without one.
    errors = check_page(tmp_path, '<a href="/gone.html">x</a>', roots=[base + ":443/"])
    assert [e["file"] for e in errors] == ["gone.html"]


@pytest.mark.parametrize("href", [
    "https://:443/missing.html", "http://:8000/missing.html", "//:443/missing.html",
    "https://user:pass@/missing.html", "https://", "https://#fragment", "//?query",
])
def test_missing_http_host_is_refused(tmp_path, href):
    assert "missing URL host" in check_page(tmp_path, f'<a href="{href}">go</a>', status=2)


@pytest.mark.parametrize("host", [
    "3d.مثال.com", "3d.%D9%85%D8%AB%D8%A7%D9%84.com", "3d.xn--mgbh0fb.com",
    "XN--MGBH0FB.3d.com", "مثال.3d.com",
])
def test_bidi_rule_applies_to_every_label(tmp_path, host):
    html = f'<a href="https://{host}/missing.html">go</a>'
    assert "unsupported URL host" in check_page(tmp_path, html, status=2)


def test_valid_hostless_and_external_links(tmp_path):
    links = ["mailto:hello@example.org", "tel:+123", GIF, "file:///example",
             "https://web.مثال.com/", "https://3d.café.example/"]
    html = "".join(f'<a href="{href}">go</a>' for href in links)
    assert check_page(tmp_path, html, status=0) == []
    assert tool.target("p.html", "", [tool.ORIGIN]) == ("p.html", "")


def test_origin_requires_absolute_url_text():
    for value in ["", "relative.html", "not a URL", "https://", "https://:443",
                  "https://exa\nmple.com", "https://example.com/{{x}}", "https://example.com/\\x"]:
        with pytest.raises(ValueError):
            tool.origin(value)


@pytest.mark.parametrize("href", [
    "https://www\uff0eaceengineer.com/x.html", "https://www%EF%BC%8Eaceengineer.com/x.html",
    "https://www\u3002aceengineer.com/x.html", "https://www\uff61aceengineer.com/x.html",
    "https://\uff37\uff37\uff37.aceengineer.com/x.html",   # fullwidth "WWW"
    "https://WWW%EF%BC%8EAceEngineer.com:443/x.html",
])
def test_unicode_hosts_map_to_ascii(href):
    assert tool.target("blog/page.html", href, ["https://www.aceengineer.com"]) == ("x.html", "")


@pytest.mark.parametrize("host", [
    "127%2E1", "127%EF%BC%8E1.", "0177.1", "0x7f000001", "2130706433",
])
def test_ipv4_aliases_check_the_local_file(tmp_path, host):
    # 127 * 256**3 + 1 = 2130706433. A different port is still external.
    html = (f'<a href="http://{host}:8000/missing.html">local</a>'
            f'<a href="http://{host}:8001/other.html">external</a>')
    errors = check_page(tmp_path, html, roots=["http://127.0.0.1:8000"])
    assert [(e["kind"], e["file"]) for e in errors] == [("missing_file", "missing.html")]


@pytest.mark.parametrize("host", [
    "127.0.0.256", "127.09", "0x100000000", "example.123",
    "www.%CC%81aceengineer.com", "\u0301www.aceengineer.com",
    "www\u3002\u093eaceengineer.com", "www.%C2%AD%CC%81aceengineer.com",
])
def test_invalid_ipv4_or_unicode_label_is_refused(tmp_path, host):
    html = f'<a href="https://{host}/missing.html">go</a>'
    assert "unsupported URL host" in check_page(tmp_path, html, status=2)


@pytest.mark.parametrize("href, root", [
    # Deviation characters stay distinct under the URL Standard (non-transitional).
    ("https://cla\u00df.com/x.html", "https://class.com"),
    ("https://cla%C3%9F.com/x.html", "https://class.com"),
    ("https://www.ace\u200dengineer.com/x.html", "https://www.aceengineer.com"),
    ("https://www%FFaceengineer.com/x.html", "https://www.aceengineer.com"),  # bad UTF-8
    ("https://www%EF%BC%8E%EF%BC%8Eaceengineer.com/x.html", "https://www.aceengineer.com"),
])
def test_unmappable_unicode_hosts_refused(href, root):
    with pytest.raises(ValueError):
        tool.target("blog/page.html", href, [root])


# Each was a false pass ([] and exit 0). Now refused, exit 2.
@pytest.mark.parametrize("href", [
    # urlsplit accepts IPvFuture syntax and drops the brackets from .hostname.
    "https://[v1.example.com]/missing.html", "http://user@[v1.example.com]:8080/missing.html",
    "//[v1.example.com]/missing.html",
    # U+1D49 maps to "e" in UTS #46 but falls outside the checker's Unicode 3.2 repertoire.
    "https://www.ac%E1%B5%89engineer.com:443/missing.html",
    "https://www.ac\u1d49engineer.com/missing.html",
    # Forbidden domain code points after percent-decoding (URL Standard).
    "https://www.aceengineer.com%20/missing.html", "https://www%00.aceengineer.com/missing.html",
    "https://www%09.aceengineer.com/missing.html", "https://www%7F.aceengineer.com/missing.html",
    "https://www%25.aceengineer.com/missing.html", "https://www%7C.aceengineer.com/missing.html",
    "https://www.aceengineer.com%2F/missing.html", "https://www.aceengineer.com%3A/missing.html",
    "https://www%EF%BC%83.aceengineer.com/missing.html",  # fullwidth "#" maps to "#"
])
def test_unsupported_or_forbidden_hosts_exit_2(tmp_path, href):
    assert "unsupported URL host" in check_page(tmp_path, f'<a href="{href}">go</a>', status=2)


def test_ascii_host_input_domain():
    np = pytest.importorskip("numpy")
    assert tool.ascii_host("") == "" and tool.ascii_host("WWW%2Ea.com") == "www.a.com"
    bad = [None, True, np.bool_(True), float("nan"), np.float64("nan"), 1, np.int32(1),
           np.timedelta64(1, "D"), np.datetime64("2026-12-27"), 1j, b"a.com",
           np.ma.masked, " ", "a\x00.com", "a%00.com".replace("%00", "\x01"), "{{x}}"]
    for value in bad:
        with pytest.raises(ValueError):
            tool.ascii_host(value)


def test_ascii_hosts_with_empty_labels_are_other_origins():
    assert tool.target("p.html", "https://www..aceengineer.com/x.html",
                       ["https://www.aceengineer.com"]) is None


def test_template_contents_are_inert(tmp_path):
    html = ('<a href="#live">a</a><a href="#nested">b</a><a href="#after">c</a>'
            '<p id="live"></p><template><template><i id="nested"></i></template>'
            '<a name="nested"></a></template></template><b id="after"></b>')
    errors = check_page(tmp_path, html)
    assert [(e["kind"], e["anchor"]) for e in errors] == [("missing_anchor", "nested")]
    # Links inside a template are still checked: script may clone them into the page.
    errors = check_page(tmp_path, '<template><a href="/gone.html">x</a></template>')
    assert [e["file"] for e in errors] == ["gone.html"]


@pytest.mark.parametrize("roots", [[True], [None], [float("nan")], ["2026-12-27"],
                                   ["https://www.aceengineer.com:99999"],
                                   ["https://www.aceengineer.com:abc"], [], "x"])
def test_invalid_roots_refused(tmp_path, roots):
    check_page(tmp_path, "<p></p>", roots=roots, status=2)


def test_unusual_values_refused():
    np = pytest.importorskip("numpy")
    bad = [True, np.bool_(True), None, float("nan"), np.float64("nan"), np.int64(1), np.int32(1),
           np.timedelta64(1, "D"), np.datetime64("2026-12-27"), 1j,
           __import__("datetime").timedelta(1), __import__("datetime").datetime(2026, 12, 27),
           np.ma.masked, b"/x.html", "https://www.aceengineer.com:99999/x",
           "https://www.aceengineer.com:-1/x", "/a\\b", "https://exa\nmple.com", "{{x}}"]
    for value in bad:
        with pytest.raises(ValueError):
            tool.origin(value)
        with pytest.raises(ValueError):
            tool.target("blog/page.html", value, ["https://www.aceengineer.com"])
        with pytest.raises(ValueError):
            tool.target(value, "/x.html", ["https://www.aceengineer.com"])
        with pytest.raises(ValueError):
            tool.target("blog/page.html", "/x.html", [value])
        if not isinstance(value, str):
            with pytest.raises(ValueError):
                tool.srcset_urls(value)
