"""Parity adapter for the `riser_viv_screen` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations

import csv
import math
import re
import tempfile
from pathlib import Path

SENSITIVITY_FRACTIONS = [0.05, 0.2]  # the tool always reports these two cut-offs


def _finite(value):
    """JSON has no infinity: an unlimited life or margin is null in the tool reply."""
    return None if isinstance(value, float) and math.isinf(value) else value


def _cell(text):
    """A results-CSV cell: blank is None, True/False are booleans, the rest numbers."""
    if text == "":
        return None
    if text in ("True", "False"):
        return text == "True"
    return _finite(float(text))


MODE_COLUMNS = {
    "f_n_Hz": "natural_frequency_hz",
    "Vr_lo": "vr_low",
    "Vr_hi": "vr_high",
    "governing_Vr": "governing_vr",
    "cf_lock_in": "cf_lock_in",
    "il_lock_in": "il_lock_in",
    "A_over_D": "a_over_d",
    "stress_range_MPa": "stress_range_mpa",
    "cycles_per_year": "cycles_per_year",
    "damage_per_year": "damage_per_year",
    "power_in_fraction": "power_in_length_fraction",
    "power_in_U3": "power_in_u3",
}


def _mode(row):
    out = {"mode": int(row["mode"])}
    out.update({name: _cell(row[column]) for column, name in MODE_COLUMNS.items() if column in row})
    return out


def _config(a):
    structure = {
        "length_m": a["length_m"],
        "outer_diameter_m": a["od_m"],
        "inner_diameter_m": a["bore_m"],
        "youngs_modulus_Pa": a["youngs_modulus_mpa"] * 1e6,
        "mass_per_length_kg_m": a["mass_kg_m"],
        "effective_tension_N": a["tension_kn"] * 1e3,
        "boundary": a["boundary"],
    }
    if "hydro_diameter_m" in a:
        structure["hydrodynamic_diameter_m"] = a["hydro_diameter_m"]
    if "current_profile" in a:
        current = {"profile": [{"depth_m": p["depth_m"], "speed_m_s": p["speed_m_s"]} for p in a["current_profile"]]}
    else:
        current = {"speed_m_s": a["current_speed_m_s"]}
    settings = {
        "design_life_years": a["design_life_years"],
        "dff": a["dff"],
        "n_modes": a.get("n_modes", 10),
        "structure": structure,
        "environment": {
            "kinematic_viscosity_m2_s": a["nu_m2_s"],
            "mass_ratio": a["mass_ratio"],
            "damping_ratio": a["damping"],
            "current": current,
            "exposure_fraction": a["exposure"],
        },
        "sn_curve": {"curve": a["sn_class"], "environment": a["sn_env"]},
    }
    if "modal_stress_mpa" in a:
        settings["unit_modal_stress_MPa"] = a["modal_stress_mpa"]
    if "power_in" in a:
        settings["long_riser"] = {"power_in_fraction": a["power_in"],
                                  "sensitivity_fractions": list(SENSITIVITY_FRACTIONS)}
    return {"basename": "riser_viv_screen", "viv_screening": settings}


def _long(block):
    return {
        "power_in_fraction": block["power_in_fraction"],
        "counted_modes": block["counted_modes"],
        "dominant_mode": block["dominant_mode"],
        "unit_modal_stress_mpa": block["unit_modal_stress_MPa"],
        "a_over_d": block["A_over_D"],
        "stress_range_mpa": block["stress_range_MPa"],
        "damage_rate_per_year": block["damage_rate_per_year"],
        "damage_share_of_allowable": block["damage_share_of_allowable"],
        "life_years": _finite(block["life_years"]),
    }


def riser_viv_screen(a):
    from digitalmodel.viv_screening.workflow import router

    cfg = _config(a)
    with tempfile.TemporaryDirectory() as directory:
        cfg["viv_screening"]["output_dir"] = directory
        out = router(cfg)["viv_screening"]
        # The per-mode table is the results CSV the router writes (numbers to 12 significant digits).
        with open(Path(directory) / "riser_viv_screen_viv_screening.csv", encoding="utf-8") as stream:
            rows = list(csv.DictReader(stream))
    first = rows[0]
    result = {
        "screening_pass_fail": out["screening_status"],
        "escalation_required": out["escalation"]["required"],
        # The rule codes; the tool words T6 in its own terms (not_compared in cases/riser_viv_screen.json).
        "escalation_rules": re.findall(r"(?:^|; )(T\d+):", out["escalation"]["reason"] or ""),
        "recommended_tool": out["escalation"]["recommended_tool"],
        "modes_checked": out["modes_checked"],
        "lock_in_count": out["lock_in_count"],
        "cf_lock_in_count": out["cf_lock_in_count"],
        "il_lock_in_count": out["il_lock_in_count"],
        "il_lock_in_unassessed": out["il_lock_in_unassessed"],
        "lock_in_modes": out["lock_in_modes"],
        "critical_mode": out["critical_mode"],
        "critical_vr": out["critical_vr"],
        "damage_rate_per_year": out["screening_damage_rate_per_year"],
        "life_years": _finite(out["screening_life_years"]),
        "required_life_years": out["required_life_years"],
        "dff_margin": _finite(out["dff_margin"]),
        "stability_parameter_ks": out["stability_parameter_Ks"],
        "current_min_m_s": out["current_envelope_m_s"]["minimum"],
        "current_max_m_s": out["current_envelope_m_s"]["maximum"],
        "reynolds_number": _cell(first["reynolds"]),
        "strouhal_number": _cell(first["strouhal"]),
        "modes": [_mode(row) for row in rows],
    }
    if "long_riser_result" in out:
        lr = out["long_riser_result"]
        result["long_riser"] = _long(lr)
        result["long_riser_pass_fail"] = lr["verdict"]
        result["length_over_diameter"] = lr["length_over_diameter"]
        for entry in lr["sensitivity"]:
            label = round(entry["power_in_fraction"] * 100)
            result[f"long_riser_pass_fail_at_{label}_percent"] = entry["verdict"]
        result["power_in_sensitivity"] = [_long(entry) for entry in lr["sensitivity"]]
    return result
