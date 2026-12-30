"""Parity adapter for the `rainflow_cycle_count` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import math


def rainflow_cycle_count(a):
    from digitalmodel.fatigue.rainflow import rainflow_count, stress_histogram

    counts = rainflow_count(a["stress_history_mpa"])
    ranges = [float(v) for v in counts["stress_range"]]
    width = a.get("bin_width_mpa")
    if width is None:
        hist = stress_histogram(counts)  # digitalmodel default: 20 equal bins over the counted ranges
    else:
        # The tool's edges: from 0 in steps of the width, up to the first edge at or above the largest range.
        n = max(1, math.ceil(max(ranges) / width))
        while n * width < max(ranges):  # n x width can round below the largest range
            n += 1
        hist = stress_histogram(counts, bin_edges=[k * width for k in range(n + 1)])
    rows = list(zip(ranges, counts["mean_stress"], counts["cycles"]))
    full = sum(1 for _, _, c in rows if c == 1.0)
    return {
        "cycles": [
            {"stress_range_mpa": float(r), "mean_stress_mpa": float(m), "count": float(c)} for r, m, c in rows
        ],
        "full_cycles": full,
        "half_cycles": len(rows) - full,
        "stress_histogram": [
            {"stress_range_mpa": float(s), "cycles": float(c)}
            for s, c in zip(hist["stress_range"], hist["cycles"])
        ],
    }
