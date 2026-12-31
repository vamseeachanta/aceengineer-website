"""Parity adapter for the `campaign_weather_downtime` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

_CHANNELS = (("hs_m", None), ("tp_s", "tp_s"), ("wind_m_s", "wind_m_s"), ("current_m_s", "current_m_s"))


def _distribution(d):
    # The 95 % year-resampled ranges are not returned by the tool (not_compared).
    return None if d is None else {k: d[k] for k in ("mean", "p50", "p80", "p90")}


def _summary(s):
    return {
        "attempted": s["attempted"],
        "completed": s["completed"],
        "censored": s["censored"],
        "attempted_years": s["attempted_years"],
        "completed_years": s["completed_years"],
        "wait_days": _distribution(s["wait_days"]),
        "length_days": _distribution(s["length_days"]),
        "cost": _distribution(s["cost"]),
    }


def campaign_weather_downtime(a):
    import numpy as np
    import pandas as pd

    from digitalmodel.marine_ops.installation.weather_downtime import Activity, HourlyCampaign

    start = pd.Timestamp(a["first_hour_utc"])
    index = pd.date_range(start, periods=len(a["hs_m"]), freq="h")

    def series(values):
        return pd.Series([np.nan if v is None else v for v in values], index=index, dtype=float)

    channels = {kw: series(a[key]) for key, kw in _CHANNELS if kw and a.get(key) is not None}
    activities = [
        Activity(
            x["name"],
            x["hours"],
            x["hs_limit_m"],
            x.get("interruptible", False),
            x.get("tp_limit_s"),
            x.get("wind_limit_m_s"),
            x.get("current_limit_m_s"),
        )
        for x in a["activities"]
    ]
    r = HourlyCampaign(series(a["hs_m"]), activities, **channels).analyze(
        p80_wait_limit_days=a.get("p80_wait_limit_days"),
        day_rate=a.get("day_rate"),
        resamples=1,
    )
    return {
        "best_months": [int(m) for m in r["best_months"]],
        "best_dates": list(r["best_dates"]),
        "dates_under_limit": r["dates_under_limit"],
        "all_starts": _summary(r["overall"]),
        "by_month": [{"month": int(m), **_summary(s)} for m, s in r["by_month"].items()],
        "wait_hours_by_activity": [
            {"activity": k, "wait_hours": int(v)} for k, v in r["wait_hours_by_activity"].items()
        ],
        "wait_hours_by_limit": [
            {"limit": k, "wait_hours": float(v)} for k, v in r["wait_hours_by_limit"].items()
        ],
    }
