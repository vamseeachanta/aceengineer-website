"""Parity adapter for the `chilled_water_plant_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def _leg(r):
    # The gap is text the tool writes; every other key is the Node result key.
    return None if r is None else {k: v for k, v in r.items() if k != "gap"}


def chilled_water_plant_screen(a):
    from digitalmodel.thermal.chilled_water_plant import chilled_water_plant_screen as engine

    args = {k: v for k, v in a.items() if k != "branch_flow_fraction"}
    if "branch" in args:
        # Rename only: the tool takes the branch share beside the branch, digitalmodel inside it.
        args["branch"] = {**args["branch"], "flow_fraction": a["branch_flow_fraction"]}
    r = engine(**args)
    out = {k: v for k, v in r.items() if k not in ("tool", "warnings", "references")}
    out["water"] = {k: v for k, v in r["water"].items() if k != "source"}
    out["main"], out["branch"] = _leg(r["main"]), _leg(r["branch"])
    out["pump_power"] = {k: v for k, v in r["pump_power"].items() if k != "gap"}
    return out
