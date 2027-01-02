"""Parity adapter for the `energization_readiness_check` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def energization_readiness_check(a):
    from digitalmodel.power.datacenter.commissioning import energization_readiness_check as engine

    # The tool's shorter input names (kept short for the tools/list size limit) -> the engine's argument names.
    names = {
        "records_present": "test_records_present",
        "ground_ohm": "grounding_resistance_ohm",
        "protection_set": "protection_settings_set",
        "ground_limit_ohm": "ground_resistance_limit_ohm",
        "safe_work_confirmed": "safe_work_condition_confirmed",
    }
    args = {names.get(k, k): v for k, v in a.items()}
    # The tool leaves ground_ohm out when no measurement exists; the engine takes None for that.
    args.setdefault("grounding_resistance_ohm", None)
    r = engine(**args)
    # The input echo, the method references, the screening notice and the empty review block are not compared;
    # the equipment type is the one input the tool returns. Every other key is the Node result key.
    out = {"equipment_type": r["inputs"]["equipment_type"]}
    out.update({k: v for k, v in r.items() if k not in ("inputs", "method_references", "screening_notice", "review")})
    # is_signoff is renamed sign_off: it is always false and is not a pass or fail verdict.
    out["sign_off"] = out.pop("is_signoff")
    # gaps is returned as readiness_gaps: the report table holds "gaps" for ownership history.
    out["readiness_gaps"] = out.pop("gaps")
    # The engine's warnings (a measured ground value recorded but not screened, digitalmodel #9722) are returned as
    # result.screening_warnings and compared; the tool also repeats them in its envelope warnings.
    out["screening_warnings"] = out.pop("warnings")
    return out
