"""Parity adapter for the `buried_pipe_cover_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys.

The engine returns the quantities as a map keyed by item; the tool returns them as a list of
``{item, volume_per_km_m3}`` in the same order. The adapter changes that shape and drops the warnings, assumptions and
upstream-only notes on sand and rock uplift. The website's verdict withholding and source qualifications are tested
separately.
"""

from __future__ import annotations

from collections.abc import Mapping
from itertools import accumulate


def buried_pipe_cover_screen(a):
    """Accept MCP case mappings with finite SI scalars and complete named layers."""
    from digitalmodel.common.validate import finite
    from digitalmodel.subsea.pipeline.cover_screen import buried_pipe_cover_screen as engine

    # Some engine revisions accept null for omitted inputs, invent layer
    # names or reject NumPy integers. Use the engine's shared scalar validator.
    if not isinstance(a, Mapping) or not isinstance(a.get("layers"), list) or not 1 <= len(a["layers"]) <= 8:
        raise ValueError("expected a cover case with one to eight layers")
    args = {k: finite(k, v) for k, v in a.items() if k != "layers"}
    layers = []
    for layer in a["layers"]:
        if not isinstance(layer, Mapping):
            raise ValueError("each layer must be a mapping")
        for key in ("name", "material"):
            if not isinstance(layer.get(key), str) or not layer[key].strip():
                raise ValueError(f"layer {key} must be nonblank text")
        checked = dict(layer)
        for key in ("thickness_m", "submerged_unit_weight_n_per_m3"):
            checked[key] = finite(key, layer.get(key))
        layers.append(checked)
    r = engine(**args, layers=layers)
    out = {k: v for k, v in r.items() if k not in ("warnings", "assumptions", "quantities_per_km_m3")}
    uplift = out["uplift_shear_resistance"]
    # Only the engine reports block weight as available when the clay model cannot apply.
    if "uplift_remoulded_shear_strength_n_per_m2" in a and uplift["status"] == "not established":
        out["download"].pop("available_n_per_m", None)
        out["download"].pop("reason", None)
    uplift.pop("source_status", None)
    for model in uplift.get("models", {}).values():
        model.pop("mobilisation_note", None)
    # Compare the factor and status. The upstream explanation now embeds rounded numbers.
    if "models" in uplift:
        uplift["models"]["schaminee_lower_bound"].pop("reason", None)
    if uplift.get("model") == "rock" and uplift["status"] == "not established":
        # The website has no rock model. Keep the shared status and any
        # unexpected output so new results still surface in the sweep.
        for key in ("model", "reason", "basis", "h_over_d", "particle_size_mm", "particle_size_range_mm", "layer"):
            uplift.pop(key, None)
    out["quantities_per_km"] = [
        {"item": k, "volume_per_km_m3": v} for k, v in r["quantities_per_km_m3"].items()
    ]
    # Only compare the single-density soil model within its domain. The engine
    # still issues verdicts based on one layer when densities vary across the pipe.
    starts = accumulate((layer["thickness_m"] for layer in layers), initial=0)
    weights = {layer["submerged_unit_weight_n_per_m3"] for layer, z in zip(layers, starts)
               if z < args["pipe_outer_diameter_m"] - 1e-12}
    if len(weights) > 1:
        del out["liquefied_backfill"], out["sinking"]
    for key in ("vertical_stability_in_water", "liquefied_backfill", "sinking"):
        if "basis" in out.get(key, {}):
            out[key]["basis"] += " (assumed)"

    # Newer engine releases explain negative uplift factors.
    for model in uplift.get("models", {}).values():
        if model.get("reason", "").startswith("negative f"):
            del model["reason"]
    return out
