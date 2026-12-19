"""Parity adapter for the `sn_fatigue_life` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def sn_fatigue_life(a):
    from digitalmodel.fatigue.weld_fatigue_quickcheck import (
        StressBin,
        weld_fatigue_quickcheck,
    )

    r = weld_fatigue_quickcheck(
        [StressBin(b["stress_range_mpa"], b["cycles"]) for b in a["stress_histogram"]],
        a["detail_class"],
        environment=a["environment"],
        thickness_mm=a["thickness_mm"],
        design_life_years=a["design_life_years"],
        block_years=a["histogram_period_years"],
        allowable_damage=a["allowable_damage"],
    )
    # The Node tool lists only occupied bins; digitalmodel returns the same rows.
    occupied = r.bins[r.bins["cycles"] > 0]
    return {
        "pass_fail": r.pass_fail,
        "miner_damage_over_design_life": r.total_damage,
        "allowable_damage": r.allowable_damage,
        "bins": [
            {
                "thickness_corrected_stress_range_mpa": x.applied_stress_range,
                "allowable_cycles": x.allowable_cycles,
                "damage_per_histogram_period": x.damage,
            }
            for x in occupied.itertuples()
        ],
    }
