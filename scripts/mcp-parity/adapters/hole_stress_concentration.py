"""Parity adapter for the `hole_stress_concentration` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def hole_stress_concentration(a):
    from digitalmodel.structural.stress.hole_stress_concentration import hole_stress_concentration as hsc

    r = hsc(
        shape=a["shape"],
        semi_axis_a_mm=a["semi_axis_a_mm"],
        semi_axis_b_mm=a.get("semi_axis_b_mm"),
        load_angle_deg=a["load_angle_deg"],
        remote_stress_mpa=a["remote_stress_mpa"],
        plate_width_mm=a.get("plate_width_mm"),
    )
    return {
        "kt": r.kt,
        "kt_min": r.kt_min,
        "peak_stress_mpa": r.peak_stress_mpa,
        "max_tensile_stress_mpa": r.max_tensile_stress_mpa,
        "max_compressive_stress_mpa": r.max_compressive_stress_mpa,
        "peak_eccentric_angle_deg": r.peak_eccentric_angle_deg,
        "peak_point_x_mm": r.peak_point_mm[0],
        "peak_point_y_mm": r.peak_point_mm[1],
        "peak_polar_angle_deg": r.peak_polar_angle_deg,
        "hole_width_across_load_mm": r.hole_width_across_load_mm,
        "width_ratio": r.width_ratio,
        "kt_finite_width": r.kt_finite_width,
        "kt_net_finite_width": r.kt_net_finite_width,
        "peak_stress_finite_width_mpa": r.peak_stress_finite_width_mpa,
    }
