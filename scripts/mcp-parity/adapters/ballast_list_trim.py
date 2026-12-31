"""Parity adapter for the `ballast_list_trim` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

STEP_KEYS = (
    "fill_fraction", "added_mass_t", "displacement_t", "kg_m", "tcg_m", "free_surface_correction_m", "gm_t_m",
    "free_surface_correction_long_m", "mct_effective_t_m_per_m", "sinkage_m", "mass_ratio", "trim_change_m",
    "trim_status", "draft_change_aft_m", "draft_change_fwd_m", "list_deg", "list_status",
)


def ballast_list_trim(a):
    from digitalmodel.process_piping.floater_screen import ballast_list_trim as engine

    tanks = []
    for t in a["tanks"]:
        tank = dict(t)
        # Tool names: tank, cx_m, cy_m and cz_m for the engine's name, x_m, y_m and z_m (shared report labels).
        if "tank" in tank:
            tank["name"] = tank.pop("tank")
        for k in ("x_m", "y_m", "z_m"):
            tank[k] = tank.pop("c" + k)
        # The tool names the engine's two free-surface inertias i_t_m4 and i_l_m4 (tools/list budget).
        if "i_t_m4" in tank:
            tank["free_surface_inertia_m4"] = tank.pop("i_t_m4")
        if "i_l_m4" in tank:
            tank["free_surface_inertia_long_m4"] = tank.pop("i_l_m4")
        tanks.append(tank)
    r = engine(hydrostatics=a["hydrostatics"], tanks=tanks, fill_fractions=a["fill_fractions"])
    out = {f"tanks[{i}]": name for i, name in enumerate(r["tanks"])}
    for i, step in enumerate(r["steps"]):
        # The engine's added_mass_t is the tool's ballast_mass_t (the shared label added_mass_t is heave added mass).
        out.update({f"steps[{i}].{'ballast_mass_t' if k == 'added_mass_t' else k}": step[k] for k in STEP_KEYS})
    return out
