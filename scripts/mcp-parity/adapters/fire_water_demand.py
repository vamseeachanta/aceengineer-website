"""Parity adapter for the `fire_water_demand` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

RING_KEYS = (
    "status", "gap", "path_a_flow_m3_h", "path_b_flow_m3_h", "path_a_velocity_m_s", "path_b_velocity_m_s",
    "path_a_velocity_check", "path_b_velocity_check", "minor_loss_k_a", "minor_loss_k_b",
    "head_loss_m", "elevation_change_m",
    # ring_main with segments (ring_main_network)
    "total_offtake_m3_h", "segments", "nodes", "loop_head_residual_m", "governing_node",
)


def fire_water_demand(a):
    from digitalmodel.process_piping.floater_screen import fire_water_demand as engine

    r = engine(**a)
    ring = r["ring_main"]
    # The tool ports the demand and the two-path ring main; the basis and gap texts, the K-basis labels and the
    # references are not compared. A missing pump pressure (no ring main or no remote pressure) is null in the tool.
    return {
        "zones": [{k: z[k] for k in ("name", "area_m2", "application_rate_lpm_m2", "flow_m3_h")} for z in r["zones"]],
        **{k: r[k] for k in ("deluge_flow_m3_h", "hydrant_flow_m3_h", "demand_m3_h")},
        "ring_main": {k: ring[k] for k in RING_KEYS if k in ring},
        "pump_discharge_pressure_kpa": r.get("pump_discharge_pressure_kpa"),
        "pump_head_m": r.get("pump_head_m"),
        # The pump-redundancy check (screen_pump_redundancy), when pump_systems or redundancy is given.
        **({"pump_redundancy": r["pump_redundancy"]} if "pump_redundancy" in r else {}),
    }
