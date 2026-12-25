"""Parity adapter for the `extreme_wave_height` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def extreme_wave_height(a):
    from digitalmodel.hydrodynamics.extreme_value import fit_gev, gev_return_level

    fit = fit_gev(a["annual_maxima_m"])
    return {
        "gev_location_m": fit.loc,
        "gev_scale_m": fit.scale,
        "gev_shape_xi": fit.xi,
        "years_of_record": fit.n,
        "ks_statistic": fit.ks_statistic,
        "return_levels": [
            {"return_period_years": t, "hs_m": gev_return_level(fit, t)} for t in a["return_periods_years"]
        ],
    }
