"""SEO audit fixtures use hand counts and the sources in seo-audit.json.

The synthetic example has one title, description, canonical and h1; its sitemap
has exactly its directory URL. Mutations below name each independently expected
failure. Google Dataset and Breadcrumb requirements are cited in the config.
"""

import copy
import json
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.seo.audit import audit, page_url, read_page, write_report

ROOT = Path(__file__).resolve().parents[2]
CONFIG = json.loads((ROOT / "config/seo-audit.json").read_text())
ORIGIN = "https://example.org"
URL = ORIGIN + "/guide/"


def settings():
    config = copy.deepcopy(CONFIG)
    config["origin"] = ORIGIN
    config["allowlist"] = []
    return config


def html(title="Guide", description="A guide.", canonical=URL, extra="", body="<h1>Guide</h1>"):
    return f'''<!doctype html><html><head><title>{title}</title>
    <meta name="description" content="{description}">
    <link rel="canonical" href="{canonical}">
    <meta property="og:title" content="{title}">
    <meta property="og:description" content="{description}">
    <meta property="og:type" content="website">
    <meta property="og:url" content="{canonical}">
    <meta property="og:image" content="{ORIGIN}/card.png">
    <meta name="twitter:card" content="summary">{extra}</head>
    <body>{body}</body></html>'''


def site(tmp_path, markup=None, urls=None):
    page = tmp_path / "guide/index.html"
    page.parent.mkdir(parents=True, exist_ok=True)
    page.write_text(html() if markup is None else markup)
    urls = [URL] if urls is None else urls
    (tmp_path / "sitemap.xml").write_text(
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(f"<url><loc>{url}</loc></url>" for url in urls) + "</urlset>"
    )
    return tmp_path


def rules(report):
    return {item["rule"] for item in report["violations"]}


def ld(value):
    return '<script type="application/ld+json">' + json.dumps(value) + "</script>"


def test_collects_decoded_head_values_and_counts_without_executing_scripts(tmp_path):
    markup = html(title="Guide &amp; notes", extra=ld({
        "@context": "https://schema.org", "@type": "WebPage", "name": "Guide",
    }), body='<h1>Guide</h1><script>"<h1>ignored</h1>"</script>')
    report = audit(site(tmp_path, markup), settings())
    assert report["status"] == "PASS"
    assert report["violations"] == []
    page = report["pages"][0]
    assert page["title"] == ["Guide & notes"]
    assert page["description"] == ["A guide."]
    assert page["canonical"] == [URL]
    assert page["og:title"] == ["Guide & notes"]
    assert page["og:description"] == ["A guide."]
    assert page["og:image"] == [ORIGIN + "/card.png"]
    assert page["twitter:card"] == ["summary"]
    assert page["json_ld_types"] == ["WebPage"]
    assert page["h1_count"] == 1
    assert page["robots"] == []
    assert page["in_sitemap"] is True
    assert page["lengths"] == {"title": [13], "description": [8]}


