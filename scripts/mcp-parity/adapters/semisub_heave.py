"""Parity adapter for the `semisub_heave` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# The tool's fixed RAO grid, 5 to 30 s by 1 s (digitalmodel's default is by 0.5 s, 51 rows; the tool returns
# at most 40 rows). These are inputs to heave_screen, not arithmetic on its result.
PERIODS_S = [float(t) for t in range(5, 31)]


def semisub_heave(a):
    from digitalmodel.naval_architecture.semisub_heave import HeaveInput, heave_screen

    data = dict(a)
    # The tool names members by their position; digitalmodel shares the added mass by name.
    data["members"] = [{"name": f"member {i}", **m} for i, m in enumerate(a["members"])]
    r = heave_screen(HeaveInput.from_dict(data), periods_s=PERIODS_S)
    return {
        "waterplane_area_m2": r.waterplane_area_m2,
        "stiffness_kn_m": r.stiffness_kn_m,
        "added_mass_t": r.added_mass_t,
        "natural_period_s": r.natural_period_s,
        "cancellation_period_s": r.cancellation_period_s,
        "rao_table": [{"period_s": t, "rao_m_m": v} for t, v in zip(r.periods_s, r.rao_m_m)],
    }
