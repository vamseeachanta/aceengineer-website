"""The section and load stages of check_barge_strength, without its rule sizing.

With ``wave_case``, the loads come from box_barge_wave_bending (weight strips only).
"""

from __future__ import annotations


def barge_longitudinal_strength(a):
    from digitalmodel.naval_architecture import barge_longitudinal_strength as barge
    from digitalmodel.naval_architecture.hull_girder_strength import bending_stress_mpa
    from digitalmodel.naval_architecture.hull_girder_deflection import hull_girder_deflection
    from digitalmodel.structural.weld_strength_aisc import utilization

    # Call the same functions as check_barge_strength. Its rule length, block
    # coefficient and rule-derived section requirements do not enter this screen.
    section = barge.section_properties(
        [barge.SectionElement(**row) for row in a["section_elements"]], a["barge_depth_m"]
    )
    case = a.get("wave_case")
    if case is None:
        sw = barge.still_water_from_strips([barge.LoadStrip(**row) for row in a["strips"]])
    else:
        from digitalmodel.naval_architecture.box_barge_wave_bending import (
            WeightStrip,
            box_barge_wave_bending,
        )

        sw = box_barge_wave_bending(
            [WeightStrip(**row) for row in a["strips"]],
            breadth_m=a["barge_breadth_m"],
            depth_m=a["barge_depth_m"],
            water_density_t_m3=a["water_density_t_m3"],
            # The still case ignores the wave after validation; the tool passes these two.
            wave_height_m=a.get("wave_height_m", 0.0),
            wave_length_m=a.get("wave_length_m", a["length_m"]),
            case=case,
        )
    # Keep the signed value and its own engine station together.
    moment, position = max(
        (sw.max_hogging_t_m, sw.x_max_hogging_m),
        (sw.max_sagging_t_m, sw.x_max_sagging_m),
        key=lambda pair: abs(pair[0]),
    )
    moment_kn_m = moment * barge.G_M_S2  # unit: tf m to kN m
    deck = bending_stress_mpa(moment_kn_m, section["sm_deck_m3"])
    bottom = bending_stress_mpa(moment_kn_m, section["sm_keel_m3"])
    deflection = {}
    if a.get("youngs_modulus_gpa") is not None:
        out = hull_girder_deflection(
            sw,
            youngs_modulus_pa=a["youngs_modulus_gpa"] * 1e9,  # unit: GPa to Pa
            second_moment_m4=section["inertia_m4"],
        )
        deflection = {
            "midship_x_m": out.midship_x_m,
            "midship_deflection_m": out.midship_deflection_m,
            "max_deflection_m": out.max_deflection_m,
            "x_max_deflection_m": out.x_max_deflection_m,
            "youngs_modulus_gpa": a["youngs_modulus_gpa"],
        }
    on_wave = {}
    if case is not None:
        eq = sw.equilibrium
        on_wave = {
            "wave_case": eq["case"],
            "wave_height_m": eq["wave_height_m"],
            "wave_length_m": eq["wave_length_m"],
            "mean_draft_m": eq["mean_draft_m"],
            "trim_slope": eq["trim_slope"],
            "min_draft_m": eq["min_draft_m"],
            "max_draft_m": eq["max_draft_m"],
        }
    return {
        **section,
        "displacement_t": sw.displacement_t,
        "max_shear_t": sw.max_shear_t,
        "x_max_shear_m": sw.x_max_shear_m,
        "max_bending_moment_t_m": moment,
        "x_max_bending_moment_m": position,
        "deck_stress_mpa": deck,
        "bottom_stress_mpa": bottom,
        "utilisation": utilization(max(deck, bottom), a["allowable_stress_mpa"]),
        **deflection,
        **on_wave,
    }
