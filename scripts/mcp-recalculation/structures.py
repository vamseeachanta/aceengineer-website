"""Hydrostatics, foundation, fatigue and integrity examples."""

from math import ceil, exp, hypot, log, pi, sin, sqrt


def semisub_stability():
    """SNAME PNA I Ch. II. Centred intact boxes, no trim, parallel axes. KG reaches the keel (0 m)."""
    for shape, draft, kg in [
        ("ring", 14, 16),
        ("twin", 17, 15),
        ("ring", 20, 19),
        ("twin", 12, 13),
        ("ring", 10, 0),
    ]:
        # Pontoons 6 m deep. Ring plan is the difference between two rectangles.
        plan = 60 * 50 - 40 * 30 if shape == "ring" else 2 * 60 * 10
        columns = 400 * (draft - 6)
        volume = plan * 6 + columns
        kb = (plan * 18 + columns * (draft + 6) / 2) / volume
        gmt, gml = [kb - kg + 400 * (offset**2 + 100 / 12) / volume for offset in (20, 25)]
        yield (
            {
                "pontoon": shape,
                "columns_m": [10, 10, 50, 40, 32],
                "pontoon_m": [10, 6],
                "draft_m": draft,
                "weight_t": volume * 1.025,
                "kg_m": kg,
            },
            {
                "intact.displacement_t": volume * 1.025,
                "intact.kb_m": kb,
                "intact.gm_trans_m": gmt,
                "intact.gm_long_m": gml,
            },
        )


def semisub_heave():
    """Faltinsen Chs. 3–4, deep water, damped oscillator and integrated face pressure at 15 s. Added mass reaches zero."""
    g = 9.80665
    stiffness = 100 * 1.025 * g
    w = 2 * pi / 15
    k = w * w / g
    for added in (100, 250, 600, 900, 0):
        # One column over a wider base. Integrate cos(kx) across each horizontal face.
        base = {"length_m": 20, "width_m": 20, "z_bottom_m": -15, "z_top_m": -10, "x_m": 0, "y_m": 0}
        column = {"length_m": 10, "width_m": 10, "z_bottom_m": -10, "z_top_m": 8, "x_m": 0, "y_m": 0}
        mass = 1.025 * (400 * 5 + 100 * 10)
        c = sin(5 * k) / (5 * k)
        b = sin(10 * k) / (10 * k)
        force = stiffness * (c * exp(-10 * k) + 4 * b * (exp(-15 * k) - exp(-10 * k)))
        force -= b * added * w * w * exp(-12.5 * k)
        dynamic = hypot(stiffness - (mass + added) * w * w, 250 * w)
        yield (
            {"members": [base, column], "mass_t": mass, "added_mass_t": added, "damping_kn_s_m": 250},
            {
                "stiffness_kn_m": stiffness,
                "natural_period_s": 2 * pi * sqrt((mass + added) / stiffness),
                "rao_table.10.rao_m_m": abs(force) / dynamic,
            },
        )


def pile_axial_capacity_clay():
    """API RP 2GEO §8.1.3, closed pile. Strength ratios span the adhesion cap and both exponents. Length reaches 100 m."""
    for strength, overburden, length in [
        (15, 100, 10),
        (40, 100, 26),
        (80, 80, 40),
        (100, 50, 60),
        (120, 30, 100),
    ]:
        r = overburden / strength
        adhesion = min(1, 0.5 * sqrt(r)) if r >= 1 else 0.5 * sqrt(sqrt(r))
        tip = 9 * strength * pi * 0.6**2
        shaft = 2 * pi * 0.6 * length * strength * adhesion
        yield (
            {
                "outside_diameter_m": 1.2,
                "embedded_length_m": length,
                "undrained_shear_strength_kpa": strength,
                "effective_overburden_kpa": overburden,
                "bearing_capacity_factor": 9,
                "tip_condition": "closed",
            },
            {
                "alpha": adhesion,
                "shaft_friction_kn": shaft,
                "end_bearing_kn": tip,
                "total_capacity_kn": shaft + tip,
            },
        )


