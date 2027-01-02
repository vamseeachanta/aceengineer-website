"""Exercise the CLI against isolated copies of real reviewed records."""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from scripts.reusable.worked_examples import GOLDEN, LOOKUPS, PAGES, QUESTIONS, ROOT

SCRIPT = Path("scripts/reusable/worked_examples.py")
RENDER = "render_mcp_worked_examples"
REFRESH = "refresh_lookup_examples"


def copy(root, path):
    (root / path).parent.mkdir(parents=True, exist_ok=True)
    return Path(shutil.copyfile(ROOT / path, root / path))


def run(root, *args, error=None):
    copy(root, SCRIPT)
    result = subprocess.run([sys.executable, SCRIPT, *args], cwd=root, text=True,
                            capture_output=True, timeout=45)
    if error:
        assert result.returncode != 0 and error in result.stderr, result.stderr
    else:
        assert result.returncode == 0, result.stderr
    return result.stdout


def stale_page(root, tool):
    page = copy(root, PAGES / f"{tool}.md")
    text = re.sub(r"^```json\n.*?^```$", "```json\n{}\n```", page.read_text(), flags=re.M | re.S)
    page.write_text(re.sub(r"^Warning: .+$", "Warning: stale", text, flags=re.M))
    return page


@pytest.mark.parametrize("tool", ["wave_number", "mattress_restraint_spacing"])
def test_first_success_preserves_authored_text(tmp_path, tool):
    fixture = copy(tmp_path, GOLDEN / f"{tool}.json")
    data = json.loads(fixture.read_text())
    cases = data["cases"]
    cases.insert(0, cases.pop(next(i for i, c in enumerate(cases) if "refused" in c)))
    fixture.write_text(json.dumps(data))
    page = stale_page(tmp_path, tool)
    stale = page.read_bytes()
    assert "Warning: stale" in run(tmp_path, RENDER, tool, "--dry")
    assert page.read_bytes() == stale
    run(tmp_path, RENDER, tool)
    rendered = page.read_text()
    blocks = re.findall(r"^```json\n(.*?)^```$", rendered, re.M | re.S)
    expected = cases[1]
    assert list(map(json.loads, blocks)) == [expected["arguments"], expected["outcome"]["result"]]
    assert re.findall(r"^Warning: (.+)$", rendered, re.M) == expected["outcome"]["warnings"]

    # Including the hand calculation before the mattress warning.
    def prose(text):
        return re.sub(r"^```json\n.*?^```$", "", text, flags=re.M | re.S)

    assert prose(rendered) == prose((ROOT / PAGES / page.name).read_text())
    assert run(tmp_path, RENDER, tool) == ""
    assert page.read_text() == rendered


def test_bad_batch_never_writes(tmp_path):
    fixture = copy(tmp_path, GOLDEN / "wave_number.json")
    page = stale_page(tmp_path, "wave_number")
    stale = page.read_bytes()
    run(tmp_path, RENDER, "wave_number", "../other", error="invalid tool name")
    run(tmp_path, RENDER, "wave_number", "missing", error="missing")
    data = json.loads(fixture.read_text())
    data["cases"][0]["outcome"]["warnings"] = ["first\nextra line"]
    fixture.write_text(json.dumps(data))
    run(tmp_path, RENDER, "wave_number", error="single-line")
    data["cases"] = [case for case in data["cases"] if "refused" in case]
    fixture.write_text(json.dumps(data))
    run(tmp_path, RENDER, "wave_number", error="no successful case")
    assert page.read_bytes() == stale


