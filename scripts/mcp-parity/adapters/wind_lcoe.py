"""Parity adapter for the `wind_lcoe` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def wind_lcoe(a):
    from digitalmodel.wind_energy.costing import lcoe_fcr

    return {"lcoe_usd_per_mwh": lcoe_fcr(
        a["capex_usd_per_kw"], a["opex_usd_per_kw_yr"], a["net_energy_mwh_per_mw_yr"],
        a["fixed_charge_rate_percent"] / 100)}  # unit: percent to fraction
