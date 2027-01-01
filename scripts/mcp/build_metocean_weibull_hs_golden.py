"""Golden cases for metocean_weibull_hs (issue #912), never from the tool.

The exact maximum-likelihood fit is found by root-finding of the likelihood equations with scipy.optimize.brentq:
two parameters, the shape equation sum(h^k ln h)/sum(h^k) - 1/k - mean(ln h) = 0 and scale (mean h^k)^(1/k);
three parameters, the zero of the derivative of the profile log-likelihood with respect to the location, bracketed
below the smallest sample, starting from scipy.stats.weibull_min.fit. The samples are those of worldenergydata tests/fixtures/mcp/metocean_weibull_hs.json.
The script also prints the log-likelihood of scipy's own fit (the worldenergydata engine), which is lower.

Writes tests/js/fixtures/mcp-golden/metocean_weibull_hs.json:

    python3.12 scripts/mcp/build_metocean_weibull_hs_golden.py --worldenergydata ../worldenergydata
"""

from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
from scipy.optimize import brentq
from scipy.stats import weibull_min

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "tests" / "js" / "fixtures" / "mcp-golden" / "metocean_weibull_hs.json"
FIXTURE = "tests/fixtures/mcp/metocean_weibull_hs.json"
ENGINE_URL = (
    "https://github.com/vamseeachanta/worldenergydata/blob/main/packages/worldenergydata-metocean/"
    "src/worldenergydata/metocean/ndbc_analysis.py"
)
SCIPY_URL = "https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.weibull_min.html"
REFERENCES = [
    f"Engine: worldenergydata.metocean.ndbc_analysis.fit_weibull_hs and mcp_tool, {ENGINE_URL} (MIT)",
    f"Method: scipy.stats.weibull_min maximum-likelihood fit, {SCIPY_URL} (BSD-3-Clause)",
    "Data: caller-supplied samples; no data bundled.",
]


def fit2(y):
    y = np.asarray(y, float)
    ly = np.log(y)
    lmax = ly.max()

    def g(k):
        t = np.exp(k * (ly - lmax))
        return (t * ly).sum() / t.sum() - 1 / k - ly.mean()

    k = brentq(g, 1e-3, 50, xtol=1e-15, rtol=1e-15, maxiter=500)
    scale = float(np.exp(lmax + np.log(np.mean(np.exp(k * (ly - lmax)))) / k))
    return float(k), scale


def fit3(x):
    x = np.asarray(x, float)
    _k0, c0, _l0 = weibull_min.fit(x)

    def slope(c):
        y = x - c
        k, scale = fit2(y)
        return float(np.sum(-(k - 1) / y + (k / scale) * (y / scale) ** (k - 1)))

    span = x.max() - x.min()
    upper = x.min() - 1e-6 * span
    c = brentq(slope, min(c0, upper) - 0.2 * span, upper, xtol=1e-15, rtol=1e-15, maxiter=500)
    k, scale = fit2(x - c)
    return k, scale, float(c)


def loglik(x, k, scale, c):
    z = (np.asarray(x, float) - c) / scale
    return float(np.sum(np.log(k / scale) + (k - 1) * np.log(z) - z**k))


def outcome(args):
    x = args["hs_m"]
    n = len(x)
    if args["n_params"] == 2:
        (k, scale), c = fit2(x), 0
        sk, _sc, ss = weibull_min.fit(x, floc=0)
        scipy_ll = loglik(x, sk, ss, 0.0)
    else:
        k, scale, c = fit3(x)
        sk, sc, ss = weibull_min.fit(x)
        scipy_ll = loglik(x, sk, ss, sc)
    probs = args.get("exceedance_probabilities", [])
    ll = loglik(x, k, scale, c)
    print(f"n_params {args['n_params']}: log-likelihood {ll:.10f}, scipy fit {scipy_ll:.10f}, gain {ll - scipy_ll:.3e}")
    tail = [p for p in probs if p < 1 / n]
    warnings = []
    if tail:
        warnings.append(
            f"Probabilities below 1/n = {1 / n:.3g} ({', '.join(f'{p:g}' for p in tail)}) lie beyond the samples: "
            "their Hs is an extrapolation of the fitted tail."
        )
    return {
        "result": {
            "n_samples": n,
            "n_params": args["n_params"],
            "weibull_shape": k,
            "scale_m": scale,
            "location_m": c,
            "log_likelihood": ll,
            "hs_at_exceedance": [
                {"probability": p, "hs_m": float(c + scale * (-np.log(p)) ** (1 / k))} for p in probs
            ],
        },
        "warnings": warnings,
        "references": REFERENCES,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--worldenergydata", required=True, type=Path, help="worldenergydata checkout")
    repo = ap.parse_args(argv).worldenergydata.resolve()
    commit = subprocess.run(["git", "-C", str(repo), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    fixture = json.loads((repo / FIXTURE).read_text(encoding="utf-8"))
    two = fixture["cases"][0]["input"]
    three = fixture["cases"][1]["input"]
    example = {"hs_m": two["hs_m"][:30], "n_params": 2, "exceedance_probabilities": [0.5, 0.1, 0.01]}
    small = {**example, "exceedance_probabilities": [0.5]}
    cases = [
        {"label": "first 30 samples of the worldenergydata fixture, two parameters (the tool example)", "arguments": example},
        {"label": "worldenergydata fixture two_parameter_200_samples", "arguments": two},
        {"label": "worldenergydata fixture three_parameter_shifted", "arguments": three},
        {
            "label": "first 100 samples of the worldenergydata three_parameter_shifted fixture, three parameters",
            "arguments": {"hs_m": three["hs_m"][:100], "n_params": 3, "exceedance_probabilities": [0.5, 0.1]},
        },
    ]
    cases = [{**c, "outcome": outcome(c["arguments"])} for c in cases]
    cases += [
        {
            "label": "an Hs of 0 (worldenergydata refusal zero_hs_refused)",
            "arguments": {**small, "hs_m": small["hs_m"][:29] + [0]},
            "refused": "Input refused. hs_m.29: must be greater than 0 m, received 0 m. Enter a value greater than 0 and at most 100 m.",
        },
        {
            "label": "fewer than 30 samples (worldenergydata refusal too_few_samples_refused)",
            "arguments": {**small, "hs_m": small["hs_m"][:10]},
            "refused": "Input refused. hs_m: must have at least 30 items, received 10. Add items.",
        },
        {
            "label": "a probability of 1 (worldenergydata refusal probability_one_refused)",
            "arguments": {**small, "exceedance_probabilities": [1]},
            "refused": "Input refused. exceedance_probabilities.0: must be less than 1, received 1. Enter a value greater than 0 and less than 1.",
        },
    ]
    doc = {
        "tool": "metocean_weibull_hs",
        "review_basis": (
            "Expected values are not the tool's: scripts/mcp/build_metocean_weibull_hs_golden.py solves the Weibull "
            "likelihood equations with scipy.optimize.brentq (two parameters: the shape equation and the closed-form "
            "scale; three parameters: the zero of the profile log-likelihood slope in the location). Samples are those "
            f"of worldenergydata {FIXTURE} at {commit[:12]}. The worldenergydata engine (scipy.stats.weibull_min.fit, "
            "a Nelder-Mead search with xtol 1e-4) gives the same fit within 3e-5 relative with a lower log-likelihood: "
            "1.2e-7 lower for two parameters and 1.4e-7 lower for three on the 200-sample cases. "
            "The refusals are the worldenergydata fixture refusals, in this server's wording."
        ),
        "cases": cases,
    }
    OUT.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
