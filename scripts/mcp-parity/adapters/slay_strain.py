"""Parity adapter for the `slay_strain` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def slay_strain(a):
    from digitalmodel.subsea.pipeline.api_rp_1111_installation import slay_bending_check

    ovality = a.get("ovality_percent")
    r = slay_bending_check(
        D=a["outside_diameter_m"], R_sagbend=a["sagbend_radius_m"], R_overbend=a["overbend_radius_m"],
        t=a.get("wall_thickness_m"),
        SMYS=a.get("smys_mpa"),
        sagbend_depth=a.get("sagbend_water_depth_m"),
        overbend_depth=a.get("overbend_water_depth_m"),
        ovality=None if ovality is None else ovality / 100,  # unit: percent to fraction
        manufacturing=a.get("manufacturing"),
        strain_amplification=a.get("strain_amplification_factor"),
        bending_safety_factor=a.get("bending_safety_factor"),
    )
    out = {"sagbend_strain": r["sagbend_strain"], "overbend_strain": r["overbend_strain"]}
    if r["pass"] is None:  # no check inputs, so neither side gives a verdict
        return out
    return {
        **out,
        "pass_fail": "PASS" if r["pass"] else "FAIL",
        "sagbend_allowable_strain": r["sagbend_allowable_strain"],
        "overbend_allowable_strain": r["overbend_allowable_strain"],
        "sagbend_utilisation": r["sagbend_utilization"],
        "overbend_utilisation": r["overbend_utilization"],
        "sagbend_external_pressure_mpa": r["sagbend_pressure"],
        "overbend_external_pressure_mpa": r["overbend_pressure"],
    }
