"""Parity adapter for the `mooring_line_utilisation` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def mooring_line_utilisation(a):
    from digitalmodel.subsea.mooring_analysis.designer import MooringDesigner
    from digitalmodel.subsea.mooring_analysis.models import (
        AnchorProperties, ConditionType, DesignLoadCase, EnvironmentalConditions, LineType,
        MooringLine, MooringLineProperties, MooringSystem, MooringType, VesselParticulars,
    )

    depth = a["water_depth_m"]
    # Diameter and EA do not enter the inextensible solution, nor the anchor capacity, the vessel or the
    # environment the line check; 1.0 and zeros are placeholders. The anchor sits on the bed, z = -depth.
    # The tool numbers the lines from 1 in the order given; the engine's line ids are those numbers as text.
    lines = [
        MooringLine(
            line_id=str(number),
            segments=[MooringLineProperties(
                line_type=LineType.CHAIN, length=spec["length_m"], diameter=1.0, mbl=spec["mbs_kn"],
                weight_water=spec["submerged_kg_per_m"], ea=1.0,
            )],
            anchor=AnchorProperties("drag", 1.0, (spec["anchor_m"][0], spec["anchor_m"][1], -depth)),
            fairlead_location=tuple(spec["fairlead_m"]),
        )
        for number, spec in enumerate(a["lines"], start=1)
    ]
    system = MooringSystem(MooringType.SPREAD, depth, lines, VesselParticulars("generic", 1.0, 1.0, 1.0, 1.0, 1.0))
    designer = MooringDesigner(system)
    environment = EnvironmentalConditions(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    # The tool takes the offset along x only: surge, no sway or yaw; the method follows from the factor (None).
    offset = (a.get("offset_m", 0.0), 0.0, 0.0)
    factor = a.get("dynamic_factor", 1.5)
    method = None
    if a["condition"] == "damaged":
        case = DesignLoadCase("case", ConditionType.DAMAGED, environment, str(a["damaged_line"]))
        results = designer.analyze_damaged_condition(case, offset, factor, method)
    else:
        results = designer.analyze_intact_condition(DesignLoadCase("case", ConditionType.INTACT, environment),
                                                    offset, factor, method)
    by_id = {line.line_id: line for line in lines}
    out = []
    for r in results:
        out.append({
            "line_number": int(r.line_id),
            # Pretension: the engine's line tension at zero offset with no dynamic factor.
            "pretension_kn": float(designer.analyze_line_tension(by_id[r.line_id], (0.0, 0.0, 0.0), 1.0)),
            "max_tension_kn": float(r.max_tension),
            "mbs_kn": float(r.actual_mbl),
            "safety_factor": float(r.safety_factor),
            "required_safety_factor": float(r.details["strength_factor"]),
            "utilisation_of_mbs": float(r.utilization),
            # Renamed: tension over MBS divided by the required factor, min_mbl_required / MBS.
            "utilisation": float(r.min_mbl_required / r.actual_mbl),
            "min_mbs_required_kn": float(r.min_mbl_required),
            "passes": bool(r.passes),
        })
    governing = max(out, key=lambda row: row["utilisation"])  # the first of equal values, as the tool
    return {
        "condition": a["condition"],
        "analysis_method": results[0].details["analysis_method"],
        "dynamic_factor": float(results[0].details["dynamic_factor"]),
        "load_increase_factor": float(results[0].details.get("load_increase_factor", 1.0)),
        "lines": out,
        "governing_line": governing["line_number"],
        "governing_tension_kn": governing["max_tension_kn"],
        # Renamed: the MBS the engine compares with, divided by its strength factor.
        "governing_allowable_kn": governing["mbs_kn"] / governing["required_safety_factor"],
        "governing_utilisation": governing["utilisation"],
        "margin": 1.0 - governing["utilisation"],
        "all_pass": all(row["passes"] for row in out),
    }
