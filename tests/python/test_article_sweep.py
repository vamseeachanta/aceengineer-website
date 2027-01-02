"""The article sweep inventory reads the parts of the article standard a script can see."""
from scripts.articles.article_sweep import analyse, pages

PAGE = """<html><head><title>Pipe wall | AceEngineer</title></head><body><article>
<h1>Subsea pipeline wall thickness</h1>
<h2>Executive summary</h2><p>The wall is 19 mm for the project design pressure.</p>
<figure><svg viewBox="0 0 10 10"></svg></figure>
<h2>1. Results</h2>
<table><tr><th>Source</th><th>Low</th><th>High</th></tr><tr><td>A</td><td>1</td><td>2</td></tr></table>
<h2>2. Method and equations</h2><p>Long derivation here.</p>
<h2>3. Reproduce it with Deckhand</h2><p>Prompt.</p>
<h2>The series</h2><ol class="rm-row"><li>Part 1</li></ol>
<h2>Appendix A. Revision history</h2><p>r1.</p>
</article></body></html>"""


def test_sweep_sees_summary_graphic_ranges_appendix_material_and_deckhand(tmp_path):
    (tmp_path / "wall.html").write_text(PAGE)
    (tmp_path / "index.html").write_text("<h1>Blog</h1>")
    found = pages(tmp_path)
    assert [p.name for p in found] == ["wall.html"]
    r = analyse(found[0], tmp_path)
    assert r["h1"] == "Subsea pipeline wall thickness"
    assert r["summary"] == "Executive summary" and r["graphic_at_summary"]
    assert r["tables_main"] == 1 and len(r["range_tables"]) == 1
    assert [a["text"] for a in r["appendix_like_main"]][:1] == ["2. Method and equations"]
    assert r["repro_sections"] == [{"text": "3. Reproduce it with Deckhand", "id": "", "level": 2, "in_main": True}]
    assert r["series_rm_block"] and not r["series_shared_map"]
    assert r["appendix_headings"] == 1
