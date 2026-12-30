"""Parity adapter for the `pump_suction_npsh` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pump_suction_npsh(a):
    from digitalmodel.process_piping.npsh import check_suction, total_dynamic_head

    ps = a["surface_pressure_kpa_abs"] * 1000
    s = check_suction(
        surface_pressure_pa_abs=ps,
        vapour_pressure_pa_abs=a["vapour_pressure_kpa_abs"] * 1000,
        density_kg_m3=a["density_kg_m3"],
        surface_height_m=a["surface_height_m"],
        suction_loss_m=a["suction_loss_m"],
        npshr_m=a["npshr_m"],
        required_ratio=a["required_ratio"],
        required_ratio_basis=a["ratio_basis"],
    )
    out = {
        "pressure_head_m": s.pressure_head_m,
        "vapour_head_m": s.vapour_head_m,
        "static_head_m": s.static_head_m,
        "loss_head_m": s.loss_head_m,
        "npsha_m": s.npsha_m,
        "npshr_m": s.npshr_m,
        "margin_m": s.margin_m,
        "margin_ratio": s.margin_ratio,
        "required_ratio": s.required_ratio,
        "pass_fail": "PASS" if s.acceptable else "FAIL",
    }
    if "discharge_pressure_kpa_abs" in a:
        t = total_dynamic_head(
            source_pressure_pa=ps,
            destination_pressure_pa=a["discharge_pressure_kpa_abs"] * 1000,
            density_kg_m3=a["density_kg_m3"],
            source_elevation_m=a["surface_height_m"],
            destination_elevation_m=a["discharge_height_m"],
            suction_loss_m=a["suction_loss_m"],
            discharge_loss_m=a["discharge_loss_m"],
        )
        out.update(
            tdh_pressure_head_m=t.pressure_head_m,
            tdh_static_head_m=t.static_head_m,
            tdh_velocity_head_m=t.velocity_head_m,
            tdh_loss_head_m=t.loss_head_m,
            tdh_m=t.tdh_m,
        )
    return out
