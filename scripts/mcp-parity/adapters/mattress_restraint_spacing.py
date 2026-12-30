"""Parity adapter for the `mattress_restraint_spacing` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool argument -> engine argument: the tool uses short names to keep its tools/list entry in its budget.
_NAMES = {
    "line_h_n_per_m": "line_horizontal_load_n_per_m",
    "line_w_n_per_m": "line_submerged_weight_n_per_m",
    "line_mu": "line_friction_factor",
    "mat_w_kn": "mattress_submerged_weight_kn",
    "mat_h_kn": "mattress_horizontal_load_kn",
    "mat_lift_kn": "mattress_lift_kn",
    "mat_mu": "mattress_friction_factor",
}


def mattress_restraint_spacing(a):
    from digitalmodel.subsea.pipeline.mattress_restraint import mattress_restraint_spacing as engine

    r = engine(**{_NAMES.get(k, k): v for k, v in a.items()})
    # The verdict is returned as pass_fail in capitals (the declared verdict field of the tool, PASS or FAIL).
    r["pass_fail"] = r.pop("status").upper()
    # The method sentence and the warnings are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("method", "warnings")}