@pytest.mark.parametrize(("markup", "expected"), [
    (html().replace("<title>Guide</title>", ""), "title-count"),
    (html().replace("<title>Guide</title>", '<meta name="title" content="Guide">'), "title-count"),
    (html().replace('link rel="canonical" href=', 'meta name="canonical" content='), "canonical-count"),
    (html().replace(f"{ORIGIN}/card.png", f"{ORIGIN}:bad/card.png"), "og-image-url"),
    (html(extra='<script type="application/ld+json">{"@context":"https://schema.org",'
                '"@type":"Dataset","@type":"Article"}</script>'), "jsonld-parse"),
    (html(extra=ld({"@context": "https://schema.org", "@type": "Article", "@id": 123})), "jsonld-id"),
    (html(extra=ld({"@id": "bad id"})), "jsonld-id"),
    (html(extra=ld({"@id": ORIGIN + ":bad/"})), "jsonld-id"),
    (html(extra="<title>Other</title>"), "title-count"),
    (html(extra='<meta name="description" content="Other">'), "description-count"),
    (html(extra='<link rel="alternate canonical" href="https://example.org/other">'), "canonical-count"),
    (html(canonical="/guide/"), "canonical-https"),
    (html(canonical="http://example.org/guide/"), "canonical-https"),
    (html(canonical=ORIGIN + "/wrong/"), "canonical-sitemap"),
    (html(body="<h1>A</h1><h1>B</h1>"), "h1-count"),
    (html(body="<p>No heading</p>"), "h1-count"),
    (html(extra='<meta name="robots" content="NOINDEX, follow">'), "noindex-in-sitemap"),
    (html(extra='<meta name="googlebot" content="none">'), "noindex-in-sitemap"),
    (html().replace('property="og:title"', 'property="other"'), "og-required"),
    (html().replace('content="website"', 'content=""'), "og-required"),
    (html().replace('name="twitter:card"', 'name="other"'), "twitter-card"),
    (html(extra='<script type="application/ld+json">{broken}</script>'), "jsonld-parse"),
    (html(extra=ld({"@context": "https://example.org", "@type": "WebPage"})), "jsonld-context"),
    (html(extra=ld({"@type": "WebPage"})), "jsonld-context"),
    (html(extra=ld(3)), "jsonld-shape"),
    (html(extra=ld({"@context": "https://schema.org", "@type": "Dataset", "name": "Data"})), "jsonld-required"),
])
def test_independent_page_mutations(tmp_path, markup, expected):
    assert expected in rules(audit(site(tmp_path, markup), settings()))


def test_duplicates_include_both_pages_and_decode_entities(tmp_path):
    site(tmp_path, html(title="Guide &amp; notes"), [URL, ORIGIN + "/other.html"])
    (tmp_path / "other.html").write_text(html(title="Guide   &#38; notes", canonical=ORIGIN + "/other.html"))
    report = audit(tmp_path, settings())
    for rule in ["title-unique", "description-unique"]:
        assert {v["page"] for v in report["violations"] if v["rule"] == rule} == {
            "guide/index.html", "other.html",
        }


def test_sitemap_set_equality_is_independent_of_canonical(tmp_path):
    report = audit(site(tmp_path, urls=[ORIGIN + "/missing/", URL, URL]), settings())
    assert {"sitemap-missing-file", "sitemap-duplicate"} <= rules(report)
    report = audit(site(tmp_path, urls=[]), settings())
    assert "indexable-not-in-sitemap" in rules(report)


@pytest.mark.parametrize("url", [
    "http://example.org/guide/", "https://elsewhere.example/guide/",
    URL + "?query=1", URL + "#part", ORIGIN + "/../outside.html",
    ORIGIN + "/%2e%2e/outside.html", "/guide/",
])
def test_sitemap_rejects_noncanonical_and_unsafe_urls(tmp_path, url):
    assert "sitemap-url" in rules(audit(site(tmp_path, urls=[url]), settings()))


def test_missing_and_malformed_inputs_never_look_like_a_pass(tmp_path):
    report = audit(tmp_path / "absent", settings())
    assert report["status"] == "NOT_EVALUATED"
    assert report["pages"] == []
    site(tmp_path)
    (tmp_path / "sitemap.xml").write_text("<broken")
    assert "sitemap-parse" in rules(audit(tmp_path, settings()))
    (tmp_path / "sitemap.xml").unlink()
    assert "sitemap-missing" in rules(audit(tmp_path, settings()))


def test_length_limits_have_no_invented_default(tmp_path):
    # Hand count: "Guide" is five characters. A synthetic max of four fails;
    # four is test input, not a search-engine recommendation.
    config = settings()
    assert config["length_limits"]["title"]["max"] is None
    report = audit(site(tmp_path), config)
    assert any(item["rule"] == "title-length" for item in report["not_evaluated"])
    config["length_limits"]["title"].update(max=4, source="synthetic fixture input")
    assert "title-length" in rules(audit(tmp_path, config))


