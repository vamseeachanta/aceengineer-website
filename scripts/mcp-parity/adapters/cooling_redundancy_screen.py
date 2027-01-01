"""Parity adapter for the `cooling_redundancy_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def _subsystem(s):
    """Tool subsystem -> digitalmodel subsystem; k_of_n becomes the {"n", "k"} mapping."""
    out = {k: v for k, v in s.items() if k not in ("configuration", "n_units", "k_units")}
    if s["configuration"] == "k_of_n":
        out["configuration"] = {"n": s["n_units"], **({"k": s["k_units"]} if "k_units" in s else {})}
    else:
        out["configuration"] = s["configuration"]
    return out


def cooling_redundancy_screen(a):
    from digitalmodel.thermal.cooling_redundancy import cooling_redundancy_screen as engine

    # The MCP caller confirms per-path times before the engine combines the two paths.
    args = {k: v for k, v in a.items() if k not in ("subsystems", "header_basis")}
    r = engine(subsystems=[_subsystem(s) for s in a["subsystems"]], **args)
    # The tool reports 2N spare capacity per train. Each train is the engine's N case.
    for subsystem in r["subsystems"]:
        comparison = subsystem["comparison"]
        train = next(row for row in comparison if row["configuration"] == "N")
        for row in [subsystem, *comparison]:
            if row["configuration"] == "2N":
                row["spare_capacity_kw"] = train["spare_capacity_kw"]
    # Warnings and references are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "references")}
