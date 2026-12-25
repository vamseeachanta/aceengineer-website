"""Parity adapter for the `jtube_pull_in` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def jtube_pull_in(a):
    from digitalmodel.marine_ops.installation import jtube_pull_in as dm

    rad = math.radians  # unit: degrees -> radians
    path = [
        dm.Straight(s["length_m"], rad(s["inclination_deg"]))
        if s["kind"] == "straight"
        else dm.Arc(s["radius_m"], rad(s["start_inclination_deg"]), rad(s["end_inclination_deg"]))
        for s in a["path"]
    ]
    line = [
        dm.LineSection(
            s["name"],
            s["length_m"],
            s["submerged_weight_kn_m"],
            dm.Product(s["outer_diameter_m"], s["inner_diameter_m"], s["bending_stiffness_kn_m2"]) if "outer_diameter_m" in s else None,
        )
        for s in a["line"]
    ]
    r = dm.jtube_pull_in(
        path,
        line,
        friction=dm.Declared(a["friction_coefficient"], a["friction_basis"]),
        back_tension_kn=dm.Declared(a["back_tension_kn"], a["back_tension_basis"]),
        radial_clearance_m=dm.Declared(a["radial_clearance_m"], a["radial_clearance_basis"]),
    )
    segments = []
    for row in r["segments"]:
        row = dict(row)
        row["kind"] = {"straight": "straight", "arc": "bend"}[row["kind"]]
        if "contact_switch_inclinations_rad" in row:
            row["contact_switch_inclinations_deg"] = [math.degrees(x) for x in row.pop("contact_switch_inclinations_rad")]  # unit: radians -> degrees
        segments.append(row)
    keys = ("top_tension_kn", "components_kn", "path_length_m", "rise_m", "max_bend_contact_kn_m", "peak_bending_stress_mpa")
    out = {k: r[k] for k in keys} | {"segments": segments}
    if "allowable_bending_stress_mpa" in a:
        check = dm.check_bending(r, dm.Declared(a["allowable_bending_stress_mpa"], a["allowable_basis"]))
        if check["status"] != "not_evaluated":
            out["bending_utilisation"] = check["utilisation"]
            out["bending_pass_fail"] = {"within_allowable": "PASS", "exceeds_allowable": "FAIL"}[check["status"]]
    return out