def test_jsonld_graph_arrays_context_inheritance_and_reference_nodes(tmp_path):
    value = {"@context": "https://schema.org/", "@graph": [
        {"@type": ["Article", "Report"], "publisher": {"@id": "#organization"}},
        {"@type": "Dataset", "name": "Data", "description": "d" * 50},
    ]}
    report = audit(site(tmp_path, html(extra=ld(value))), settings())
    assert not {r for r in rules(report) if r.startswith("jsonld")}
    assert report["pages"][0]["json_ld_types"] == ["Article", "Dataset", "Report"]


@pytest.mark.parametrize("length,valid", [(49, False), (50, True), (5000, True), (5001, False)])
def test_dataset_description_documented_boundaries(tmp_path, length, valid):
    # Google Dataset, Required properties > description (2026): 50 to 5000.
    value = {"@context": "https://schema.org", "@type": "Dataset", "name": "Data", "description": "d" * length}
    report = audit(site(tmp_path, html(extra=ld(value))), settings())
    assert ("jsonld-dataset-description" not in rules(report)) is valid


def test_breadcrumbs_require_two_items_and_positions_but_final_item_can_omit_url(tmp_path):
    # Google Breadcrumb (2026), BreadcrumbList and ListItem tables: two items,
    # position begins at one; last item URL and nested item names are optional.
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "item": {"@id": ORIGIN, "name": "Home"}},
        {"@type": "ListItem", "position": 2, "name": "Guide"},
    ]}
    assert "jsonld-breadcrumb" not in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))
    value["itemListElement"][0]["position"] = 0
    assert "jsonld-breadcrumb" in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))
    value["itemListElement"] = []
    assert "jsonld-breadcrumb" in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))


def test_allowlist_is_exact_reasoned_and_stale_entries_fail(tmp_path):
    site(tmp_path, html(body=""))
    config = settings()
    entry = {"page": "guide/index.html", "rule": "h1-count", "detail": "expected 1; found 0", "reason": "Synthetic redirect fixture."}
    config["allowlist"] = [entry]
    report = audit(tmp_path, config)
    assert report["unapproved"] == []
    assert report["violations"][0]["allowed"] is True
    config["allowlist"][0]["detail"] = "different count"
    assert audit(tmp_path, config)["unapproved"]
    assert audit(tmp_path, config)["stale_allowlist"]
    config["allowlist"] = [{**entry, "reason": ""}]
    assert audit(tmp_path, config)["status"] == "FAIL"


def test_noindex_exempts_social_and_sitemap_membership_but_not_heading(tmp_path):
    markup = '<head><title>Redirect</title><meta name="description" content="Redirect."><meta name="robots" content="none"><link rel="canonical" href="https://example.org/destination/"></head><h1>Moved</h1>'
    report = audit(site(tmp_path, markup, urls=[]), settings())
    assert report["status"] == "PASS"
    assert not report["pages"][0]["indexable"]


def test_noindex_still_requires_one_absolute_canonical(tmp_path):
    markup = html(extra='<meta name="robots" content="noindex">').replace(
        f'<link rel="canonical" href="{URL}">', ''
    )
    assert "canonical-count" in rules(audit(site(tmp_path, markup, urls=[]), settings()))


def test_og_arrays_are_allowed_and_empty_values_do_not_supply_required_fields(tmp_path):
    markup = html(extra='<meta property="og:image" content="https://example.org/other.png">')
    assert audit(site(tmp_path, markup), settings())["status"] == "PASS"


def test_jsonld_array_rejects_scalar_entries_and_graph_needs_nodes(tmp_path):
    for value in [[3], {"@context": "https://schema.org", "@graph": "not nodes"}]:
        assert "jsonld-shape" in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))


