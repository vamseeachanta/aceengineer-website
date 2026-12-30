"""Compare the three fluid trips and ECD with the two rig-site functions."""


def circulation_time_and_ecd(arguments):
    from digitalmodel.well.drilling import rig_calcs

    (units, a), = arguments.items()
    times = rig_calcs.circulation_times(
        a["pipe_volume"], a["annular_volume"], a["volume_per_stroke"], a["spm"],
        return_line_volume=a["return_line_volume"],
    )
    density = rig_calcs.ecd(
        a["mud_weight"], a["tvd"], a["annular_pressure_loss"], units=units,
    )
    return {
        "surface_to_bit_strokes": times.surface_to_bit.strokes,
        "surface_to_bit_min": times.surface_to_bit.minutes,
        "bottoms_up_strokes": times.bottoms_up.strokes,
        "bottoms_up_min": times.bottoms_up.minutes,
        "lag_strokes": times.lag.strokes,
        "lag_min": times.lag.minutes,
        "ecd": density,
        "ecd_unit": "ppg" if units == "field" else "kg/m³",
    }