def mudmat_bearing_capacity():
    """Brinch Hansen (1970), undrained surface mat, eccentric vertical load. Width reaches 0.1 m."""
    for width, offset, su in [(3, 0.3, 12), (4, -0.25, 8), (6, 0, 20), (8, 1, 25), (0.1, 0, 5)]:
        effective = width - 2 * abs(offset)
        area = effective * 8
        pressure = (2 + pi) * su * (1 + effective / 40)
        yield (
            {
                "width_b_m": width,
                "length_l_m": 8,
                "embedment_depth_m": 0,
                "condition": "undrained",
                "submerged_unit_weight_kn_m3": 9,
                "vertical_load_kn": 100,
                "moment_knm": offset * 100,
                "undrained_shear_strength_kpa": su,
            },
            {
                "vertical_capacity_kn": area * pressure,
                "sliding_capacity_kn": area * su,
                "bearing_utilisation": 100 / (area * pressure),
            },
        )


def sn_fatigue_life():
    """DNV-RP-C203 (2011) §2.4, Table 2-1, D in air. Two-bin Miner sum, both slopes. Thickness reaches 200 mm."""
    for t in (16, 25, 40, 80, 200):
        # The lower bin stays below the knee even after thickness correction.
        correction = max(1, t / 25) ** 0.2
        bins = [{"stress_range_mpa": 30, "cycles": 50000}, {"stress_range_mpa": 100, "cycles": 2500}]
        damage = 50000 * (30 * correction) ** 5 / 10**15.606 + 2500 * (100 * correction) ** 3 / 10**12.164
        yield (
            {
                "detail_class": "D",
                "environment": "air",
                "thickness_mm": t,
                "stress_histogram": bins,
                "histogram_period_years": 2,
                "design_life_years": 30,
                "allowable_damage": 0.5,
            },
            {"miner_damage_over_design_life": 15 * damage, "fatigue_life_years": 1 / damage},
        )


def cathodic_protection_anode_design():
    """DNV-RP-B401 (2010) §§7.7–7.9, long stand-off Al anodes. Resistivity reaches 1 Ω m."""
    for rho, life in [(0.2, 5), (0.25, 20), (0.3, 35), (0.4, 10), (1, 2)]:
        # 2000 m² times 0.18, 0.10, 0.15 A/m² at 10%, 20%, 40% exposure.
        mass = 40 * life * 365 * 24 / (2000 * 0.8)
        # 32 kg remaining at 2750 kg/m³. Assume a cylinder with 10% length loss.
        radius = sqrt(32 / (2750 * pi * 1.8))
        fresh = rho * (log(80) - 1) / (4 * pi)
        depleted = rho * (log(7.2 / radius) - 1) / (3.6 * pi)
        number = ceil(max(mass / 160, 36 * fresh / 0.25, 120 * depleted / 0.25))
        yield (
            {
                "component": "structure",
                "b401_edition": "2010",
                "surface_area_m2": 2000,
                "initial_current_density_ma_m2": 180,
                "mean_current_density_ma_m2": 100,
                "final_current_density_ma_m2": 150,
                "initial_coating_breakdown_factor": 0.1,
                "mean_coating_breakdown_factor": 0.2,
                "final_coating_breakdown_factor": 0.4,
                "design_life_years": life,
                "seawater_resistivity_ohm_m": rho,
                "anode_type": "stand_off",
                "anode_net_mass_kg": 160,
                "anode_length_m": 2,
                "anode_equivalent_radius_m": 0.1,
                "anode_utilisation_factor": 0.8,
            },
            {
                "number_of_anodes": number,
                "required_total_net_anode_mass_kg": mass,
                "one_anode.initial_resistance_ohm": fresh,
                "one_anode.final_resistance_ohm": depleted,
            },
        )


def casing_kick_tolerance():
    """Static shoe pressure balance, vertical annulus. Kick intensity reaches 0 ppg. Code clause not established."""
    for kick in (0.4, 1, 1.6, 2, 0):
        # 2 ppg headroom over 8000 ft, 10 ppg density contrast.
        height = max(0, (16000 - 10000 * kick) / 10)
        # π/4 × square inches × 12 in/ft divided by 42 gallons of 231 in³.
        volume = height * (12.25**2 - 5**2) * pi / (77 * 42)
        yield (
            {
                "shoe_depth_ft": 8000,
                "section_bottom_depth_ft": 10000,
                "pore_emw_at_bottom_ppg": 12,
                "trip_margin_ppg": 0.5,
                "fracture_emw_at_shoe_ppg": 14.5,
                "kick_margin_ppg": 1,
                "kick_intensity_ppg": kick,
                "influx_density_ppg": 2.5,
                "hole_diameter_in": 12.25,
                "pipe_diameter_in": 5,
                "minimum_volume_bbl": 20,
            },
            {"shoe_margin_psi": 0.052 * 16000, "influx_height_ft": height, "kick_tolerance_bbl": volume},
        )
