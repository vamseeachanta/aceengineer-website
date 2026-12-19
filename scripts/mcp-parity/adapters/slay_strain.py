"""Parity adapter for the `slay_strain` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def slay_strain(a):
    from digitalmodel.subsea.pipeline.api_rp_1111_installation import slay_bending_check

    r = slay_bending_check(
        D=a["outside_diameter_m"], R_sagbend=a["sagbend_radius_m"], R_overbend=a["overbend_radius_m"],
    )
    return {
        "pass_fail": "PASS" if r["pass"] else "FAIL",
        "sagbend_strain": r["sagbend_strain"],
        "overbend_strain": r["overbend_strain"],
        "allowable_strain": r["epsilon_b_allow"],
        "sagbend_utilisation": r["sagbend_utilization"],
        "overbend_utilisation": r["overbend_utilization"],
    }
