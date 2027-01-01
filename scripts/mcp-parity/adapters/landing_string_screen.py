"""Parity adapter for the `landing_string_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def landing_string_screen(a):
    from digitalmodel.drilling_riser.landing_string import (
        LandingStringCase,
        Payload,
        Quantity,
        StringSection,
        analyse_landing_string,
    )

    # payload_n is defined as an effective force (the tool's field title), so the load basis is 'effective'.
    # The engine asks a status and a source for every input; the tool arguments are user inputs.
    def q(value, unit):
        return Quantity(value, unit, "assumed", "MCP tool argument")

    sections = tuple(
        StringSection(
            f"S{i + 1}",
            q(s["od_m"], "m"),
            q(s["wall_m"], "m"),
            q(s["length_m"], "m"),
            q(s["steel_kg_m3"], "kg/m3"),
            q(s["modulus_pa"], "Pa"),
        )
        for i, s in enumerate(a["sections"])
    )
    result = analyse_landing_string(
        LandingStringCase(
            sections=sections,
            payload=Payload(q(a["payload_n"], "N"), "effective"),
            internal_fluid_density=q(a["bore_kg_m3"], "kg/m3"),
            external_fluid_density=q(a["annulus_kg_m3"], "kg/m3"),
            internal_surface_pressure=q(a["bore_pressure_pa"], "Pa"),
            overpull=q(a["overpull_n"], "N"),
            gravity=q(a["g_m_s2"], "m/s2"),
        )
    )
    return {
        "sections": [
            {
                "name": r.name,
                "depth_top_m": r.depth_top_m,
                "depth_bottom_m": r.depth_bottom_m,
                "effective_tension_top_n": r.effective_tension_top_n,
                "effective_tension_bottom_n": r.effective_tension_bottom_n,
                "wall_tension_top_n": r.wall_tension_top_n,
                "wall_tension_bottom_n": r.wall_tension_bottom_n,
                "axial_stress_top_pa": r.axial_stress_top_pa,
                "axial_stress_bottom_pa": r.axial_stress_bottom_pa,
                "stretch_m": r.stretch_m,
            }
            for r in result.sections
        ],
        "hook_load_n": result.hook_load_n,
        "axial_stretch_m": result.axial_stretch_m,
    }
