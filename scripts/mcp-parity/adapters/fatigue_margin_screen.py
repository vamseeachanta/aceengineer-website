"""Parity adapter for the `fatigue_margin_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def fatigue_margin_screen(a):
    from digitalmodel.fatigue.fatigue_margin import fatigue_margin_screen as engine

    r = engine(**a)
    # Inputs are echoed by the server, and text (warnings, references, notice) is not compared.
    drop = ("inputs", "warnings", "method_references", "screening_notice", "review")
    return {k: v for k, v in r.items() if k not in drop}