@pytest.fixture
def local(tmp_path, monkeypatch):
    # The isolated input files still need the real first-parent release history.
    git_dir = subprocess.check_output(["git", "rev-parse", "--absolute-git-dir"], cwd=ROOT, text=True).strip()
    monkeypatch.setenv("GIT_DIR", git_dir)
    monkeypatch.setenv("GIT_WORK_TREE", str(tmp_path))
    for folder in ("mcp-server", "tests/parity"):
        shutil.copytree(ROOT / folder, tmp_path / folder, ignore=shutil.ignore_patterns("deckhand_status.built.json"))
    for file in ("mcp-live-check.js", "mcp-parity/tolerances.js",
                 "mcp/build-catalogue.js", "mcp/build-deckhand-status.js", "mcp/deckhand-picture.js"):
        copy(tmp_path, Path("scripts") / file)
    copy(tmp_path, Path("tests/js/fixtures/find-tool-requests.json"))
    copy(tmp_path, Path("tests/js/fixtures/deckhand-status.js"))
    for tool in LOOKUPS:
        copy(tmp_path, GOLDEN / f"{tool}.json")
        copy(tmp_path, QUESTIONS / f"{tool}.json")
        stale_page(tmp_path, tool)
    return tmp_path


def test_replay_requires_exact_review_and_restores_both_lookups(local):
    reviewed = local / "reviewed.json"
    find = local / GOLDEN / "find_tool.json"
    status = local / GOLDEN / "deckhand_status.json"
    question = local / QUESTIONS / "deckhand_status.json"
    # The catalogue count and scores may move without a golden update.
    # Use the real no-match request to test writes without pinning any score.
    data = json.loads(find.read_text())
    no_match = next(c for c in data["cases"] if c.get("outcome", {}).get("result", {}).get("matches") == [])
    catalogue = json.loads((local / "mcp-server/catalogue.json").read_text())
    count = sum(t["name"] != "find_tool" for t in catalogue["tools"])
    data["cases"] = [no_match]
    no_match["outcome"]["result"]["catalogue_tools"] = -1
    find.write_text(json.dumps(data))

    tug = json.loads(status.read_text())
    live = tug["cases"][0]["outcome"]["result"]["counts"]["live"]
    questions = json.loads(question.read_text())
    row = questions[0]["numbers"][0]
    approvals = {
        "find_tool.cases.0.outcome.result.catalogue_tools": [-1, count],
        "deckhand_status.cases.0.outcome.result.counts.live.now": [-1, live["now"]],
        "deckhand_status.questions.0.numbers.0.example_value": [-1, row["example_value"]],
    }
    live["now"] = row["example_value"] = -1
    status.write_text(json.dumps(tug))
    question.write_text(json.dumps(questions))
    files = [local / folder / (tool + ext) for tool in LOOKUPS
             for folder, ext in [(GOLDEN, ".json"), (QUESTIONS, ".json"), (PAGES, ".md")]]
    stale = [file.read_bytes() for file in files]
    dry = run(local, REFRESH, "--dry")
    assert all(key in dry for key in approvals)
    run(local, REFRESH, error="need --reviewed")
    reviewed.write_text(json.dumps({**approvals, "waiver": True}))
    run(local, REFRESH, "--reviewed", reviewed, error="numeric [old, new] pairs")
    reviewed.write_text(json.dumps({key: [old, -2] for key, (old, _) in approvals.items()}))
    run(local, REFRESH, "--reviewed", reviewed, error="differ from reviewed")
    assert [file.read_bytes() for file in files] == stale
    reviewed.write_text(json.dumps(approvals))
    run(local, REFRESH, "--reviewed", reviewed)
    assert run(local, REFRESH, "--reviewed", reviewed) == ""
    no_match["outcome"]["result"]["catalogue_tools"] = count
    assert json.loads(find.read_text()) == data
    page = local / PAGES / "find_tool.md"
    blocks = re.findall(r"^```json\n(.*?)^```$", page.read_text(), re.M | re.S)
    assert json.loads(blocks[1]) == no_match["outcome"]["result"]
    assert no_match["outcome"]["warnings"][0] in page.read_text()
    for file in set(files) - {find, page}:
        assert file.read_bytes() == (ROOT / file.relative_to(local)).read_bytes()


