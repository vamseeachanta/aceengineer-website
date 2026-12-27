"""Parity adapter for the `spudcan_stiff_over_soft_zheng_2016` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def spudcan_stiff_over_soft_zheng_2016(a):
    from digitalmodel.geotechnical.spudcan_zheng_2016 import zheng_2016_peak_screen as screen

    r = screen(**a)
    keys = (
        "q_peak_kpa", "q_peak_fit_kpa", "q_peak_over_su_soft", "d_peak_m", "d_peak_over_d", "peak_in_crust",
        "not_established",
    )
    return {
        **{key: r[key] for key in keys},
        "peak_force_kn": r["peak_load_kn"],
        "su_ratio": r["normalised_inputs"]["strength_ratio"],
        "thickness_ratio": r["normalised_inputs"]["thickness_ratio"],
        "gradient_ratio": r["normalised_inputs"]["gradient_ratio"],
        "in_calibration_range": r["within_calibration"],
        "lower_bound_status": r["lower_bound"]["status"],
        "q_u0_kpa": r["lower_bound"]["q_u0_kpa"],
    }
