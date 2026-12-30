"""Parity adapter for the `weight_budget` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def weight_budget(a):
    from digitalmodel.naval_architecture.weight_control import MarginPolicy, RegisterItem, WeightRegister, rollup

    # One revision; the item id is also its description.
    records = tuple(
        RegisterItem(
            item_id=i["id"],
            description=i["id"],
            group_code=i["group"],
            mass_t=i["item_mass_t"],
            vcg_m=i["vcg_m"],
            lcg_m=i["lcg_m"],
            tcg_m=i.get("tcg_m", 0.0),
            status=i["status"],
            revision="A",
        )
        for i in a["items"]
    )
    result = rollup(WeightRegister(a["scheme"], records), MarginPolicy.from_mapping(a["growth"]))
    t = result.total

    def row(g):
        return {
            "group": g.group,
            "group_name": g.name,
            "count": g.count,
            "bare_t": g.mass_t,
            "growth_t": g.margin_t,
            "margined_t": g.margined_t,
            "bare_vcg_m": g.base_vcg_m,
            "bare_lcg_m": g.base_lcg_m,
            "bare_tcg_m": g.base_tcg_m,
            "vcg_m": g.vcg_m,
            "lcg_m": g.lcg_m,
            "tcg_m": g.tcg_m,
        }

    return {
        "margined_weight_t": t.margined_t,
        "bare_weight_t": t.mass_t,
        "growth_t": t.margin_t,
        "vcg_m": t.vcg_m,
        "lcg_m": t.lcg_m,
        "tcg_m": t.tcg_m,
        "bare_vcg_m": t.base_vcg_m,
        "bare_lcg_m": t.base_lcg_m,
        "bare_tcg_m": t.base_tcg_m,
        "item_count": t.count,
        "groups": [row(g) for g in result.groups],
        "semisub_stability_arguments": {"weight_t": t.margined_t, "kg_m": t.vcg_m, "lcg_m": t.lcg_m},
    }
