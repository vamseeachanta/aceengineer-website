"""Parity adapter for the `ovality_collapse` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def ovality_collapse(a):
    import digitalmodel.subsea.pipeline.pipeline_pressure  # noqa: F401  (import order, see #282)
    from digitalmodel.subsea.pipeline.pipeline_pressure import PipeMaterial
    from digitalmodel.subsea.pipeline.pipeline_pressure_dnv import dnv_collapse_pressure

    # SMTS is not used by the collapse equation; SMYS is passed for both.
    mat = PipeMaterial("x", a["smys_mpa"], a["smys_mpa"])
    p = dnv_collapse_pressure(
        a["outside_diameter_m"], a["wall_thickness_m"], mat,
        f_0=a["ovality_fraction"], E=a["youngs_modulus_mpa"], nu=a["poisson_ratio"],
    )
    return {"collapse_pressure_mpa": p}
