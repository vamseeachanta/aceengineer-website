"""Parity adapter for the `package_warpage_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def package_warpage_screen(a):
    from digitalmodel.thermal.package_thermal import package_warpage_screen as engine

    r = engine(**a)
    # JSON has no infinity: a flat stack's radius is inf in the engine and null in the tool.
    if math.isinf(r["radius_m"]):
        r["radius_m"] = None
    # Notice, references, review and tool name are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("tool", "references", "review", "screening_notice")}
