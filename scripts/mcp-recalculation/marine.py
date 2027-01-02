"""Five hand cases per screen. The last case exercises the named bound."""

from math import asinh, atan, degrees, exp, hypot, pi, radians, sqrt, tan, tanh

G0 = 9.80665  # standard gravity, kN per tonne-force


def bollard_pull_required():
    """DNV-OS-C301 B101 and RP-H103 §§3.2.4, 7.2.6. Sum forces in N. Local gravity reaches 9.7 m/s²."""
    for wind, flow, hs, g in [
        (18, 1.3, 2.4, 9.81),
        (12, 0, 0, G0),
        (0, 2, 0, G0),
        (0, 0, 3, G0),
        (10, 2, 1, 9.7),
    ]:
        # Raked barge, then a square bow at the lower gravity bound.
        areas, bow, cd, beam, reflection = [(72, 1, 1), (36, 1.5, 1.1)], 60, 0.8, 24, 0.67
        if g == 9.7:
            areas, bow, cd, beam, reflection = [(100, 1, 1)], 10, 1, 8, 1
        parts = [{"area_m2": a, "shape_coefficient": s, "height_coefficient": h} for a, s, h in areas]
        args = {
            "wind_parts": parts,
            "wind_speed_m_s": wind,
            "current_speed_m_s": flow,
            "bow_area_m2": bow,
            "drag_coefficient": cd,
            "beam_m": beam,
            "hs_m": hs,
            "reflection_coefficient": reflection,
            "tug_efficiency": 0.8,
        }
        if g != G0:
            args["gravity_m_s2"] = g
        # Dynamic pressures use half the air and water densities: air 1.222 kg/m³ from
        # DNV-OS-C301 Ch. 2 Sec. 1 B101 ("P = the air mass density (1.222 kg/m3)"), water 1025 kg/m³.
        air = sum(0.611 * wind**2 * a * s * h for a, s, h in areas)
        water = 512.5 * flow**2 * cd * bow
        drift = 1025 * g * beam * (reflection * hs) ** 2 / 8
        tow = air + water + drift
        forces = {
            "wind_force_tf": air,
            "current_force_tf": water,
            "wave_drift_force_tf": drift,
            "tow_force_tf": tow,
            "required_bollard_pull_tf": tow / 0.8,
        }
        yield args, {key: n / (1000 * G0) for key, n in forces.items()}


def berthing_energy():
    """PIANC WG33 (2002), normal kinetic energy with three modifiers. Approach speed reaches 5 m/s."""
    for v in (0, 0.08, 0.25, 0.7, 5):
        energy = 2400 * v**2 * 1.4 * 0.7 * 0.95 / 2
        yield (
            {
                "displacement_t": 2400,
                "approach_speed_m_s": v,
                "mass_coefficient": 1.4,
                "eccentricity_coefficient": 0.7,
                "softness_coefficient": 0.95,
                "fender_rated_energy_kj": 160,
            },
            {"berthing_energy_kj": energy, "utilisation": energy / 160},
        )


def current_drag():
    """DNV-RP-C205 §6.7.1.5, log interpolation between smooth and rough limits at Re > 10⁶. k/D reaches 0.1."""
    for r in (0.00002, 0.0001, 0.001, 0.01, 0.1):
        # At the geometric midpoint Cd is the arithmetic midpoint.
        cd = 0.65 if r <= 1e-4 else 1.05 if r >= 0.01 else 0.85
        yield (
            {
                "current_speed_m_s": 2,
                "diameter_m": 1.5,
                "roughness_ratio": r,
                "water_density_kg_m3": 1024,
                "kinematic_viscosity_m2_s": 1.2e-6,
            },
            {"drag_n_per_m": 3072 * cd, "drag_coefficient": cd, "reynolds_number": 2.5e6},
        )


def morison_pipe_loads():
    """Morison force on a fixed cylinder and quadratic lift. Velocity reaches −20 m/s."""
    for v, acc in [(2, 1), (-1, 2), (0, -3), (3, -4), (-20, 0)]:
        # D = 0.5 m, so projected area per metre is 0.5 m² and volume is π/16 m³.
        q = 512 * v**2
        drag = (0.6 if v >= 0 else -0.6) * q
        inertia = 128 * pi * acc
        yield (
            {
                "coated_diameter_m": 0.5,
                "water_velocity_m_s": v,
                "water_acceleration_m_s2": acc,
                "water_density_kg_m3": 1024,
                "cd": 1.2,
                "cm": 2,
                "cl": 0.4,
            },
            {
                "drag_n_per_m": drag,
                "inertia_n_per_m": inertia,
                "lift_n_per_m": q / 5,
                "total_horizontal_n_per_m": drag + inertia,
            },
        )


