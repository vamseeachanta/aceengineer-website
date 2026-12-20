"""Parity adapter for the `mooring_catenary` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def mooring_catenary(a):
    from digitalmodel.subsea.mooring_analysis.catenary import CatenaryAnalyzer
    from digitalmodel.subsea.mooring_analysis.models import LineType, MooringLineProperties

    # diameter, MBL and EA do not enter the inextensible solution; 1.0 is a placeholder.
    line = MooringLineProperties(
        line_type=list(LineType)[0],
        length=a["length_m"],
        diameter=1.0,
        mbl=1.0,
        weight_water=a["submerged_weight_kg_per_m"],
        ea=1.0,
    )
    analyzer = CatenaryAnalyzer(water_depth=a["height_m"])
    r = analyzer.solve_catenary(line, a["horizontal_tension_kn"], a["height_m"])
    return {
        "horizontal_tension_kn": float(r.horizontal_tension),
        "fairlead_tension_kn": float(r.fairlead_tension),
        "touchdown_tension_kn": float(r.touchdown_tension),
        "arc_length_m": float(r.arc_length),
        "horizontal_distance_m": float(r.horizontal_distance),
        "fairlead_angle_deg": float(r.fairlead_angle),
        "catenary_parameter_m": float(r.catenary_parameter),
        "grounded_length_m": float(r.grounded_length),
        "vertical_height_m": float(r.vertical_height),
        # Unit conversion only (kg/m to kN/m) with the engine's own g, as solve_catenary does.
        "submerged_weight_kn_per_m": float(a["submerged_weight_kg_per_m"] * analyzer.g / 1000.0),
    }