def test_uniqueness_exceptions_survive_a_change_in_the_duplicate_group(tmp_path):
    """Two pages share a title; a third joins the group. The two page+rule
    exceptions still apply; the new page is unapproved; nothing is stale.
    """
    site(tmp_path, html(title="Same"), [URL, ORIGIN + "/b.html", ORIGIN + "/c.html"])
    (tmp_path / "b.html").write_text(html(title="Same", description="B.", canonical=ORIGIN + "/b.html"))
    (tmp_path / "c.html").write_text(html(title="Other", description="C.", canonical=ORIGIN + "/c.html"))
    config = settings()
    config["allowlist"] = [{"page": page, "rule": "title-unique", "reason": "Synthetic shared title."}
                           for page in ["b.html", "guide/index.html"]]
    assert audit(tmp_path, config)["status"] == "PASS"
    (tmp_path / "c.html").write_text(html(title="Same", description="C.", canonical=ORIGIN + "/c.html"))
    report = audit(tmp_path, config)
    assert [(item["page"], item["rule"]) for item in report["unapproved"]] == [("c.html", "title-unique")]
    assert report["stale_allowlist"] == []


@pytest.mark.parametrize("page,url", [
    ("index.html", ORIGIN + "/"),
    ("guide/index.html", ORIGIN + "/guide/"),
    ("myindex.html", ORIGIN + "/myindex.html"),
    ("guide/myindex.html", ORIGIN + "/guide/myindex.html"),
])
def test_only_a_whole_index_component_maps_to_a_directory_url(page, url):
    assert page_url(page, ORIGIN) == url


def test_pages_follow_string_order_of_relative_paths(tmp_path):
    """Hand-ordered by code point: '-' (U+002D) sorts before '/' (U+002F)."""
    for page in ["a/index.html", "a-b.html", "b.html"]:
        (tmp_path / page).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / page).write_text(html())
    (tmp_path / "sitemap.xml").write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>')
    report = audit(tmp_path, settings())
    assert [row["page"] for row in report["pages"]] == ["a-b.html", "a/index.html", "b.html"]
    assert list(report["inputs"]["html_sha256"]) == ["a-b.html", "a/index.html", "b.html"]


def test_report_is_deterministic_and_cli_check_returns_failure(tmp_path):
    site(tmp_path, html(body=""))
    report = audit(tmp_path, settings())
    output = tmp_path / "result.json"
    write_report(report, output)
    assert json.loads(output.read_text()) == report
    assert audit(tmp_path, settings()) == report
    config_file = tmp_path / "settings.json"
    config_file.write_text(json.dumps(settings()))
    result = subprocess.run([
        sys.executable, str(ROOT / "scripts/seo/audit.py"), "--built-root", str(tmp_path),
        "--config", str(config_file), "--output", str(output), "--check",
    ], capture_output=True, text=True, check=False)
    assert result.returncode == 1
    assert json.loads(output.read_text())["status"] == "FAIL"


def test_only_head_metadata_counts_and_templates_do_not_add_headings():
    page = read_page(html(body='<template><h1>Hidden</h1></template><h1>Guide</h1><meta name="description" content="Body">'))
    assert page["description"] == ["A guide."]
    assert page["h1_count"] == 1


def test_documented_worked_example_has_hand_counted_answer(tmp_path):
    # The documentation's literal HTML is independent input: Guide = 5 code
    # points; A guide. = 8. Each required head field and the h1 occurs once.
    text = (ROOT / "docs/seo-metadata.md").read_text()
    example = text.split("```html\n", 1)[1].split("```", 1)[0]
    report = audit(site(tmp_path, example), settings())
    assert report["status"] == "PASS"
    assert report["violations"] == []
    assert report["pages"][0]["lengths"] == {"title": [5], "description": [8]}


def test_committed_allowlist_has_unique_exact_entries_and_evidence():
    # The site root has no second navigation level for the two-item profile.
    [entry] = CONFIG["allowlist"]
    assert (entry["page"], entry["rule"], entry["detail"]) == (
        "index.html", "jsonld-breadcrumb", "breadcrumb has fewer than the configured minimum items"
    )
    assert entry["reason"].strip()
    assert all(entry["source"] in CONFIG["sources"] for entry in CONFIG["structured_data"]["required"].values())


def test_malformed_empty_attributes_are_diagnostics_instead_of_crashes(tmp_path):
    markup = html().replace('content="A guide."', 'content').replace(
        f'href="{URL}"', 'href'
    )
    assert {"description-count", "canonical-https"} <= rules(audit(site(tmp_path, markup), settings()))


