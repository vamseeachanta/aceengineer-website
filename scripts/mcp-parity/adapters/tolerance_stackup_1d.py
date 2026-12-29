"""Parity adapter for the `tolerance_stackup_1d` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def tolerance_stackup_1d(a):
    from digitalmodel.specialized.manufacturing.tolerance_stackup import tolerance_stackup_1d as engine

    r = engine(**a)
    # The tool gives the share of each link as a list in first-appearance order (dict order in Python),
    # and limits as the min and max of the chosen method. Warnings and notices are text, not compared.
    return {
        "method": r["method"],
        "gap_nominal": r["gap_nominal"],
        "limits": {"min": r["limits"]["min"], "max": r["limits"]["max"]},
        "worst_case": r["worst_case"],
        "rss": r["rss"],
        "variance_contribution": [
            {"name": name, "percent": pct} for name, pct in r["variance_contribution_percent"].items()
        ],
        "links": r["links"],
        "specification": r["specification"],
    }
