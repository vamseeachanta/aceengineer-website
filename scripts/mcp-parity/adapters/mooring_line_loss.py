"""Parity adapter for the `mooring_line_loss` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def mooring_line_loss(a):
    from digitalmodel.marine_ops.marine_engineering.mooring_analysis.spread_mooring_screen import screen

    lines = []
    for i, line in enumerate(a["lines"]):
        row = {
            "name": f"L{i + 1}",
            "fairlead": list(line["xyz_m"]),
            "pretension": line["pre_kn"] * 1000.0,
            "segments": [
                {"name": f"segment {j + 1}", "length": s[0], "weight_per_length": s[1] * 1000.0,
                 "ea": s[2] * 1000.0, "mbl": s[3] * 1000.0}
                for j, s in enumerate(line["segs"])
            ],
        }
        if line.get("az_deg") is not None:
            row["azimuth_deg"] = line["az_deg"]
        lines.append(row)
    inputs = {"water_depth": a["depth_m"], "lines": lines,
              "load": {"magnitude": a["load_kn"] * 1000.0, "heading_deg": a["load_deg"]}}
    if a.get("hull_m"):
        inputs["hull_points"] = [{"name": f"point {i + 1}", "point": list(p)} for i, p in enumerate(a["hull_m"])]
    out = screen(inputs)

    def case(c):
        rows = []
        for r in c["lines"]:
            row = {
                "line": r["line"],
                "fairlead_tension_kn": r["fairlead_tension_N"] / 1000.0,
                "horizontal_tension_kn": r["horizontal_tension_N"] / 1000.0,
                "anchor_tension_kn": r["anchor_tension_N"] / 1000.0,
                "grounded_length_m": r["grounded_length_m"],
                "slack": r["slack"],
                "min_safety_factor": r["min_safety_factor"],
                "governing_segment": r["governing_segment"],
            }
            if "clearance" in r:
                row["clearance"] = r["clearance"]
            rows.append(row)
        return {
            "removed_line": c["removed_line"],
            "offset_m": c["offset_m"],
            "offset_x_m": c["offset_x_m"],
            "offset_y_m": c["offset_y_m"],
            "stiffness_kn_per_m": [[v / 1000.0 for v in row] for row in c["stiffness_N_per_m"]],
            "min_safety_factor": c["min_safety_factor"],
            "governing_line": c["governing_line"],
            "lines": rows,
        }

    return {
        "worst_line_to_lose": out["worst_line_to_lose"],
        "worst_case_min_safety_factor": out["worst_case_min_safety_factor"],
        "largest_offset_line_lost": out["largest_offset_line_lost"],
        "largest_offset_m": out["largest_offset_m"],
        "intact_stiffness_along_load_kn_per_m": out["intact_stiffness_along_load_N_per_m"] / 1000.0,
        "anchors_m": [out["anchors"][f"L{i + 1}"] for i in range(len(lines))],
        "intact": case(out["intact"]),
        "line_removed": [case(c) for c in out["line_removed"]],
    }