def test_malformed_breadcrumb_urls_are_diagnostics_instead_of_crashes(tmp_path):
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"position": 1, "name": "Home", "item": {"@id": {"bad": "shape"}}},
        {"position": 2, "name": "Guide"},
    ]}
    assert "jsonld-breadcrumb" in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))


@pytest.mark.parametrize("agent,directive", [("robots", "noindex"), ("googlebot", "none")])
def test_body_robots_restrict_sitemap_membership(tmp_path, agent, directive):
    markup = html(body=f'<h1>Guide</h1><meta name="{agent}" content="{directive}">')
    report = audit(site(tmp_path, markup), settings())
    assert report["pages"][0]["indexable"] is False
    assert rules(report) == {"noindex-in-sitemap"}


@pytest.mark.parametrize("tag", [
    '<meta name="robots" content="max-image-preview: none">',
    '<meta name="googlebot" content="index, max-image-preview: NONE">',
    '<meta property="robots" content="noindex">',
    '<meta property="googlebot" content="none">',
])
@pytest.mark.parametrize("location", ["head", "body"])
def test_preview_arguments_and_properties_do_not_exempt_a_missing_page(tmp_path, tag, location):
    markup = html().replace(f"</{location}>", f"{tag}</{location}>")
    report = audit(site(tmp_path, markup, urls=[]), settings())
    assert report["pages"][0]["indexable"] is True
    assert rules(report) == {"indexable-not-in-sitemap", "canonical-sitemap"}
    assert report["status"] == "FAIL"


def test_separate_noindex_after_preview_still_excludes_page(tmp_path):
    tag = '<meta name="GoogleBot" content="max-image-preview: standard, NOINDEX, follow">'
    report = audit(site(tmp_path, html(body="<h1>Guide</h1>" + tag)), settings())
    assert rules(report) == {"noindex-in-sitemap"}


def test_title_length_counts_decoded_spaces(tmp_path):
    config = settings()
    config["length_limits"]["title"]["max"] = 8
    report = audit(site(tmp_path, html(title="A &#32; Guide")), config)
    assert report["pages"][0]["lengths"]["title"] == [9]
    assert rules(report) == {"title-length"}


@pytest.mark.parametrize("item", [{}, {"@type": "ListItem", "name": "Home", "position": 0}])
def test_home_exception_only_covers_breadcrumb_count(tmp_path, item):
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [item]}
    home = CONFIG["origin"] + "/"
    site(tmp_path, html(canonical=home, extra=ld(value)), [home])
    (tmp_path / "guide/index.html").rename(tmp_path / "index.html")
    report = audit(tmp_path, CONFIG)
    assert report["status"] == "FAIL"
    assert [v["rule"] for v in report["unapproved"]] == ["jsonld-breadcrumb"]


@pytest.mark.parametrize("index,change", [
    (0, {"@type": "WebPage"}), (1, {"@type": "WebPage"}), (1, {"item": 123}), (1, {"item": None}),
])
def test_breadcrumb_rejects_wrong_type_or_invalid_supplied_target(tmp_path, index, change):
    items = [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": ORIGIN},
        {"@type": "ListItem", "position": 2, "name": "Guide"},
    ]
    items[index].update(change)
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": items}
    assert "jsonld-breadcrumb" in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))


