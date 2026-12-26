"""Parity adapter for the `plate_anchor_design_check` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def plate_anchor_design_check(a):
    from digitalmodel.geotechnical import plate_anchor_cyclic as engine

    # The three engine functions in the tool's order; renames only, no arithmetic.
    # The tool names the consequence class "CC1" or "CC2"; the engine takes 1 or 2.
    consequence_class = {"CC1": 1, "CC2": 2}[a["consequence_class"]]
    tension = engine.design_line_tension(
        mean_tension_kn=a["mean_tension_kn"], dynamic_tension_kn=a["dynamic_tension_kn"],
        limit_state=a["limit_state"], consequence_class=consequence_class)
    cyc = engine.characteristic_cyclic_loading_factor(
        design_mean_tension_kn=tension.design_mean_tension_kn, design_tension_kn=tension.design_tension_kn,
        neqv=a["neqv"], ucy0=a["ucy0"], ocr=a.get("ocr", 1.0))
    check = engine.plate_anchor_design_check(
        static_resistance_kn=a["static_resistance_kn"], ucy=cyc.ucy, gamma_m=tension.gamma_m,
        design_tension_kn=tension.design_tension_kn)
    return {
        "design_tension_kn": tension.design_tension_kn,
        "design_mean_tension_kn": tension.design_mean_tension_kn,
        "gamma_mean": tension.gamma_mean,
        "gamma_dyn": tension.gamma_dyn,
        "gamma_m": tension.gamma_m,
        "cyclic_loading_factor_ucy": cyc.ucy,
        "tau_ratio": cyc.tau_ratio,
        "ucy_drammen": cyc.ucy_drammen,
        "kocr": cyc.kocr,
        "ucy_solver": cyc.solver,
        "characteristic_resistance_kn": check.characteristic_resistance_kn,
        "design_resistance_kn": check.design_resistance_kn,
        "margin_kn": check.margin_kn,
        "utilisation": check.utilisation,
        "resistance_adequate": check.passes,
    }
