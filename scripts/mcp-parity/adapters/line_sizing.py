"""Parity adapter for the `line_sizing` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import dataclasses


def line_sizing(a):
    from digitalmodel.process_piping.line_sizing import Flow, size_line

    flow = Flow(
        phase=a["phase"],
        flow_m3_s=a["flow_m3_s"],
        density_kg_m3=a["density_kg_m3"],
        viscosity_pa_s=a.get("viscosity_pa_s"),
        length_m=a["length_m"],
        roughness_m=a["roughness_m"],
        fittings_k=a.get("fittings_k", 0),
        elevation_change_m=a.get("elevation_change_m", 0),
        inlet_pressure_pa_abs=a.get("inlet_pressure_pa_abs"),
        erosional_c_us=a.get("erosional_c_us"),
        erosional_c_basis=a.get("erosional_c_basis"),
    )
    kwargs = {"velocity_limit_m_s": a["velocity_limit_m_s"], "schedules": tuple(a.get("schedules", ["40"]))}
    if "candidate_nps" in a:
        kwargs["candidate_nps"] = tuple(a["candidate_nps"])
    if "maximum_pressure_drop_pa" in a:
        kwargs["maximum_pressure_drop_pa"] = a["maximum_pressure_drop_pa"]
    r = size_line(flow, **kwargs)
    # Notes and citations are text, not compared; pressure_requirement is None (pressure_design is not ported).
    # within_velocity_limit is always true for the line size_line returns, so the tool leaves it out.
    skip = {"notes", "citations", "pressure_requirement", "within_velocity_limit"}
    out = {k: v for k, v in dataclasses.asdict(r).items() if k not in skip}
    # The tool names the engine's `method` field `flow_method`.
    out["flow_method"] = out.pop("method")
    return out
