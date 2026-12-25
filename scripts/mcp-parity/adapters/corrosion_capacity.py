"""Parity adapter for the `corrosion_capacity` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import warnings


def corrosion_capacity(a):
    from digitalmodel.asset_integrity.dnv_rp_f101 import dnv_f101_single_defect

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        r = dnv_f101_single_defect(
            a["outside_diameter_in"],
            a["wall_thickness_in"],
            a["defect_depth_in"],
            a["defect_length_in"],
            a["smts_psi"],
            temperature_c=a["pipe_temperature_c"],
            smts_derating_psi=a.get("smts_reduction_psi"),
        )
    if not r.applicability.ok:
        # digitalmodel flags d/t and grade outside the scope and still returns a number; the tool refuses.
        raise ValueError(r.applicability.note)
    return {
        "capacity_pressure_psi": r.capacity_pressure_psi,
        "intact_pressure_psi": r.intact_pressure_psi,
        "d_over_t": r.d_over_t,
        "Q": r.Q,
        "tensile_strength_used_psi": r.details["f_u_psi"],
    }
