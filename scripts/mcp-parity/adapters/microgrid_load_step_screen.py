"""Parity adapter for the `microgrid_load_step_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def microgrid_load_step_screen(a):
    from digitalmodel.power.generation_screens import microgrid_load_step_screen as engine

    r = engine(**a)
    # Until the requested nadir is checked, the engine sizes for reserve and RoCoF only.
    if "nadir_limit_hz" in a and r["nadir_within_limit"] is None:
        r["load_shed_lower_bound_mw"] = r["load_shed_required_mw"]
        r["load_shed_required_mw"] = None
    return {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice")}