def test_replay_cannot_rebaseline_ranking_or_parity(local):
    run(local, REFRESH, "wave_number", error="only find_tool and deckhand_status")
    find = local / GOLDEN / "find_tool.json"
    data = json.loads(find.read_text())
    matches = data["cases"][0]["outcome"]["result"]["matches"]
    matches[0]["score"] = -1
    find.write_text(json.dumps(data))
    assert "find_tool.cases.0.outcome.result.matches.0.score" in run(local, REFRESH, "find_tool", "--dry")
    matches.reverse()
    find.write_text(json.dumps(data))
    run(local, REFRESH, "find_tool", error="result.matches")
    assert json.loads(find.read_text()) == data
    # The live parity totals come from the parity fixtures: a built picture that differs fails the replay.
    built = local / "mcp-server/data/deckhand_status.built.json"
    picture = subprocess.check_output(["node", "-p", "JSON.stringify(require('./scripts/mcp/deckhand-picture').buildPicture())"],
                                      cwd=local, text=True)
    data = json.loads(picture)
    next(row for row in data["live"] if row[2])[2] += 1
    built.write_text(json.dumps(data))
    run(local, REFRESH, "deckhand_status", error="parity total")


def test_release_requires_every_recorded_date_and_row(local):
    command = ["node", "scripts/mcp/build-deckhand-status.js", "--check"]
    dates = local / "mcp-server/data/deckhand_live_dates.json"
    record = json.loads(dates.read_text())
    name = next(iter(record["dates"]))
    del record["dates"][name]
    dates.write_text(json.dumps(record))
    missing = subprocess.run(command, cwd=local, capture_output=True, text=True)
    assert missing.returncode != 0 and f"{name}: no date recorded" in missing.stderr
    run(local, REFRESH, "deckhand_status", "--dry", error=f"{name}: no date recorded")

    copy(local, dates.relative_to(local))
    built = local / "mcp-server/data/deckhand_status.built.json"
    subprocess.run(["node", "-e", "require('./scripts/mcp/deckhand-picture').writePicture()"],
                   cwd=local, check=True)
    picture = json.loads(built.read_text())
    picture["live"] = [row for row in picture["live"] if row[0] != name]
    built.write_text(json.dumps(picture))
    missing = subprocess.run(command, cwd=local, capture_output=True, text=True)
    assert missing.returncode != 0 and f"{name}: served but not in the picture" in missing.stderr
    run(local, REFRESH, "deckhand_status", "--dry", error=f"{name}: served but not in the picture")


@pytest.mark.parametrize("history", ["missing", "shallow"])
def test_replay_and_check_refuse_unverifiable_dates(local, monkeypatch, history):
    if history == "missing":
        monkeypatch.setenv("GIT_DIR", str(local / "missing-history"))
    else:
        boundary = local / "boundary"
        boundary.write_bytes(subprocess.check_output(["git", "rev-parse", "origin/main"], cwd=local))
        monkeypatch.setenv("GIT_SHALLOW_FILE", str(boundary))
        assert subprocess.check_output(["git", "rev-parse", "--is-shallow-repository"], cwd=local).strip() == b"true"
    path = local / "mcp-server/data/deckhand_live_dates.json"
    record = json.loads(path.read_text())
    record["dates"]["pipe_burst"] = "2026-01-01"
    path.write_text(json.dumps(record))
    command = ["node", "scripts/mcp/build-deckhand-status.js"]
    for flags in (["--check"], ["--check", "--strict"], ["--dates"]):
        result = subprocess.run([*command, *flags], cwd=local, text=True, capture_output=True)
        assert result.returncode and "origin/main" in result.stderr
    run(local, REFRESH, "deckhand_status", "--dry", error="origin/main")


