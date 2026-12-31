"""Parity adapter for the `power_path_availability` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def power_path_availability(a):
    from digitalmodel.power.datacenter.critical_power_capacity import power_path_availability as engine

    # The engine refuses an explicit None (digitalmodel #8646): omit n_plus_k when the tool call omits it.
    extra = {"n_plus_k": a["n_plus_k"]} if "n_plus_k" in a else {}
    r = engine(
        unit_ratings=a["unit_ratings_kw"],
        forced_outage_rates=a["forced_outage_rates"],
        load_kw=a["load_kw"],
        **extra,
    )
    # The tool names the outage column with its unit; the engine keeps the unit of the ratings.
    r["capacity_outage_table"] = [
        {"capacity_out_kw": row["capacity_out"], "probability": row["probability"],
         "cumulative_probability": row["cumulative_probability"]}
        for row in r["capacity_outage_table"]
    ]
    # Warnings, notice, review and references are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "notice", "review", "references")}