def mooring_catenary():
    """LibreTexts §19.3. Parameterise by suspended length with H/w = 100 m. Total length reaches 50000 m."""
    for s, line in [(40, 250), (75, 90), (120, 120), (240, 300), (400, 50000)]:
        hyp = hypot(100, s)
        yield (
            {
                "horizontal_tension_kn": 98.1,
                "height_m": hyp - 100,
                "length_m": line,
                "submerged_weight_kg_per_m": 100,
            },
            {
                "arc_length_m": s,
                "fairlead_tension_kn": 0.981 * hyp,
                "grounded_length_m": line - s,
                "horizontal_distance_m": 100 * asinh(s / 100),
                "fairlead_angle_deg": degrees(atan(s / 100)),
            },
        )


def sling_tension():
    """Two-leg equilibrium. Resolve half the load vertically. Angle from vertical reaches 0°."""
    for a in (15, 30, 45, 60, 0):
        side = 120 * tan(radians(a))
        yield (
            {"angle_from_vertical_deg": a, "load_kn": 240},
            {
                "tension_per_leg_kn": hypot(120, side),
                "left_horizontal_force_kn": -side,
                "right_horizontal_force_kn": side,
                "vertical_force_per_leg_kn": 120,
            },
        )


def snapback_energy():
    """Hooke's law, area of the load-extension triangle. Load reaches the breaking load."""
    for force in (5, 20, 75, 95, 100):
        # 200 m at 8% strain stretches 16 m at 100 tf.
        stretch = 16 * force / 100
        yield (
            {"line_load_t": force, "line_mbl_t": 100, "line_length_m": 200, "elongation_at_break_percent": 8},
            {"line_stretch_m": stretch, "stored_energy_kj": 0.5 * G0 * force * stretch},
        )


def towline_load():
    """DNV-ST-N001 §11.13.3, Table 11-18 and bridle increment. Pull reaches 1000 tf."""
    for pull, area, factor in [
        (25, "benign", 2),
        (40, "other", 3),
        (70, "other", 2.5),
        (100, "other", 2),
        (1000, "other", 2),
    ]:
        line = pull * factor
        yield (
            {"continuous_bollard_pull_t": pull, "towing_area": area},
            {"required_towline_mbl_t": line, "required_bridle_leg_ulc_t": min(1.25 * line, line + 40)},
        )


def jtube_pull_in():
    """Sliding string on a 90° arc. Neutral buoyancy gives the capstan equation. Friction reaches zero."""
    for mu in (0.05, 0.15, 0.3, 0.55, 0):
        arc = {"kind": "bend", "radius_m": 8, "start_inclination_deg": 0, "end_inclination_deg": 90}
        line = {
            "name": "test",
            "length_m": 20,
            "submerged_weight_kn_m": 0,
            "outer_diameter_m": 0.2,
            "inner_diameter_m": 0.16,
            "bending_stiffness_kn_m2": 100,
        }
        section_modulus = pi * (0.1**4 - 0.08**4) / (4 * 0.1)
        stress = (100 / 8) / section_modulus / 1000
        top = 30 * exp(mu * pi / 2)
        yield (
            {
                "path": [arc],
                "line": [line],
                "friction_coefficient": mu,
                "friction_basis": "synthetic",
                "back_tension_kn": 30,
                "back_tension_basis": "synthetic",
                "radial_clearance_m": 0,
                "radial_clearance_basis": "centreline",
                "allowable_bending_stress_mpa": 100,
                "allowable_basis": "synthetic",
            },
            {
                "peak_bending_stress_mpa": stress,
                "top_tension_kn": top,
                "max_bend_contact_kn_m": top / 8,
                "path_length_m": 4 * pi,
            },
        )


def tank_sloshing_period():
    """API 650 E.4.5.2, first convective mode in SI. Liquid height reaches 0.1 m."""
    for h in (2, 5, 12, 24, 0.1):
        yield (
            {"tank_diameter_m": 24, "liquid_height_m": h},
            {"convective_period_s": sqrt(24 * (1.8 * 0.578) ** 2 / tanh(3.68 * h / 24))},
        )


def wave_number():
    """Airy dispersion. Prescribe wavelength and solve for input period. Depth reaches 12000 m."""
    for length, h in [(100, 1), (70, 7), (120, 30), (80, 300), (180, 12000)]:
        k = 2 * pi / length
        speed = sqrt(9.81 * tanh(h * k) / k)
        yield (
            {"period_s": length / speed, "water_depth_m": h, "gravity_m_s2": 9.81},
            {"wave_number_rad_per_m": k, "wavelength_m": length, "phase_speed_m_s": speed},
        )


def seabed_pressure():
    """Hydrostatics and SI conversions. Column height reaches 12000 m."""
    for h in (0, 10, 80, 3500, 12000):
        p = 101325 + 1025 * 9.81 * h
        yield (
            {"density_kg_m3": 1025, "height_m": h, "gravity_m_s2": 9.81, "surface_pressure_pa": 101325},
            {
                "seabed_pressure_pa": p,
                "seabed_pressure_bar": p / 1e5,
                "seabed_pressure_mpa": p / 1e6,
                "seabed_pressure_psi": p * 0.0254**2 / (0.45359237 * G0),
            },
        )
