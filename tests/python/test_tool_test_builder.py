"""Exercise the CLI on copies. Never regenerate the checked-in test data."""
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "scripts/reusable/tool_test_builder.py"
MODULES = Path("tests/js/mcp-tools")
PARITY = Path("tests/parity/mcp-parity")
GOLDEN = Path("tests/js/fixtures/mcp-golden")
QUESTIONS = Path("tests/mcp-acceptance/questions")
SCHEMA = "generate_schema_refusal_tests"
CASES = "build_independent_golden_cases"
KEYS = "build_acceptance_answer_keys"
COOLING = "cooling_redundancy_screen"
GRID = "microgrid_load_step_screen"


def run(root, *args, error=None):
    result = subprocess.run([sys.executable, SCRIPT, *args], cwd=root, capture_output=True, text=True)
    if error:
        assert result.returncode != 0
        assert error in result.stderr and "Traceback" not in result.stderr, result.stderr
    else:
        assert result.returncode == 0, result.stderr
    return result.stdout


def build_twice(root, target, *args):
    before = target.read_bytes() if target.exists() else None
    assert "would write" in run(root, *args, "--dry")
    assert (target.read_bytes() if target.exists() else None) == before
    run(root, *args)
    first = target.read_bytes()
    assert "unchanged" in run(root, *args)
    assert target.read_bytes() == first
    return first


def load(path):
    return json.loads(path.read_text())


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data))


