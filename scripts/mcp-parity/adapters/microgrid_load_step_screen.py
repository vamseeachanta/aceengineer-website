"""Parity adapter for the `microgrid_load_step_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

from numbers import Integral
from operator import index


def microgrid_load_step_screen(a):
    from digitalmodel.power.generation_screens import microgrid_load_step_screen as engine

    # Fixture arguments are JSON numbers. Omit optional fields to use their defaults.
    if any(value is None for value in a.values()):
        raise ValueError("Omit missing microgrid inputs instead of supplying null")
    # Convert NumPy integers losslessly. timedelta64 is Integral but has no
    # integer index. Leave native types (including bool) to the engine's checks.
    args = {k: index(v) if isinstance(v, Integral) and not isinstance(v, int) else v for k, v in a.items()}
    r = engine(**args)
    # With Tg the screen sizes the retained step even if the original governor saturates.
    if "nadir_limit_hz" in a and "governor_time_constant_s" not in a:
        r["load_shed_lower_bound_mw"] = r["load_shed_required_mw"]
        r["load_shed_required_mw"] = None
    return {k: v for k, v in r.items() if k not in ("warnings", "references", "review", "screening_notice")}
