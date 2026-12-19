"""Parity adapter for the `decline_and_eur` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def decline_and_eur(a):
    from datetime import datetime

    from digitalmodel.marine_ops.reservoir.modeling import (
        ProductionData,
        ProductionForecast,
    )

    rates = a["monthly_oil_rate_bopd"]
    y0, m0 = map(int, a["first_month"].split("-"))
    start = y0 * 12 + m0 - 1
    pf = ProductionForecast()
    pf.add_production_data(
        [
            ProductionData("w", datetime((start + i) // 12, (start + i) % 12 + 1, 1), oil_rate=q)
            for i, q in enumerate(rates)
        ]
    )
    p = pf.arps_decline_analysis(a["model"])
    r2 = p.get("r_squared")
    return {
        "initial_rate_qi_bopd": float(p["initial_rate"]),
        # unit: digitalmodel returns a nominal decline per day; the tool reports per year.
        "nominal_decline_di_per_year": float(p["decline_rate"]) * 365.25,
        "b_exponent": float(p["hyperbolic_exponent"]),
        "r_squared": None if r2 is None else float(r2),
    }
