"""Parity adapter for the `host_concept_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# The tool scores no CAPEX: the engine's CAPEX axis rests on unsourced screening assumptions.
# Its weight is 0 here, so it adds nothing to the weighted axis score or the composite.
_DEFAULT_WEIGHTS = {"schedule": 0.25, "rig_days": 0.15, "intervention": 0.25}
# Rename: with the CAPEX weight at 0, the engine reports "capex" as governing only when no weighted axis separates
# the first two concepts; the tool says that in words.
_NO_SEPARATING_AXIS = "none: the first two score the same on every weighted axis"


def host_concept_screen(a):
    from digitalmodel.field_development.concept_screening import ProspectSpec, screen_concepts
    from digitalmodel.field_development.concept_selection import (
        HostType,
        _depth_score,
        _distance_score,
        _fluid_score,
        _reservoir_score,
    )

    spec = ProspectSpec(
        name="parity",
        water_depth_m=a["water_depth_m"],
        well_count=a["well_count"],
        reservoir_size_mmbbl=a["reservoir_size_mmbbl"],
        production_capacity_bopd=a["production_capacity_bopd"],
        fluid_type=a["fluid_type"],
        distance_to_infra_km=a.get("distance_to_infra_km"),
        workover_frequency_per_well_decade=a.get("workover_frequency_per_well_decade"),
    )
    weights = {"capex": 0.0, **_DEFAULT_WEIGHTS, **a.get("weights", {})}
    candidates = [HostType(h) for h in a["candidates"]] if "candidates" in a else None
    result = screen_concepts(
        spec, weights=weights, candidates=candidates, bsee_benchmark=a.get("per_well_rig_days")
    )
    distance = spec.distance_to_infra_km
    governing = result.governing_axis
    if governing == "capex":
        governing = _NO_SEPARATING_AXIS
    return {
        "selected_host": result.selected.value if result.selected else None,
        "governing_axis": governing,
        "concepts": [
            {
                "host": r.host_type.value,
                "rank": i,
                "gated": r.gated,
                "composite": r.composite,
                "weighted_axis_score": r.weighted_axis_score,
                "suitability": r.suitability,
                "suitability_axes": {
                    "depth_score": _depth_score(r.host_type, spec.water_depth_m),
                    "reservoir_score": _reservoir_score(r.host_type, spec.reservoir_size_mmbbl, distance),
                    "distance_score": _distance_score(r.host_type, distance),
                    "fluid_score": _fluid_score(r.host_type, spec.fluid_type.lower()),
                },
                "schedule_weeks": r.axes.schedule_weeks,
                "rig_days": r.axes.rig_days,
                "intervention_index": r.axes.intervention_index,
                "normalised": {f"{k}_score": r.axes.norm[k] for k in ("schedule", "rig_days", "intervention")},
            }
            for i, r in enumerate(result.ranked, start=1)
        ],
    }
