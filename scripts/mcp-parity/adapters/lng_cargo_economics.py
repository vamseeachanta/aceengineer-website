"""Parity adapter for the `lng_cargo_economics` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

# Tool argument -> engine input name, by engine group. The tool names are shorter for the tools/list budget.
PLANT = {"capacity_mtpa": "capacity_mtpa", "utilisation": "utilisation", "mmbtu_per_t": "mmbtu_per_tonne",
         "capex_usd": "capex_usd", "fuel_share": "fuel_share_of_feed", "om_usd_per_mmbtu": "om_usd_per_mmbtu",
         "contracted_share": "contracted_share", "term_years": "contract_years", "discount_rate": "discount_rate"}
PRICES = {"hh_usd_per_mmbtu": "henry_hub_usd_per_mmbtu", "hh_slope": "hh_multiplier",
          "fee_usd_per_mmbtu": "fixed_fee_usd_per_mmbtu"}
SHIP = {"cargo_m3": "cargo_m3", "fill": "fill", "density_kg_m3": "lng_density_kg_m3",
        "charter_usd_per_d": "charter_usd_per_day", "boil_off_per_d": "boil_off_per_day"}
ROUTE = {"one_way_days": "one_way_days", "port_canal_usd": "port_and_canal_usd",
         "des_price_usd_per_mmbtu": "destination_price_usd_per_mmbtu"}


def _cited(value):
    # The engine wants a source for each value; the tool takes the user's numbers.
    return {"value": value, "source": "tool argument"}


def _group(a, names):
    return {engine: _cited(a[tool]) for tool, engine in names.items() if tool in a}


def lng_cargo_economics(a):
    from digitalmodel.economics.lng_export_economics import _finite, run_inputs

    inputs = {
        "plant": _group(a, PLANT),
        "prices": _group(a, PRICES),
        "ship": _group(a, SHIP),
        "routes": [{"name": "route", **_group(a, ROUTE)}],
        "fee_cases": [_cited(a["fee_usd_per_mmbtu"])],
    }
    out = _finite(run_inputs(inputs))
    payback = out["payback"][0]
    del payback["label"]  # the tool takes one fee, without a label
    return {
        "annual_mmbtu": out["annual_mmbtu"],
        "cargo_loaded_mmbtu": out["cargo_loaded_mmbtu"],
        "cargoes_per_year": out["cargoes_per_year"],
        "operating_cost": out["operating_cost"],
        "contracted_mmbtu_per_year": out["contracted_mmbtu_per_year"],
        "sales": out["sales"],
        "breakeven": out["breakeven"],
        "route": out["routes"][0],
        "payback": payback,
    }
