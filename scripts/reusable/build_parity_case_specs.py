"""Expand one MCP parity manifest into scripts/mcp-parity/cases/<tool>.json.

Supply tool, ported_from, tolerance_groups, outputs and cases. Each output
path (e.g. rows[].load) names one group with rel, abs and basis. Closure
outputs handled by scripts/mcp-parity/tolerances.js may supply basis alone.
Optional known_drift records an issue, affected outputs and an optional basis.
Cases are {"label": ..., "arguments": {...}} or {"golden": "fixture label"}
with an optional replacement label. Only arguments come from golden cases.
The separate MCP parity generator computes expected values.

Example:
  python scripts/reusable/build_parity_case_specs.py tests/python/fixtures/build_parity_case_specs/line_pressure_drop.json --dry
"""

import argparse
import json
import math
import re
import tempfile
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
# residualTolerances in scripts/mcp-parity/tolerances.js sets these limits per case.
CLOSURE_OUTPUTS = {
    "lateral_pile_response": {"residual_kn", "force_balance_kn", "moment_balance_kn_m"},
    "stress_joint_profile": {"residual_deg"},
}


def unique_object(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"duplicate JSON key {key!r}")
        obj[key] = value
    return obj


def finite_float(token):
    value = float(token)
    if not math.isfinite(value) or (value == 0 and Decimal(token) != 0):
        raise ValueError(f"number out of range: {token}")
    return value


def read_json(path):
    if not path.is_file():
        raise ValueError(f"missing or invalid file: {path}")
    try:
        return json.loads(
            path.read_text(encoding="utf-8"),
            object_pairs_hook=unique_object,
            parse_float=finite_float,
            parse_constant=finite_float,
        )
    except ValueError as error:
        raise ValueError(f"{path}: {error}") from error


def require(value, kind, field):
    if not isinstance(value, kind) or not value or (kind is str and not value.strip()):
        raise ValueError(f"{field} must be a nonempty {kind.__name__}")
    return value


def expand_outputs(manifest):
    groups = require(manifest.get("tolerance_groups"), dict, "tolerance_groups")
    for name, group in groups.items():
        require(name, str, "group name")
        if not isinstance(group, dict) or group.keys() not in ({"basis"}, {"rel", "abs", "basis"}):
            raise ValueError(f"group {name!r} needs basis and either both rel and abs or neither")
        require(group["basis"], str, f"{name}.basis")
        for key in group.keys() - {"basis"}:
            value = group[key]
            if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
                raise ValueError(f"{name}.{key} must be a finite nonnegative number")

    outputs = {}
    for path, name in require(manifest.get("outputs"), dict, "outputs").items():
        if not re.fullmatch(r"\w+(?:\[\]|\.\w+)*", path):
            raise ValueError(f"invalid output path {path!r}, use [] for array indices")
        if not isinstance(name, str) or name not in groups:
            raise ValueError(f"unmapped output {path!r}: unknown tolerance group {name!r}")
        if "rel" not in groups[name] and path not in CLOSURE_OUTPUTS.get(manifest["tool"], ()):
            raise ValueError(f"output {path!r} needs explicit rel and abs")
        outputs[path] = groups[name]
    return outputs


def golden_cases(tool):
    fixture = read_json(ROOT / "tests/js/fixtures/mcp-golden" / f"{tool}.json")
    if not isinstance(fixture, dict) or fixture.get("tool") != tool:
        raise ValueError(f"golden fixture must name tool {tool!r}")
    by_label = {}
    for case in require(fixture.get("cases"), list, "golden cases"):
        require(case, dict, "golden case")
        label = require(case.get("label"), str, "golden label")
        if label in by_label:
            raise ValueError(f"duplicate golden case label {label!r}")
        by_label[label] = case
    return by_label


