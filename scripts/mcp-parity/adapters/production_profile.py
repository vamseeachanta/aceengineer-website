"""Parity adapter for the `production_profile` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math

# The tool's year, as decline_and_eur: years and nominal declines per year are converted to the engine's days.
DAYS_PER_YEAR = 365.25


def production_profile(a):
    from digitalmodel.field_development import (
        WellSchedule,
        estimated_ultimate_recovery,
        generate_production_profile,
    )

    # unit: the tool reads years and 1/yr; digitalmodel reads days and 1/day.
    well = WellSchedule(
        start_day=0.0,
        ramp_duration_days=a["ramp_years"] * DAYS_PER_YEAR,
        plateau_duration_days=a["plateau_years"] * DAYS_PER_YEAR,
        plateau_rate_bbl_per_day=a["plateau_rate_bopd"],
        decline_rate_per_day=a["nominal_decline_di_per_year"] / DAYS_PER_YEAR,
        b_factor=a["b_exponent"],
        economic_limit_bbl_per_day=a["economic_limit_bopd"],
    )
    periods = generate_production_profile(
        [well], period_ends_days=[k * DAYS_PER_YEAR for k in range(1, a["years"] + 1)]
    )
    try:
        eur = estimated_ultimate_recovery([well])
    except ValueError:
        # digitalmodel refuses an unbounded EUR; the tool reports it as null.
        eur = None
    out = {
        "yearly": [
            {
                "year": k,
                "oil_bbl": p.oil_bbl,
                "average_rate_bopd": p.oil_rate_bbl_per_day,
                "cumulative_oil_bbl": p.cumulative_oil_bbl,
            }
            for k, p in enumerate(periods, start=1)
        ],
        "yearly_oil_bbl": [p.oil_bbl for p in periods],
        "total_oil_bbl": periods[-1].cumulative_oil_bbl,
        "eur_bbl": eur if eur is None or math.isfinite(eur) else None,
    }
    return out
