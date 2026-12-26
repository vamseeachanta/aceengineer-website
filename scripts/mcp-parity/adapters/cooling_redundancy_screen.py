"""Parity adapter for the `cooling_redundancy_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def _failure_data(item):
    """digitalmodel TM 5-698-5 row -> the tool's failure_data (the locator names the manual, as the tool writes it)."""
    from digitalmodel.thermal.cooling_reliability_data import tm5_698_5_unit

    row = tm5_698_5_unit(item)
    return {"item": row["item"], "name": row["name"], "mtbf_h": row["mtbf_h"], "mttr_h": row["mttr_h"],
            "locator": f"TM 5-698-5 (22 July 2006), {row['locator']}"}


def _subsystem(s):
    """Tool subsystem -> digitalmodel subsystem; k_of_n becomes the {"n", "k"} mapping; a TM 5-698-5 item gives MTBF and MTTR."""
    out = {k: v for k, v in s.items() if k not in ("configuration", "n_units", "k_units", "failure_data_item")}
    if "failure_data_item" in s:
        data = _failure_data(s["failure_data_item"])
        out["mtbf_h"], out["mttr_h"] = data["mtbf_h"], data["mttr_h"]
    if s["configuration"] == "k_of_n":
        out["configuration"] = {"n": s["n_units"], **({"k": s["k_units"]} if "k_units" in s else {})}
    else:
        out["configuration"] = s["configuration"]
    return out


def cooling_redundancy_screen(a):
    from digitalmodel.thermal.cooling_redundancy import cooling_redundancy_screen as engine

    args = {k: v for k, v in a.items() if k != "subsystems"}
    r = engine(subsystems=[_subsystem(s) for s in a["subsystems"]], **args)
    for tool_sub, row in zip(a["subsystems"], r["subsystems"]):
        if "failure_data_item" in tool_sub:
            row["failure_data"] = _failure_data(tool_sub["failure_data_item"])
    # Warnings and references are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "references")}
