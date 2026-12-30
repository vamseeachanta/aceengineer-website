"""Parity adapter for the `ballast_time` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def ballast_time(a):
    from digitalmodel.process_piping.floater_screen import ballast_time as engine

    args = dict(a)
    # The tool names the engine's volume_m3 transfer_volume_m3 (the shared report label volume_m3 is a displaced volume).
    args["volume_m3"] = args.pop("transfer_volume_m3")
    r = engine(**args)
    # The tool ports time and duty only; the list-and-trim block (not established without list_trim) and the
    # basis text are not compared.
    return {"transfer_volume_m3": r["volume_m3"], **{k: r[k] for k in ("number_of_pumps", "pump_flow_m3_h", "time_h")}}