def expand_cases(tool, cases):
    golden = None
    expanded = {}
    for index, case in enumerate(require(cases, list, "cases")):
        require(case, dict, f"cases[{index}]")
        if case.keys() in ({"golden"}, {"golden", "label"}):
            ref = require(case["golden"], str, "golden reference")
            if golden is None:
                golden = golden_cases(tool)
            if ref not in golden:
                raise ValueError(f"unknown golden case {ref!r} for {tool}")
            source = golden[ref]
            if "refused" in source or "outcome" not in source or source.get("tool", tool) != tool:
                raise ValueError(f"expected a successful golden case for {tool}: {ref!r}")
            label = case.get("label", ref)
        elif case.keys() == {"label", "arguments"}:
            source = case
            label = case["label"]
        else:
            raise ValueError(f"cases[{index}] needs a golden reference or label and arguments")
        require(label, str, f"cases[{index}].label")
        if label in expanded:
            raise ValueError(f"duplicate case label {label!r}")
        expanded[label] = require(source.get("arguments"), dict, f"{label!r} arguments")
    return [{"label": label, "arguments": args} for label, args in expanded.items()]


def build_spec(manifest):
    require(manifest, dict, "manifest")
    extra = manifest.keys() - {
        "tool", "ported_from", "not_compared", "known_drift", "tolerance_groups", "outputs", "cases"
    }
    if extra:
        raise ValueError(f"unknown manifest fields: {sorted(extra)}")
    tool = require(manifest.get("tool"), str, "tool")
    if not re.fullmatch(r"[a-z][a-z0-9_]*", tool):
        raise ValueError(f"invalid tool name {tool!r}")
    ports = require(manifest.get("ported_from"), list, "ported_from")
    for port in ports:
        require(port, str, "ported_from entry")
    spec = {"tool": tool, "ported_from": ports, "outputs": expand_outputs(manifest)}
    if "not_compared" in manifest:
        spec["not_compared"] = require(manifest["not_compared"], str, "not_compared")
    if "known_drift" in manifest:
        drift = require(manifest["known_drift"], dict, "known_drift")
        require(drift.get("issue"), str, "known_drift.issue")
        for path in require(drift.get("outputs"), list, "known_drift.outputs"):
            if not isinstance(path, str) or path not in spec["outputs"]:
                raise ValueError(f"known_drift.outputs names unknown output {path!r}")
        if "basis" in drift:
            require(drift["basis"], str, "known_drift.basis")
        spec["known_drift"] = drift
    spec["cases"] = expand_cases(tool, manifest.get("cases"))
    return spec


def comparable_json(data):
    # Ignore formatting and 1 vs 1.0 in shared inputs, but keep true distinct from 1.
    def number(token):
        return (Decimal(token),)

    return json.loads(data, parse_int=number, parse_float=number, object_pairs_hook=unique_object)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("manifest", type=Path, help="per-tool JSON manifest")
    parser.add_argument("--dry", action="store_true", help="validate and report without writing")
    args = parser.parse_args()
    try:
        spec = build_spec(read_json(args.manifest))
        data = (json.dumps(spec, indent=1, ensure_ascii=False, allow_nan=False) + "\n").encode()
        target = ROOT / "scripts/mcp-parity/cases" / f"{spec['tool']}.json"
        if (
            target.resolve() != target
            or target == args.manifest.resolve()
            or (target.exists() and not target.is_file())
        ):
            raise ValueError(f"unsafe output path: {target}")
        if target.is_file() and comparable_json(target.read_bytes()) == comparable_json(data):
            action = "unchanged"
        elif args.dry:
            action = "would write"
        else:
            target.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=target.parent) as temp:
                staged = Path(temp) / target.name
                staged.write_bytes(data)
                staged.replace(target)
            action = "wrote"
        print(f"{action} {target.relative_to(ROOT)} ({len(spec['cases'])} cases, {len(spec['outputs'])} outputs)")
    except (ValueError, OSError, OverflowError, RecursionError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
