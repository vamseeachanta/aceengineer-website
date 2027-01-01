"""Parity adapter for the `cement_volumes` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import dataclasses


def cement_volumes(a):
    from digitalmodel.well.drilling.cementing import PrimaryCementing

    job = PrimaryCementing(
        hole_diameter_in=a["hole_in"],
        casing_od_in=a["casing_od_in"],
        casing_id_in=a["casing_id_in"],
        shoe_depth_ft=a["shoe_ft"],
        float_collar_depth_ft=a["collar_ft"],
        annular_excess_fraction=a["excess"],
    )
    out = dataclasses.asdict(
        job.plan(target_top_of_cement_ft=a["toc_ft"], spacer_length_ft=a["spacer_ft"])
    )
    if "slurry_bbl" in a:
        out["top_of_cement_from_slurry_ft"] = job.top_of_cement_ft(a["slurry_bbl"])
    return out
