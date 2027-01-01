"""Parity adapter for the `damaged_ship_roll_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def damaged_ship_roll_screen(a):
    from dataclasses import asdict

    from digitalmodel.naval_architecture.damaged_ship_roll import Floodwater, damaged_ship_roll as engine

    args = dict(a)
    args["damping"] = args.pop("damping_ratio")
    args["floodwater"] = Floodwater(**args["floodwater"])
    r = asdict(engine(**args))
    # The warnings and notice are text, not compared; every other key is the Node result key.
    return {k: v for k, v in r.items() if k not in ("warnings", "notice")}