@pytest.mark.parametrize("host,valid", [
    ("%HOST%", False), ("example%20org", False), ("example%2Forg", False),
    ("example%00.org", False), ("%ff.org", False), ("example%40org", False),
    ("example%25.org", False), ("example..org", False), ("[::1]:443", True),
    ("xn--.example", False), ("127.0.0.999", False), ("127.0.0.1:443", True),
    # Percent escapes, Unicode and xn-- labels are refused without a UTS 46 validator.
    ("%65xample.org", False), ("café.example", False), ("xn--caf-dma.example", False),
    ("a%E2%80%8Db.example", False), ("%CC%81cafe.example", False), ("a\u200db.example", False),
    # A numeric or 0x last label is IPv4 under WHATWG; 0x100 = 256 > 255.
    ("example.0xFF", False), ("127.0.0.0x100", False), ("example.0x", False), ("1.2.3", False),
    ("127.0.0.255", True), ("127.0.0.256", False), ("127.0.0.1.", True),
    ("-a.example", False), ("a-.example", False), ("a_b.example", False), ("ab--c.example", False),
    ("a-b.example", True), ("EXAMPLE.ORG.", True), ("." , False),
    ("a" * 63 + ".example", True), ("a" * 64 + ".example", False),
])
def test_supplied_final_breadcrumb_host(tmp_path, host, valid):
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": ORIGIN},
        {"@type": "ListItem", "position": 2, "name": "Guide", "item": f"https://{host}/guide/"},
    ]}
    report = audit(site(tmp_path, html(extra=ld(value))), settings())
    assert rules(report) == (set() if valid else {"jsonld-breadcrumb"})


@pytest.mark.parametrize("tag", [
    '<meta name="robots" content="index" content="noindex">',
    '<meta name="description" name="robots" content="none">',
    '<meta name="robots" name="googlebot" content="nofollow" content="noindex">',
])
def test_duplicate_attributes_keep_first_value(tmp_path, tag):
    # WHATWG HTML drops later duplicate attributes, so neither tag restricts the page.
    report = audit(site(tmp_path, html(body="<h1>Guide</h1>" + tag), urls=[]), settings())
    assert report["pages"][0]["indexable"] is True
    assert report["status"] == "FAIL"
    assert rules(report) == {"indexable-not-in-sitemap", "canonical-sitemap"}


def test_duplicate_attribute_first_value_still_restricts(tmp_path):
    tag = '<meta name="robots" name="description" content="noindex" content="index">'
    report = audit(site(tmp_path, html(body="<h1>Guide</h1>" + tag), urls=[]), settings())
    assert report["pages"][0]["indexable"] is False
    assert rules(report) == set()


@pytest.mark.parametrize("target", [True, 1.5, ["https://example.org/"], {}, ""])
def test_supplied_breadcrumb_target_refuses_non_text(tmp_path, target):
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": ORIGIN},
        {"@type": "ListItem", "position": 2, "name": "Guide", "item": target},
    ]}
    assert rules(audit(site(tmp_path, html(extra=ld(value))), settings())) == {"jsonld-breadcrumb"}


def test_noindex_canonical_rejects_out_of_range_port(tmp_path):
    markup = html(canonical=ORIGIN + ":65536/", extra='<meta name="robots" content="noindex">')
    assert rules(audit(site(tmp_path, markup, urls=[]), settings())) == {"canonical-https"}


def test_null_reason_leaves_matching_violation_unapproved(tmp_path):
    config = settings()
    config["allowlist"] = [{"page": "guide/index.html", "rule": "h1-count",
                            "detail": "expected 1; found 0", "reason": None}]
    report = audit(site(tmp_path, html(body="")), config)
    assert report["status"] == "FAIL"
    assert report["stale_allowlist"] == config["allowlist"]
    assert [v["rule"] for v in report["unapproved"]] == ["h1-count"]


@pytest.mark.parametrize("container", [
    {"@type": "ListItem", "position": 0, "name": "Home"}, "Home", None, 1,
])
def test_home_exception_does_not_cover_a_non_array_breadcrumb(tmp_path, container):
    # Google Breadcrumb (2026): itemListElement is an array of ordered ListItems.
    # The committed home exception covers only a too-short array.
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": container}
    home = CONFIG["origin"] + "/"
    site(tmp_path, html(canonical=home, extra=ld(value)), [home])
    (tmp_path / "guide/index.html").rename(tmp_path / "index.html")
    report = audit(tmp_path, CONFIG)
    assert report["status"] == "FAIL"
    assert "itemListElement must be an array of ListItems" in [v["detail"] for v in report["unapproved"]]


