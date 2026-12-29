"""Read-only page comparisons and tools/list reports."""

import hashlib
import json
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.reusable import page_and_size_checks as checks


def invoke(action, path):
    return subprocess.run(
        [sys.executable, checks.__file__, action, path],
        capture_output=True, text=True, timeout=45,
    )


def test_page_cells_chart_and_display(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    page = Path("demo.html")
    page.write_text("""
        <table><tr><td>1.05</td></tr></table>
        <p>Force <b>1.2</b> kN</p>
        <script id="chart">Plotly.newPlot("plot", [{"y":[1]}], {});</script>
        <script>throw Error("Page code must not run");</script>
    """)
    result = Path("results.json")
    result.write_text('{"force":[1]}')
    source = dict(file=str(result), sha256=hashlib.sha256(result.read_bytes()).hexdigest(),
                  field="/force/0", unit="kN")
    common = dict(page=str(page), unit="kN", tolerance=0.05, result=source)
    rows = [
        dict(common, name="Cell", selector="td"),
        dict(common, name="Chart", selector="#chart", chart="/0/y/0"),
        dict(common, name="Display", selector="p", format="Force {value} {unit}"),
        dict(common, name="Ambiguous", selector="td, p"),
        dict(common, name="Absent", selector="span"),
        dict(common, name="Missing field", selector="td", result=dict(source, field="/force/1")),
        dict(common, name="Wrong unit", selector="td", result=dict(source, unit="N")),
        dict(common, name="Missing file", selector="td", result=dict(source, file="absent.json")),
        dict(common, name="Changed pin", selector="td", result=dict(source, sha256="0" * 64)),
        dict(common, name="Unsafe", selector="td", result=dict(source, file="../results.json")),
        dict(common, name="No waiver", selector="td", result=dict(source, waiver=True)),
    ]
    manifest = Path("demo-checks.yaml")
    # JSON is also valid YAML and does not introduce aliases for the shared source.
    manifest.write_text(json.dumps({"checks": rows}))
    before = {p: p.read_bytes() for p in tmp_path.iterdir()}
    report = invoke("compare_demo_results", manifest)
    assert report.returncode == 1, report.stderr
    assert "Cell | kN | 1.05 | 1 | 0.05 | 0.05 | within tolerance" in report.stdout
    assert "Chart | kN | 1 | 1 | 0 |" in report.stdout
    assert "Display | kN | 1.2 | 1 | 0.2 | 0.05 | Engineering review" in report.stdout
    for reason in ("matched 2", "matched 0", "missing field /force/1", "unit mismatch",
                   "missing result", "SHA-256 mismatch", "unsafe path", "unexpected fields"):
        assert reason in report.stdout
    assert {p: p.read_bytes() for p in tmp_path.iterdir()} == before


def test_published_thousands_separators():
    row = {"unit": "lb/in", "format": "{value} (240)"}
    assert checks.published(row, "1,350 (240)") == 1350
    assert str(checks.published({"unit": "kg"}, "1,234,567.8")) == "1234567.8"
    for invalid in ("1,35", "1234,567", "1,,350", "1,234,56", "1.2,345", "1e1,000"):
        with pytest.raises(ValueError, match="expected a single decimal number"):
            checks.published({"unit": "kg"}, invalid)


def test_valid_yaml_repeats(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    Path("page.html").write_text('<script id="data" type="application/json">[0.3]</script>')
    result = Path("values.yaml")
    result.write_text("length: 0.2")
    pin = hashlib.sha256(result.read_bytes()).hexdigest()
    path = Path("checks.yaml")
    path.write_text(f"""
checks:
  - name: Length
    page: page.html
    selector: '#data'
    chart: /0
    unit: mm
    tolerance: 1e-1
    result:
      file: values.yaml
      sha256: {pin}
      field: /length
      unit: mm
""")
    first = invoke("compare_demo_results", path)
    second = invoke("compare_demo_results", path)
    assert first.returncode == second.returncode == 0, first.stderr + first.stdout
    assert first.stdout == second.stdout
    assert "Length | mm | 0.3 | 0.2 | 0.1 | 0.1 | within tolerance" in first.stdout


def test_discovery_matches_helpers_and_repeats(tmp_path):
    manifest = tmp_path / "tools.json"
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    names = ["line_pressure_drop", "pile_axial_capacity_sand_icp05"]
    manifest.write_text(json.dumps(dict(baseline=revision, tools=names)))
    first = invoke("report_tool_listing_cost", manifest)
    second = invoke("report_tool_listing_cost", manifest)
    assert first.returncode == second.returncode == 0, first.stderr
    assert first.stdout == second.stdout
    measurements = json.loads(subprocess.check_output(["node", "-e", """
        const {createHandler} = require('./mcp-server/server');
        const {discover} = require('./tests/mcp-acceptance/discovery');
        const {listLimit, PER_ADDED_TOOL} = require('./tests/mcp-acceptance/list-limit');
        console.log(JSON.stringify([false, true].map(modern => {
          const {tools, sizes} = discover(createHandler, modern);
          const limit = listLimit(tools.map(t => t.name));
          const costs = process.argv.slice(1).map(name =>
            JSON.stringify(tools.find(t => t.name === name)).length);
          return {sizes, limit, costs, allowance: PER_ADDED_TOOL};
        })));
    """, *names]))
    for protocol, data in zip(("legacy", "modern"), measurements):
        for name, cost in zip(names, data["costs"]):
            difference = cost - data["allowance"]
            assert f"| {protocol} | {name} | {cost} | {cost} | {difference:+d} |" in first.stdout
        size = data["sizes"]
        limit = data["limit"]
        expected = (f"{size['list']} | {size['instructions']} | {size['total']} | "
                    f"{limit} | {limit - size['total']} |")
        for source in (revision, "checkout"):
            assert f"| {protocol} | {source} | {expected}" in first.stdout


@pytest.mark.parametrize("action,filename,content,error", [
    ("compare_demo_results", "demo.yaml", "checks: []\nchecks: []", "duplicate"),
    ("compare_demo_results", "demo.yaml", "checks: !!python/object:bad {}", "constructor"),
    ("report_tool_listing_cost", "tools.json", '{"baseline":"--help","tools":["x"]}', "SHA"),
    ("report_tool_listing_cost", "tools.json", '{"baseline":"abcdef0","tools":["x","x"]}', "duplicate"),
    ("report_tool_listing_cost", "tools.json", '{"baseline":"abcdef0","tools":["x"],"approve":true}',
     "unexpected fields"),
])
def test_unsafe_inputs(action, filename, content, error, tmp_path):
    manifest = tmp_path / filename
    manifest.write_text(content)
    result = invoke(action, manifest)
    assert result.returncode == 2
    assert error in result.stderr
    assert not result.stdout


def test_unknown_tool(tmp_path):
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
    path = tmp_path / "tools.json"
    path.write_text(json.dumps(dict(baseline=revision, tools=["not_a_listed_tool"])))
    report = invoke("report_tool_listing_cost", path)
    assert report.returncode == 2
    assert "unknown legacy tool" in report.stderr
    assert not report.stdout


def test_new_entry_at_the_shared_limit(monkeypatch, capsys):
    old = dict(entries={}, list=80, instructions=10, limit=100, total=90, headroom=10)
    new = dict(entries={"candidate": 19}, list=110, instructions=10, limit=120,
               total=120, headroom=0)
    monkeypatch.setattr(checks, "discovery", lambda _: (20, [old, old], [new, new]))
    assert checks.report_tool_listing_cost(dict(baseline="abc1234", tools=["candidate"])) == 1
    output = capsys.readouterr().out
    assert "modern | candidate | new | 19 | -1" in output
    assert "legacy | checkout | 110 | 10 | 120 | 120 | 0" in output
    assert "Review required" in output


GENERATED = ('window.PLOTLYENV=window.PLOTLYENV || {}; '
             'if (document.getElementById("od")) { Plotly.newPlot( "od", '
             '[{"x":[168.3,219.1]}], {"title":{"text":"a // b"}}, {"responsive": true} ) };')


@pytest.mark.parametrize("script,finding", [
    (GENERATED, "within tolerance"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1]}], {});', "within tolerance"),
    # Review round 2: a comment held the reference value; the active call used single quotes.
    ('// Plotly.newPlot("od", [{"x":[168.3,219.1]}], {});\n'
     "Plotly.newPlot('od', [{\"x\":[168.3,273.1]}], {});", "not one literal Plotly"),
    ('// Plotly.newPlot("od", [{"x":[168.3,219.1]}], {});', "not one literal Plotly"),
    ('/* Plotly.newPlot("od", [{"x":[168.3,219.1]}], {}); */', "not one literal Plotly"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1]}], {}); // note', "not one literal Plotly"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1]}], {});\n'
     'Plotly.newPlot("od", [{"x":[168.3,273.1]}], {});', "not one literal Plotly"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1]}], {});\ndata[0].x[1] = 273.1;',
     "not one literal Plotly"),
    ('Plotly.newPlot("od", traces, {});', "Expecting value"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1]}]);', "not one literal Plotly"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1]}], {}, {}, {});', "not one literal Plotly"),
    (GENERATED.replace('getElementById("od")', 'getElementById("other")'),
     "not one literal Plotly"),
    ('Plotly.newPlot("od", [{"x":[168.3,NaN]}], {});', "expected a single decimal number"),
    ('Plotly.newPlot("od", [{"x":[168.3,null]}], {});', "expected a number"),
    ('Plotly.newPlot("od", [{"x":[168.3,true]}], {});', "expected a number"),
    ('Plotly.newPlot("od", [{"x":[168.3,219.1e', "Expecting"),
    ('Plotly.newPlot("od", [{"x":[168.3,"219.1"]}], {});', "expected a number"),
    ('Plotly.newPlot("od", [{"x":[168.3]}], {});', "missing field /0/x/1"),
])
def test_chart_needs_one_literal_plotly_call(script, finding, tmp_path, monkeypatch):
    """Only Plotly's generated single call is read; anything needing JS execution is review."""
    monkeypatch.chdir(tmp_path)
    Path("page.html").write_text(f'<div id="od"></div><script id="s">{script}</script>')
    result = Path("pipe.json")
    result.write_text('{"outside_diameter_mm": 219.1}')
    path = Path("checks.yaml")
    path.write_text(json.dumps({"checks": [dict(
        name="NPS 8 OD", page="page.html", selector="#s", chart="/0/x/1", unit="mm",
        tolerance=0, result=dict(file="pipe.json", field="/outside_diameter_mm", unit="mm",
                                 sha256=hashlib.sha256(result.read_bytes()).hexdigest()))]}))
    report = invoke("compare_demo_results", path)
    assert finding in report.stdout, report.stdout + report.stderr
    assert report.returncode == (0 if finding == "within tolerance" else 1)
    if finding == "within tolerance":
        assert "NPS 8 OD | mm | 219.1 | 219.1 | 0.0 | 0 | within tolerance" in report.stdout
