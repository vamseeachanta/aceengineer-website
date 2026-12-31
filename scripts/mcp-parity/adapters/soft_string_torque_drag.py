"""Parity adapter for the `soft_string_torque_drag` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def soft_string_torque_drag(a):
    from digitalmodel.well.drilling.torque_drag import soft_string_torque_drag as engine

    args = dict(a)
    survey = args.pop("survey")
    sections = args.pop("sections")
    r = engine(survey, sections, **args)
    # The method reference and limits are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("method", "limits")}