def test_home_exception_still_approves_a_valid_single_item_array(tmp_path):
    value = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": 1, "name": "Home", "item": CONFIG["origin"] + "/"}]}
    home = CONFIG["origin"] + "/"
    site(tmp_path, html(canonical=home, extra=ld(value)), [home])
    (tmp_path / "guide/index.html").rename(tmp_path / "index.html")
    report = audit(tmp_path, CONFIG)
    assert report["status"] == "PASS" and report["unapproved"] == []


@pytest.mark.parametrize("identifier,valid", [
    ("#article", True), ("#article%23author", True), (ORIGIN + "/guide/#article", True),
    ("schema:Article", True), ("#article?x=/y:@", True),
    ("#article#author", False), (ORIGIN + "/guide/#article#author", False),
    ("##", False), ("#a[b]", False), ("#a`b", False), ("#a\x7fb", False),
])
def test_jsonld_identifier_fragment_excludes_unescaped_delimiters(tmp_path, identifier, valid):
    # RFC 3987 §2.2: ifragment = *( ipchar / "/" / "?" ); "#", "[" and "]" are not ipchar.
    value = {"@context": "https://schema.org", "@type": "Article", "@id": identifier}
    assert ("jsonld-id" not in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))) is valid


@pytest.mark.parametrize("identifier,valid", [
    # Raw brackets in ipath or iquery (RFC 3987 §2.2) are refused; encoded ones pass.
    ("/reports/[slug]", False), ("?tag[]=a", False),
    (ORIGIN + "/reports/[slug]", False), (ORIGIN + "/?tag[]=a", False),
    ("/reports/%5Bslug%5D", True), ("?tag%5B%5D=a", True),
    # Brackets belong only around an IP-literal host.
    ("https://[::1]/guide/", True), ("https://[2001:db8::1]:443/#a", True),
    ("//[::1]/guide/", True), ("https://a[b]/", False), ("https://[u]@example.org/", False),
    # A scheme starts with a letter; a relative first segment holds no colon.
    ("12:30", False), ("1a:b", False), (":x", False), ("./12:30", True),
    # Python 3.10 urlsplit reads "12:30" as scheme "12"; these must still fail.
    ("+x:y", False), (".x:y", False), ("-x:y", False), ("A+b.c-1:x", True),
    ("2026-12-30", True), ("schema:Article", True), ("_:b0", True), ("urn:isbn:0451450523", True),
])
def test_jsonld_identifier_path_query_and_scheme(tmp_path, identifier, valid):
    value = {"@context": "https://schema.org", "@type": "Article", "@id": identifier}
    assert ("jsonld-id" not in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))) is valid


@pytest.mark.parametrize("identifier,valid", [
    ("https://alice@example.org@www.example.org/report", False), ("//a@@example.org/", False),
    ("https://alice%40example.org@www.example.org/report", True), ("//a@example.org/@b@c", True),
    ("/reports/\u0092test", False), ("//a\u009f.example/", False), ("#\ud800", False),
    ("/\ufdd0", False), ("/\U0001fffe", False), ("/\U000e0000", False),
    ("/\u00e9/\U0001f680", True), ("/\U000efffd", True),
    # RFC 3987 §2.2 permits private-use characters only in iquery.
    ("/\ue000", False), ("#\U000f0000", False), ("?q=\ue000\U0010fffd", True),
    ("?q=\U0010fffe", False),
])
def test_jsonld_identifier_authority_and_unicode(tmp_path, identifier, valid):
    value = {"@context": "https://schema.org", "@type": "Article", "@id": identifier}
    report = audit(site(tmp_path, html(extra=ld(value))), settings())
    assert rules(report) == (set() if valid else {"jsonld-id"})


@pytest.mark.parametrize("identifier", [True, 0, 1.5, None, [], {}, ""])
def test_jsonld_identifier_refuses_non_text(tmp_path, identifier):
    value = {"@context": "https://schema.org", "@type": "Article", "@id": identifier}
    assert "jsonld-id" in rules(audit(site(tmp_path, html(extra=ld(value))), settings()))
