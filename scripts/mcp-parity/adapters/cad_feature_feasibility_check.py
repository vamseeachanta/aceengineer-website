"""Parity adapter for the `cad_feature_feasibility_check` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def cad_feature_feasibility_check(a):
    from digitalmodel.specialized.manufacturing.dfm_check import cad_feature_feasibility_check as engine

    r = engine(**a)
    # screening_notice and review are text, not compared; violation_count is the tool's own.
    return {k: r[k] for k in ("process", "feasible", "violations", "not_checked")}
