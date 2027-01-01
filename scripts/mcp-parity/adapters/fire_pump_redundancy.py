"""Run the digitalmodel fire pump screen at the supplied discharge duty."""


def fire_pump_redundancy(a):
    from digitalmodel.foam_system.pump_redundancy import (
        FireWaterDemand,
        FireWaterPumpSystem,
        PumpRedundancyCriteria,
        screen_pump_redundancy,
    )
    from digitalmodel.foam_system.sizing import Citation
    from digitalmodel.process_piping.hydraulics import GRAVITY_M_S2

    # unit: discharge pressure [kPa] to head [m], as in floater_screen.fire_water_demand.
    head = a["pump_discharge_pressure_kpa"] * 1000 / (a["density_kg_m3"] * GRAVITY_M_S2)
    demand = FireWaterDemand.from_units(
        flow=a["demand_m3_h"], flow_unit="m3/h", head=head, head_unit="m",
        citation=Citation(standard="Deckhand", edition="example", clause="fire_water_demand"),
    )
    systems = [
        FireWaterPumpSystem.from_units(
            name=p["name"], flow=p["flow_m3_h"], flow_unit="m3/h", head=p["head_m"], head_unit="m",
            common_mode=p["common_mode"], citation=Citation(**p["basis"]),
        )
        for p in a["pump_systems"]
    ]
    basis = Citation(**a["redundancy_basis"])
    criteria = PumpRedundancyCriteria(
        standard=basis.standard, edition=basis.edition, status="project",
        required_independent_systems=a["required_independent_systems"],
        capacity_fraction=a["capacity_fraction"], citation=basis,
    )
    check = screen_pump_redundancy(demand, systems, criteria)
    return {
        "pump_redundancy": {
            "required_flow_m3_h": check.required_flow_lpm * 60 / 1000,  # unit: L/min to m3/h
            "required_head_m": check.demand.head_m,
            "independent_set": list(check.independent_set),
            "meets_requirement": check.meets_requirement,
            "shortfall": check.shortfall,
            "common_mode_pairs": [[x, y, list(keys)] for x, y, keys in check.common_mode_pairs],
            "criteria": criteria.citation.label(),
        }
    }
