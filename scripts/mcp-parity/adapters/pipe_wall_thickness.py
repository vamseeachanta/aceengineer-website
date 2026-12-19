"""Parity adapter for the `pipe_wall_thickness` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def pipe_wall_thickness(a):
    # Until compare_b31_wall_thickness (digitalmodel PR #5016) is on main, only the
    # B31.3 path is compared, through pressure_thickness, which that engine calls.
    from digitalmodel.process_piping.pressure import PressureDesign, pressure_thickness

    if set(a) & {"b31_1", "b31_4", "b31_8"}:
        raise ValueError("parity cases for pipe_wall_thickness carry only the b31_3 block")
    c = a["b31_3"]
    r = pressure_thickness(PressureDesign(
        pressure_pa=a["design_pressure_mpa"] * 1e6,  # unit: MPa -> Pa
        outside_diameter_m=a["outside_diameter_mm"] / 1e3,  # unit: mm -> m
        allowable_stress_pa=c["allowable_stress_mpa"] * 1e6,  # unit: MPa -> Pa
        quality_factor=c["quality_factor"],
        weld_strength_factor=c["weld_strength_factor"],
        y=c["y"],
        corrosion_allowance_m=a["corrosion_allowance_mm"] / 1e3,  # unit: mm -> m
        mechanical_allowance_m=0.0,
        mill_tolerance_fraction=a["mill_undertolerance_fraction"],
    ))
    return {"codes": [{
        "pressure_design_thickness_mm": r.pressure_thickness_m * 1e3,  # unit: m -> mm
        "minimum_thickness_mm": r.minimum_finished_thickness_m * 1e3,  # unit: m -> mm
        "nominal_thickness_mm": r.minimum_nominal_thickness_m * 1e3,  # unit: m -> mm
    }]}
