"""Compare the draft pump, string and well volumes with rig_calcs (#5502)."""


def pump_output_and_system_volumes(arguments):
    from digitalmodel.well.drilling import rig_calcs as rig

    (units, a), = arguments.items()
    if "pump" in a:
        delivery, flow = rig.pump_output(**a["pump"], spm=a["spm"], units=units)
    else:
        delivery = a["volume_per_stroke"]
        flow = rig.flow_from_spm(delivery, a["spm"], units=units)

    rows = [rig.Section(**section) for section in a["sections"]]
    volumes = rig.system_volumes(rows, surface_volume=a["surface_volume"], units=units)
    capacities = []
    for row in rows:
        hole = dict(hole_diameter=row.hole_diameter, washout_factor=row.washout_factor)
        pipe = dict(pipe_od=row.pipe_od, pipe_id=row.pipe_id)
        capacities.append({
            "hole": rig.open_hole_capacity(**hole, units=units),
            "pipe": rig.pipe_capacity(row.pipe_id, units=units),
            "annulus": rig.annular_capacity(**hole, pipe_od=row.pipe_od, units=units),
            "open_end": rig.pipe_displacement(**pipe, units=units),
            "closed_end": rig.pipe_displacement(**pipe, closed_end=True, units=units),
        })
    return {
        "volume_per_stroke": delivery,
        "flow_rate": flow,
        "hole_volume": volumes.hole,
        "pipe_volume": volumes.pipe,
        "annular_volume": volumes.annulus,
        "open_end_displacement": volumes.open_end,
        "closed_end_displacement": volumes.closed_end,
        "total_volume": volumes.total,
        "volume_unit": "bbl" if units == "field" else "m³",
        "volume_per_stroke_unit": "bbl/stroke" if units == "field" else "m³/stroke",
        "flow_rate_unit": "US gal/min" if units == "field" else "L/min",
        "capacity_unit": "bbl/ft" if units == "field" else "m³/m",
        "section_capacities": capacities,
    }
