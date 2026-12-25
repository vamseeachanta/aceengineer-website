"""Print the two audit tables, or use --inputs to inspect the public test cases."""

import argparse
import inspect
import json
import math
import subprocess
from pathlib import Path

import marine
import pipelines
import records
import series
import structures

HERE = Path(__file__).resolve().parent
MODULES = (marine, pipelines, structures, series, records)
LABELS = {
    "values.6.our_value": "Reference plate thickness (mm)",
    "values.7.our_value": "Anode capacity (Ah/kg)",
    "values.0.our_value": "Safety class factor",
    "lcoe_usd_per_mwh": "LCOE per unit capital",
}


def methods():
    by_tool = {}
    for module in MODULES:
        for name, fn in inspect.getmembers(module, inspect.isgeneratorfunction):
            if name in by_tool:
                raise ValueError(f"Duplicate method for {name}")
            by_tool[name] = fn
    return dict(sorted(by_tool.items()))


def collect(by_tool):
    jobs = []
    for name, method in by_tool.items():
        cases = list(method())
        if len(cases) != 5 or len({json.dumps(a, sort_keys=True) for a, _ in cases}) != 5:
            raise ValueError(f"{name} needs five different inputs")
        for i, (args, expected) in enumerate(cases, 1):
            if not expected:
                raise ValueError(f"No independent quantity for {name} case {i}")
            jobs.append((name, i, args, expected))
    return jobs


def read(result, key):
    for part in key.split("."):
        result = result[int(part) if part.isdigit() else part]
    if type(result) not in (int, float) or not math.isfinite(result):
        raise ValueError(f"{key} is not a finite number")
    return result


def compare(jobs, response):
    # The audit covers the 42 tools of 20 December 2026. Tools added later are not audited here.
    missing = {job[0] for job in jobs} - set(response["tools"])
    if missing:
        raise ValueError(f"Audited tools missing from the server: {sorted(missing)}")
    failures = []
    for (tool, i, _, expected), result in zip(jobs, response["results"], strict=True):
        if "error" in result:
            raise ValueError(f"{tool} case {i} refused. {result['error']}")
        for key, value in expected.items():
            actual = read(result, key)
            if not math.isfinite(value):
                raise ValueError(f"Non-finite reference for {tool} case {i}, {key}")
            delta = actual - value
            pct = 100 * delta / abs(value) if value else None
            if abs(delta) > (0.001 * abs(value) if value else 1e-10):
                failures.append(f"{tool} case {i}, {key}")
            percent = f"{pct:.6g}" if pct is not None else "not established"
            label = LABELS.get(key, key)
            print(f"| {tool} | {i} | {label} | {value:z.12g} | {actual:z.12g} | {delta:z.6g} | {percent} |")
    if failures:
        raise SystemExit("Investigate " + ", ".join(failures))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", action="store_true")
    args = parser.parse_args()
    by_tool = methods()
    jobs = collect(by_tool)
    inputs = json.dumps([{"name": n, "case": i, "args": a} for n, i, a, _ in jobs], allow_nan=False)
    if args.inputs:
        print(inputs)
        return
    # Never supply expected values to the measurement process.
    reply = subprocess.run(
        ["node", HERE / "measure.js"], input=inputs, stdout=subprocess.PIPE, text=True, check=True
    )
    print("## Methods and limits\n")
    print("| Calculation and inputs | Basis and case 5 limit |")
    print("|---|---|")
    for name, fn in by_tool.items():
        link = f"../../scripts/mcp-recalculation/{fn.__module__}.py#L{fn.__code__.co_firstlineno}"
        print(f"| [{name}]({link}) | {fn.__doc__} |")
    print("\n## Recalculation by quantity\n")
    print("| Tool | Case | Quantity | Independent | Tool value | Difference | Difference (%) |")
    print("|---|---:|---|---:|---:|---:|---:|")
    compare(jobs, json.loads(reply.stdout))


if __name__ == "__main__":
    main()
