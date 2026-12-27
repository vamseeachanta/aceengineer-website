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
