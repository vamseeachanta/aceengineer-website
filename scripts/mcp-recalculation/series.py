"""Time series, scatter diagrams and normalised economic examples."""

from calendar import monthrange
from itertools import accumulate, groupby
from math import exp, log
from statistics import linear_regression


def weather_window():
    """Contiguous Hs runs, job hours including contingency (N001 §2.6.7.1 context). Sampling reaches 0.5 h."""
    for step, duration in [(1, 1), (1, 2), (1, 2.5), (2, 9), (0.5, 1)]:
        heights = [1, 1.5, 2, 1, 3, 1.5, 0.5, 1, 1.5, 2, 1]
        runs = [len(list(group)) for calm, group in groupby(heights, lambda h: h <= 1.5) if calm]
        jobs = [n for n in runs if n * step >= duration]
        yield (
            {
                "hs_series_m": heights,
                "time_step_hours": step,
                "hs_limit_m": 1.5,
                "required_duration_hours": duration,
            },
            {
                "calm_hours_pct": 100 * sum(runs) / len(heights),
                "workability_pct": 100 * sum(jobs) / len(heights),
                "number_of_windows_long_enough": len(jobs),
                "longest_window_hours": step * max(runs),
            },
        )


def scatter_workability():
    """Weighted occurrences. The three column subtotals include Hs equality. Limit reaches zero."""
    curve = {"Tp": [6, 10], "Hs": [1, 3]}
    for limit, hits in [
        (1, 10 + 4 + 1),
        (2, 15 + 12 + 3),
        ([2, 1, 3], 15 + 4 + 6),
        (curve, 10 + 12 + 6),
        (0, 0),
    ]:
        counts = [[10, 4, 1], [5, 8, 2], [1, 6, 3]]
        yield (
            {"Hs": [1, 2, 3], "Tp": [6, 8, 10], "counts": counts, "limits": limit},
            {"operability_pct": 100 * hits / 40},
        )


def decline_and_eur():
    """Arps (1945). Calendar fit and uniform 365.25/12 day forecast. Forecast cap reaches one month."""
    rates = [520, 500, 478, 468, 445, 422, 405, 394]
    lengths = [monthrange(2024, i)[1] for i in range(1, 9)]
    times = list(accumulate(lengths, initial=0))[:-1]
    produced = sum(q * n for q, n in zip(rates, lengths))
    for model, cutoff, cap in [
        ("exponential", 300, 60),
        ("harmonic", 300, 60),
        ("exponential", 10, 12),
        ("harmonic", 400, 6),
        ("harmonic", 10, 1),
    ]:
        harmonic = model == "harmonic"
        slope, intercept = linear_regression(times, [1 / q if harmonic else log(q) for q in rates])
        qi = 1 / intercept if harmonic else exp(intercept)
        decline = qi * slope if harmonic else -slope
        step = 365.25 / 12
        volume = 0
        for i in range(len(rates), len(rates) + cap):
            x = decline * i * step
            q = qi / (1 + x) if harmonic else qi * exp(-x)
            if q <= cutoff:
                break
            volume += q * step
        yield (
            {
                "first_month": "2024-01",
                "monthly_oil_rate_bopd": rates,
                "model": model,
                "economic_limit_bopd": cutoff,
                "max_forecast_months": cap,
            },
            {
                "initial_rate_qi_bopd": qi,
                "nominal_decline_di_per_year": 365.25 * decline,
                "produced_in_history_bbl": produced,
                "remaining_bbl": volume,
                "eur_bbl": produced + volume,
            },
        )


def cash_flow_value():
    """NPV at time zero, single terminal receipt. Solve IRR by taking the nth root. Annual discount reaches −99%."""
    for n, gain, discount, period in [
        (1, 1.2, 5, "annual"),
        (3, 1.5, 12, "annual"),
        (6, 1.05, 8, "monthly"),
        (12, 1.15, 0, "monthly"),
        (2, 1.1, -99, "annual"),
    ]:
        years = n / 12 if period == "monthly" else n
        yield (
            {"cash_flows": [-1] + [0] * (n - 1) + [gain], "period": period, "discount_rate_percent": discount},
            {
                "npv": gain / (1 + discount / 100) ** years - 1,
                "irr_per_period": gain ** (1 / n) - 1,
                "irr_annual": gain ** (1 / years) - 1,
                "payback_periods": n,
            },
        )


def wind_lcoe():
    """NREL fixed charge method. Unit capital and annual operating fraction. Full-load hours reach 8760."""
    for hours, rate in [(2190, 5), (3504, 7), (4380, 8), (5256, 10), (8760, 6)]:
        # Compare the coefficient per unit of capital. No market inputs.
        yield (
            {
                "capex_usd_per_kw": 1,
                "opex_usd_per_kw_yr": 0.02,
                "net_energy_mwh_per_mw_yr": hours,
                "fixed_charge_rate_percent": rate,
            },
            {"lcoe_usd_per_mwh": (rate + 2) * 10 / hours, "net_capacity_factor_percent": hours / 87.6},
        )
