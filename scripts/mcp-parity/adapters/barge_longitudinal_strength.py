"""The section and load stages of check_barge_strength, without its rule sizing."""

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
    sw = barge.still_water_from_strips([barge.LoadStrip(**row) for row in a["strips"]])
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
    }