def spec(root, source, **selection):
    review = root / "review.json"
    save(review, {"tool": source.stem, "reviewed": True,
                  "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest(), **selection})
    return review


@pytest.mark.parametrize("name", [GRID, COOLING])
def test_generated_mutations_refuse_and_keep_authored_cases(tmp_path, name):
    shutil.copytree(ROOT / "mcp-server", tmp_path / "mcp-server")
    module = tmp_path / MODULES / f"{name}.js"
    module.parent.mkdir(parents=True)
    original = (ROOT / MODULES / module.name).read_bytes()
    module.write_bytes(original)
    slug = name.replace("_", "-")
    generated = build_twice(tmp_path, module, SCHEMA, slug)
    assert generated.startswith(original)
    assert all(label in generated[len(original):] for label in
               (b"missing ", b"wrong type ", b"unknown ", b"maximum ", b"exclusiveMinimum "))
    if name == COOLING:
        assert b"missing subsystems.0.name" in generated
    else:
        assert b"limitCases" in original and b"unitSlips" in original
    # Exercise the actual exports and raw overflow syntax used by the shared Jest tables.
    subprocess.run(["node", "-e", r"""
const assert = require('node:assert/strict');
const {calculate} = require('./mcp-server/server');
const tool = require('./mcp-server/tools/' + process.argv[1]);
const cases = require(process.argv[2]);
function refusal(args) {
  const {result} = calculate({ name: tool.name, arguments: args }, {});
  assert.ok(result.isError);
  return result.content[0].text;
}
const start = cases.badInputs.findIndex(([label]) => label === 'unknown unknown_field');
assert.ok(start > 0);
for (const [label, mutate, pattern] of cases.badInputs.slice(start)) {
  const args = structuredClone(tool.example);
  mutate(args);
  assert.match(refusal(args), pattern, label);
}
const fields = Object.entries(tool.inputSchema.properties).filter(([, s]) => s.type === 'number');
assert.deepEqual(new Set(cases.overflowFields), new Set(fields.map(([k]) => k)));
for (const field of cases.overflowFields) {
  const args = {...tool.example, [field]: JSON.parse('1e400')};
  assert.ok(refusal(args).includes(field + ': must be a finite number'));
}
""", slug, module], cwd=ROOT, check=True)
    module.write_bytes(generated.replace(b"wrong type", b"hand edited"))
    run(tmp_path, SCHEMA, slug, error="generated block changed")


def template(value):
    if isinstance(value, dict):
        return {k: template(v) for k, v in value.items()}
    if isinstance(value, list):
        return [template(v) for v in value]
    return None if value is None else "$"


@pytest.mark.parametrize("name,decimals", [(GRID, [1, 1, 2]), (COOLING, [6, 2, 6])])
def test_parity_to_golden_to_questions(tmp_path, name, decimals):
    filename = f"{name}.json"
    source = tmp_path / PARITY / filename
    source.parent.mkdir(parents=True)
    shutil.copyfile(ROOT / PARITY / filename, source)
    parity = load(source)
    # Only the structure and prose enter the review. Compare the entire outcome afterwards.
    existing = load(ROOT / GOLDEN / filename)["cases"]
    case, refusal = existing[0], existing[-1]
    selection = {"label": case["label"], "warnings": case["outcome"]["warnings"],
                 "references": case["outcome"]["references"],
                 "result": template(case["outcome"]["result"])}
    review = spec(tmp_path, source, cases=[selection, refusal])
    golden = tmp_path / GOLDEN / filename
    doc = json.loads(build_twice(tmp_path, golden, CASES, review))
    assert doc["cases"] == [case, refusal]
    assert parity["digitalmodel"]["commit"] in doc["review_basis"]

    question, = load(ROOT / QUESTIONS / filename)
    rules = [{"path": re.sub(r"\.(\d+)", r"[\1]", n["source"].split(".result.")[1]),
              "tolerance": n["tolerance"], "decimals": places}
             for n, places in zip(question["numbers"], decimals, strict=True)]
    row = {"case": case["label"], "question": question["question"], "numbers": rules,
           "warning": question["warning"]}
    review = spec(tmp_path, golden, questions=[row, {**row, "question": "Repeat the check."}])
    target = tmp_path / QUESTIONS / filename
    first, second = json.loads(build_twice(tmp_path, target, KEYS, review))
    assert first == question
    assert second["id"] == f"{name}-2"
    save(target, [{"hand_written": True}])
    run(tmp_path, KEYS, review, error="refusing to replace")
    assert load(target) == [{"hand_written": True}]


def test_reject_unsafe_or_missing_inputs(tmp_path):
    run(tmp_path, SCHEMA, "../other", error="slug")
    run(tmp_path, SCHEMA, "absent", error="missing")
    run(tmp_path, CASES, "absent.json", error="missing")
    review = tmp_path / "review.json"
    review.write_text('{"reviewed":false,"reviewed":true}')
    run(tmp_path, CASES, review, error="duplicate key")
    assert not (tmp_path / "tests").exists()


def test_no_guessing_or_automatic_approval(tmp_path):
    source = tmp_path / PARITY / f"{GRID}.json"
    data = load(ROOT / PARITY / source.name)
    case = data["cases"][0]
    row = {"label": case["label"], "result": dict.fromkeys(case["expected"], "$"), "warnings": [], "references": []}
    save(source, data)
    review = spec(tmp_path, source, cases=[row])
    run(tmp_path, CASES, review, error="unexpected null")
    save(review, {**load(review), "reviewed": False})
    run(tmp_path, CASES, review, error="requires review")
    spec(tmp_path, source, cases=[{**row, "waiver": True}])
    run(tmp_path, CASES, review, error="unexpected fields")
    row["result"] = template(case["expected"])
    del case["expected"]["frequency_nadir_hz"]
    save(source, data)
    run(tmp_path, CASES, review, error="differs from reviewed")
    spec(tmp_path, source, cases=[row])
    run(tmp_path, CASES, review, error="missing parity value")
    data["digitalmodel"]["commit_is_origin_main"] = False
    save(source, data)
    spec(tmp_path, source, cases=[row])
    run(tmp_path, CASES, review, error="unverified")
    assert not (tmp_path / GOLDEN).exists()


@pytest.mark.parametrize("change,reason", [
    ({"path": "missing"}, "missing result path"),
    ({"path": "nadir_within_limit"}, "finite number"),
    ({"tolerance": -1}, "outside tolerance"),
    ({"decimals": 0}, "outside tolerance"),
    ({"value": 0}, "unexpected fields"),
])
def test_invalid_answer_key(tmp_path, change, reason):
    source = tmp_path / GOLDEN / f"{GRID}.json"
    data = load(ROOT / GOLDEN / source.name)
    save(source, data)
    rule = {"path": "frequency_nadir_hz", "decimals": None, "tolerance": 0, **change}
    row = {"case": data["cases"][0]["label"], "question": "Give the nadir.",
           "numbers": [rule], "warning": ["RoCoF"]}
    review = spec(tmp_path, source, questions=[row])
    run(tmp_path, KEYS, review, error=reason)
    assert not (tmp_path / QUESTIONS).exists()


def test_new_module_and_bad_example(tmp_path):
    shutil.copytree(ROOT / "mcp-server", tmp_path / "mcp-server")
    module = tmp_path / MODULES / f"{GRID}.js"
    slug = GRID.replace("_", "-")
    build_twice(tmp_path, module, SCHEMA, slug)
    source = tmp_path / "mcp-server/tools" / f"{slug}.js"
    source.write_text(source.read_text() + "\nmodule.exports.example = {};\n")
    run(tmp_path, SCHEMA, slug, error="invalid example")


def test_reject_numbers_in_template_and_mismatched_warnings(tmp_path):
    source = tmp_path / PARITY / f"{GRID}.json"
    data = load(ROOT / PARITY / source.name)
    save(source, data)
    case = data["cases"][0]
    row = {"label": case["label"], "result": case["expected"], "warnings": [], "references": []}
    review = spec(tmp_path, source, cases=[row])
    run(tmp_path, CASES, review, error="literal result")
    source = tmp_path / GOLDEN / source.name
    data = load(ROOT / GOLDEN / source.name)
    save(source, data)
    rule = {"path": "frequency_nadir_hz", "decimals": None, "tolerance": 0}
    question = {"case": data["cases"][0]["label"], "question": "Give the nadir.",
                "numbers": [rule], "warning": ["unrelated warning"]}
    review = spec(tmp_path, source, questions=[question])
    run(tmp_path, KEYS, review, error="invalid warning match")
    assert not (tmp_path / QUESTIONS).exists()


@pytest.mark.parametrize("invalid", ["NaN", "1e400", "1e-400", "9007199254740993"])
def test_unsafe_json_numbers(tmp_path, invalid):
    review = tmp_path / "review.json"
    review.write_text('{"number":' + invalid + '}')
    run(tmp_path, CASES, review, error="finite number" if invalid in ("NaN", "1e400") else "binary64")


# Follow-up to #698 (after-merge read). Import the module for the direct checks.
sys.path.insert(0, str(SCRIPT.parent))
import tool_test_builder as builder  # noqa: E402


def scorer_unit_keys():
    out = subprocess.run(["node", "-e", "process.stdout.write(JSON.stringify(Object.keys("
                          "require(process.argv[1]).units)))", str(ROOT / "tests/mcp-acceptance/score.js")],
                         cwd=ROOT, capture_output=True, text=True, check=True).stdout
    return json.loads(out)


def nadir_review(tmp_path, **rule):
    source = tmp_path / GOLDEN / f"{GRID}.json"
    data = load(ROOT / GOLDEN / source.name)
    save(source, data)
    row = {"case": data["cases"][0]["label"], "question": "Give the nadir.", "warning": ["RoCoF"],
           "numbers": [{"path": "frequency_nadir_hz", "decimals": 2, "tolerance": 0.001, **rule}]}
    return spec(tmp_path, source, questions=[row])


# Review point 1: "Hz" is not in score.js's unit table, so scoring 59.61 Hz crashed at
# units[n.unit].test. Inherited keys such as toString crash the same way.
@pytest.mark.parametrize("unit", ["Hz", "toString", "constructor", "__proto__", "", " %", "% "])
def test_reject_units_the_scorer_cannot_read(tmp_path, unit):
    review = nadir_review(tmp_path, unit=unit)
    run(tmp_path, KEYS, review, error="unit")
    assert not (tmp_path / QUESTIONS).exists()


@pytest.mark.parametrize("unit", [True, None, 1, 59.61, ["%"], {"unit": "%"}])
def test_reject_unit_values_that_are_not_text(tmp_path, unit):
    run(tmp_path, KEYS, nadir_review(tmp_path, unit=unit), error="text")
    assert not (tmp_path / QUESTIONS).exists()


def test_every_scorer_unit_is_accepted_and_scored(tmp_path):
    keys = scorer_unit_keys()
    assert "Hz" not in keys and "s" in keys
    assert builder.scorer_units() == frozenset(keys)
    run(tmp_path, KEYS, nadir_review(tmp_path, unit="s"))
    entry, = load(tmp_path / QUESTIONS / f"{GRID}.json")
    # The reviewer's numbers: nadir 59.6104691822 Hz rounds to 59.61, |59.61 - 59.6104691822|
    # = 0.000469 <= 0.001.
    assert entry["numbers"] == [{"source": f"{GRID}.result.frequency_nadir_hz", "value": 59.61,
                                 "unit": "s", "tolerance": 0.001}]
    # Score the generated key exactly as tests/js/mcp-acceptance.test.js does. No TypeError.
    subprocess.run(["node", "-e", r"""
const assert = require('node:assert/strict');
const questions = require('./tests/mcp-acceptance/questions.js');
const entry = JSON.parse(require('node:fs').readFileSync(process.argv[1], 'utf8'))[0];
const real = questions.loadQuestions;
questions.loadQuestions = () => [...real(), {...entry, id: 'builder-check'}];
const { score } = require('./tests/mcp-acceptance/score.js');
const result = score({ id: 'builder-check', client: 'c', model: 'm', calls: [],
                       final: '59.61 s\nRoCoF warning' });
assert.equal(result.rightNumbers, true);
assert.equal(result.unitStated, true);
""", str(tmp_path / QUESTIONS / f"{GRID}.json")], cwd=ROOT, check=True)


# Review point 2: a second writer that lands between the builder's check and its
# replacement was silently overwritten. Inject that writer at the same point.
def race(monkeypatch, tmp_path, target, competitor):
    monkeypatch.chdir(tmp_path)
    original = Path.mkdir
    fired = []

    def mkdir(self, *args, **kwargs):
        original(self, *args, **kwargs)
        if self == target.parent and not fired:
            fired.append(True)
            target.write_bytes(competitor)

    monkeypatch.setattr(Path, "mkdir", mkdir)
    return fired


def test_concurrent_json_writer_is_not_overwritten(monkeypatch, tmp_path):
    target = GOLDEN / f"{GRID}.json"
    fired = race(monkeypatch, tmp_path, target, b'{"other": "case"}\n')
    with pytest.raises(ValueError, match="refusing to replace|changed while writing"):
        builder.write(target, '{"this": "case"}\n', False)
    assert fired and target.read_bytes() == b'{"other": "case"}\n'
    assert [p.name for p in target.parent.iterdir()] == [target.name]


def test_concurrent_identical_json_is_unchanged(monkeypatch, tmp_path, capsys):
    target = GOLDEN / f"{GRID}.json"
    race(monkeypatch, tmp_path, target, b'{"same": 1}\n')
    builder.write(target, '{"same": 1}\n', False)
    assert "unchanged" in capsys.readouterr().out
    assert [p.name for p in target.parent.iterdir()] == [target.name]


def test_concurrent_authored_js_change_is_kept(monkeypatch, tmp_path):
    target = MODULES / f"{GRID}.js"
    (tmp_path / MODULES).mkdir(parents=True)
    (tmp_path / target).write_bytes(b"'use strict';\n")
    fired = race(monkeypatch, tmp_path, target, b"'use strict';\n// authored check\n")
    with pytest.raises(ValueError, match="refusing to replace"):
        builder.write(target, "'use strict';\n\n// generated\n", False)
    assert fired and target.read_bytes() == b"'use strict';\n// authored check\n"
    assert [p.name for p in target.parent.iterdir()] == [target.name]


def test_concurrent_authored_js_deletion_is_kept(monkeypatch, tmp_path):
    target = MODULES / f"{GRID}.js"
    (tmp_path / MODULES).mkdir(parents=True)
    shortened = b"'use strict';\n"
    original = shortened + b"module.exports.badInputs = [];\n"
    (tmp_path / target).write_bytes(original)
    fired = race(monkeypatch, tmp_path, target, shortened)
    with pytest.raises(ValueError, match="refusing to replace"):
        builder.write(target, original.decode() + builder.MARKER, False)
    assert fired and target.read_bytes() == shortened


def test_windows_append_reads_after_locking(monkeypatch, tmp_path, capsys):
    monkeypatch.chdir(tmp_path)
    target = Path(f"{GRID}.js")
    original = "'use strict';\n"
    target.write_bytes(original.encode())
    output = original + builder.MARKER + "\n"

    def locking(fd, mode, size):
        # The other builder finishes while this one waits for the lock.
        assert mode == msvcrt.LK_LOCK and size > 0
        target.write_bytes(output.encode())

    msvcrt = SimpleNamespace(locking=locking, LK_LOCK=1)
    monkeypatch.setitem(sys.modules, "msvcrt", msvcrt)
    monkeypatch.setattr(builder, "fcntl", None)
    builder.write(target, output, False)
    assert "unchanged" in capsys.readouterr().out
    assert target.read_bytes() == output.encode()


def test_two_real_writers_one_wins_and_one_refuses(tmp_path):
    # Two processes write different fixtures to the same new file at once.
    (tmp_path / GOLDEN).mkdir(parents=True)
    program = ("import sys; sys.path.insert(0, sys.argv[1]); import tool_test_builder as b; "
               "from pathlib import Path; b.write(Path(sys.argv[2]), sys.argv[3], False)")
    for attempt in range(5):
        target = GOLDEN / f"race{attempt}.json"
        procs = [subprocess.Popen([sys.executable, "-c", program, str(SCRIPT.parent), str(target),
                                   json.dumps({"writer": i}) + "\n"],
                                  cwd=tmp_path, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
                 for i in range(2)]
        codes = [p.wait(timeout=30) for p in procs]
        assert sorted(codes) == [0, 1], [p.stderr.read() for p in procs]
        winner = codes.index(0)
        assert load(tmp_path / target) == {"writer": winner}


# Accepted input domain of answer(name, result, rule) and write(target, content, dry).
class Masked:
    """Stand-in for numpy.ma.masked when NumPy is absent: not an int or float."""


BAD_VALUES = [True, False, None, float("nan"), float("inf"), 1 + 0j, "59.61", "",
              __import__("datetime").timedelta(seconds=1), __import__("datetime").datetime(2026, 1, 1),
              __import__("decimal").Decimal("1"), Masked()]


def numpy_values():
    np = pytest.importorskip("numpy")
    return [np.int64(1), np.float64(1.0), np.bool_(True), np.timedelta64(1, "s"),
            np.datetime64("2026-01-01"), np.complex128(1), np.ma.masked, np.float64("nan")]


GOOD_RULE = {"path": "frequency_nadir_hz", "decimals": 2, "tolerance": 0.001, "unit": "%"}
GOOD_RESULT = {"frequency_nadir_hz": 59.6104691822}


def test_answer_accepts_the_domain():
    assert builder.answer(GRID, GOOD_RESULT, GOOD_RULE) == {
        "source": f"{GRID}.result.frequency_nadir_hz", "value": 59.61, "unit": "%", "tolerance": 0.001}
    assert builder.answer(GRID, {"a": [1, 2, 3]}, {"path": "a[2]", "decimals": 0, "tolerance": 0})["value"] == 3


def refuse_everywhere(values):
    for value in values:
        for field in ("decimals", "tolerance", "unit", "path"):
            if field == "decimals" and value is None:  # None means no rounding.
                continue
            with pytest.raises(ValueError):
                builder.answer(GRID, GOOD_RESULT, {**GOOD_RULE, field: value})
        with pytest.raises(ValueError):
            builder.answer(GRID, {"frequency_nadir_hz": value}, GOOD_RULE)
        if value != "59.61":  # Any nonempty text is a valid name and content.
            with pytest.raises(ValueError):
                builder.answer(value, GOOD_RESULT, GOOD_RULE)
            with pytest.raises(ValueError):
                builder.write(Path("x.json"), value, True)
        with pytest.raises(ValueError):
            builder.answer(GRID, value, GOOD_RULE)
        with pytest.raises(ValueError):
            builder.answer(GRID, GOOD_RESULT, value)
        if type(value) is not bool:  # True and False are the two valid dry values.
            with pytest.raises(ValueError):
                builder.write(Path("x.json"), "{}\n", value)
        with pytest.raises(ValueError):
            builder.write(value, "{}\n", True)


def test_answer_and_write_refuse_unusual_values(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    refuse_everywhere(BAD_VALUES)
    for dry in (0, 1, 0.0, "true"):
        with pytest.raises(ValueError, match="dry"):
            builder.write(Path("x.json"), "{}\n", dry)
    assert not list(tmp_path.iterdir())


def test_answer_and_write_refuse_numpy_values(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    refuse_everywhere(numpy_values())
    assert not list(tmp_path.iterdir())


@pytest.mark.parametrize("missing", ["path", "decimals", "tolerance"])
def test_answer_refuses_a_missing_column(missing):
    rule = {k: v for k, v in GOOD_RULE.items() if k != missing}
    with pytest.raises(ValueError, match="missing fields"):
        builder.answer(GRID, GOOD_RESULT, rule)
    with pytest.raises(ValueError, match="missing result path"):
        builder.answer(GRID, {}, GOOD_RULE)