def test_new_tool_branch_needs_no_shared_date_edit(local):
    command = ["node", "scripts/mcp/build-deckhand-status.js"]
    subprocess.run([*command, "--dates"], cwd=local, check=True)
    tool = local / "mcp-server/tools/new-tool.js"
    tool.write_text("module.exports = { ...require('./snapback-energy'), name: 'new_tool', "
                    "source: 'mcp-server/tools/new-tool.js' };\n")
    path = local / "mcp-server/data/deckhand_live_dates.json"
    before = path.read_bytes()
    subprocess.run(["node", "scripts/mcp/build-catalogue.js"], cwd=local, check=True)
    subprocess.run([*command, "--check"], cwd=local, check=True)
    assert "Numeric changes" not in run(local, REFRESH, "deckhand_status", "--dry")
    subprocess.run([*command, "--dates"], cwd=local, check=True)
    record = json.loads(path.read_text())
    assert "new_tool" not in record["dates"]
    assert path.read_bytes() == before
    record["dates"]["new_tool"] = record["dates_utc"][:10]
    path.write_text(json.dumps(record))
    run(local, REFRESH, "deckhand_status", "--dry", error="no addition")


def test_dates_command_refreshes_an_existing_picture_before_replay(local):
    command = ["node", "scripts/mcp/build-deckhand-status.js"]
    subprocess.run([*command, "--dates"], cwd=local, check=True)
    built = local / "mcp-server/data/deckhand_status.built.json"
    picture = json.loads(subprocess.check_output(
        ["node", "-p", "JSON.stringify(require('./scripts/mcp/deckhand-picture').buildPicture())"], cwd=local))
    built.write_text(json.dumps({**picture, "live_utc": "2026-12-31T16:37Z"}))
    stale = subprocess.run([*command, "--check"], cwd=local, capture_output=True, text=True)
    assert stale.returncode != 0 and "live_utc" in stale.stderr
    subprocess.run([*command, "--dates"], cwd=local, check=True)
    assert json.loads(built.read_text()) == picture
    subprocess.run([*command, "--check"], cwd=local, check=True)
    assert "Numeric changes" not in run(local, REFRESH, "deckhand_status", "--dry")


def test_find_tool_replays_the_benchmark_before_publishing(local):
    benchmark = local / "tests/js/fixtures/find-tool-requests.json"
    benchmark.write_text(json.dumps({"requests": [
        ["Burst pressure of a subsea pipeline", "pipe_burst"],
        ["Burst pressure of a subsea pipeline", "pipeline_wall_check"],
        ["bake a sourdough loaf", "pipe_burst"],
    ]}))
    dry = run(local, REFRESH, "find_tool", "--dry")
    assert "1/3 (hit@1 33.3 %)" in dry and "2/3 (hit@3 66.7 %)" in dry
    for invalid in [[], [[None, "pipe_burst"]], [["burst", True]], [["burst"]]]:
        benchmark.write_text(json.dumps({"requests": invalid}))
        run(local, REFRESH, "find_tool", "--dry", error="invalid discovery benchmark")


def test_lookup_arguments_reject_non_json_scalars():
    import datetime
    from scripts.reusable import worked_examples as examples

    np = pytest.importorskip("numpy")
    data = json.loads((ROOT / GOLDEN / "find_tool.json").read_text())
    questions = json.loads((ROOT / QUESTIONS / "find_tool.json").read_text())
    bad = [True, None, float("nan"), np.bool_(False), np.int32(1), np.uint64(2),
           np.ma.masked, np.ma.array([1], mask=[True])[0], np.timedelta64(1, "ns"),
           np.datetime64("2026-12-29"), datetime.datetime(2026, 12, 29), datetime.timedelta(days=1),
           1 + 2j, "bad\nname"]
    for value in bad:
        with pytest.raises(ValueError):
            examples.plan(value, False, {}, {})
        if type(value) is not bool:  # refresh is a CLI switch
            with pytest.raises(ValueError):
                examples.plan("find_tool", value, {}, {})
        with pytest.raises(ValueError):
            examples.plan("find_tool", False, value, {})
        with pytest.raises(ValueError):
            examples.plan("find_tool", False, {}, value)
        with pytest.raises(ValueError):
            examples.replay(value, data, questions)
        with pytest.raises(ValueError):
            examples.replay("find_tool", value, questions)
        with pytest.raises(ValueError):
            examples.replay("find_tool", data, value)
