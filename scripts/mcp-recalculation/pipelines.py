"""Pipe calculations. Keep stresses in MPa unless the particular method uses psi."""

from math import acos, atanh, cos, hypot, pi, sqrt

HEAD_MPA_PER_M = 1025 * 9.81 / 1e6


def section(ratio):
    return {"outside_diameter_m": ratio * 0.016, "wall_thickness_m": 0.016, "smys_mpa": 400}


def burst(ratio):
    # atanh(t/(D-t)) = ln(ro/ri)/2. Thin-wall approximation retains the linear term.
    x = 1 / (ratio - 1)
    return 0.9 * (400 + 520) * (atanh(x) if ratio <= 15 else x)


def collapse(ratio):
    # Sum squared compliances at first yield and at elastic buckling.
    return 1 / hypot(ratio / 800, (1 - 0.3**2) * ratio**3 / 414000)


def pipe_burst():
    """API RP 1111 (2009) §4.3.1, both wall regimes. Last case has zero net pressure and D/t = 15."""
    for ratio, net, kind, scale in [
        (12, 42, "design_pressure", 0.8),
        (16, 39, "incidental_pressure", 0.9),
        (25, 25, "hydrostatic_test", 1),
        (40, 16, "design_pressure", 0.8),
        (15, 0, "design_pressure", 0.8),
    ]:
        p = burst(ratio)
        limit = p * 0.9 * scale
        yield (
            dict(
                **section(ratio),
                smts_mpa=520,
                burst_design_factor=0.9,
                net_internal_pressure_mpa=net,
                pressure_type=kind,
            ),
            {"burst_pressure_mpa": p, "allowable_pressure_mpa": limit, "utilisation": net / limit},
        )


def pipe_combined_loading():
    """API RP 1111 (2009) Eq. 8, resultant of normalised loads. External pressure reaches zero."""
    for r, force, head, kind in [
        (12, 500, 1, "extreme"),
        (18, 800, 2, "hydrotest"),
        (25, -1200, 3, "operational"),
        (32, 0, 4, "extreme"),
        (15, 2500, 0, "operational"),
    ]:
        # Annulus in mm² times N/mm², converted to kN.
        ty = pi * (r - 1) * 16**2 * 0.4
        norm = hypot((25 - head) / burst(r), force / ty)
        yield (
            dict(
                **section(r),
                smts_mpa=520,
                internal_pressure_mpa=25,
                external_pressure_mpa=head,
                effective_tension_kn=force,
                load_condition=kind,
            ),
            {
                "yield_tension_kn": ty,
                "combined_load_ratio": norm,
                "utilisation": norm / (0.9 if kind == "operational" else 0.96),
            },
        )


def pipe_collapse():
    """API RP 1111 (2009) Eqs. 9–12. Compare yield and elastic interaction with head at up to 4000 m."""
    for r, depth in [(12, 500), (23, 1600), (31, 2400), (50, 150), (20, 4000)]:
        pc = collapse(r)
        yield (
            dict(
                **section(r),
                youngs_modulus_mpa=207000,
                poisson_ratio=0.3,
                manufacturing="seamless",
                water_depth_m=depth,
            ),
            {
                "collapse_pressure_mpa": pc,
                "allowable_pressure_mpa": 0.7 * pc,
                "utilisation": depth * HEAD_MPA_PER_M / (0.7 * pc),
            },
        )


def pipe_bending_external_pressure():
    """API RP 1111 (2009) Eqs. 13–15, strain and pressure interaction. D/t reaches 50."""
    for r, strain, flat, install in [
        (15, 0.2, 0.5, True),
        (24, 0.4, 1, False),
        (27, 0.8, 0, True),
        (36, 0.1, 2, False),
        (50, 0.2, 1.5, True),
    ]:
        allowable = 50 / r
        u = (strain * (3.33 if install else 2) / allowable + 3 / (0.7 * collapse(r))) * (1 + flat / 5)
        yield (
            dict(
                **section(r),
                external_pressure_mpa=5,
                internal_pressure_mpa=2,
                bending_strain_percent=strain,
                ovality_percent=flat,
                manufacturing="seamless",
                load_condition="installation" if install else "in_place",
            ),
            {"pure_bending_buckling_strain_percent": allowable, "utilisation": u},
        )


def slay_strain():
    """Outer fibre geometry and API RP 1111 (2009) Eqs. 13–17. Sagbend radius reaches 10D."""
    for radius, depth in [(180, 120), (90, 700), (45, 0), (32, 250), (4, 50)]:
        pressure_fraction = depth * HEAD_MPA_PER_M / (0.7 * collapse(25))
        # εb = 1/50, strain factor 2, round pipe, no amplification.
        yield (
            dict(
                **section(25),
                sagbend_radius_m=radius,
                overbend_radius_m=2 * radius,
                sagbend_water_depth_m=depth,
                overbend_water_depth_m=0,
                ovality_percent=0,
                manufacturing="seamless",
                strain_amplification_factor=1,
                bending_safety_factor=2,
            ),
            {
                "sagbend_strain": 0.2 / radius,
                "overbend_strain": 0.1 / radius,
                "sagbend_allowable_strain": (1 - pressure_fraction) / 100,
                "sagbend_utilisation": 20 / radius + pressure_fraction,
                "overbend_utilisation": 10 / radius,
            },
        )


def propagating_buckle():
    """API RP 1111 (2009) §4.3.2.3, propagation and 80% arrestor threshold. Water density reaches 1100 kg/m³."""
    for r, rho in [(16, 1000), (20, 1020), (25, 1025), (35, 1040), (40, 1100)]:
        p = 9600 / r**2.4
        h = p * 1e6 / (9.81 * rho)
        yield (
            dict(**section(r), water_depth_m=500, seawater_density_kg_m3=rho),
            {
                "propagating_buckle_pressure_mpa": p,
                "transition_water_depth_m": h,
                "arrestor_water_depth_limit_m": 0.8 * h,
                "external_to_arrestor_limit_ratio": 625 / h,
            },
        )


def ovality_collapse():
    """EPRG (2022) §3.1 Eq. 3. Trigonometric cubic solution. Initial ovality reaches 5%."""
    for r, f in [(16, 0), (24, 0.002), (30, 0.01), (42, 0.035), (35, 0.05)]:
        elastic, plastic = 414000 / (0.91 * r**3), 800 / r
        # p = x + a gives x³ - 3b² x + c = 0. The middle root is the physical one.
        a = elastic / 3
        linear = plastic * (plastic + elastic * f * r)
        b = sqrt(a * a + linear / 3)
        c = elastic * plastic**2 - a * linear - 2 * a**3
        angle = acos(-c / (2 * b**3)) / 3
        root = a + 2 * b * cos(angle - 2 * pi / 3)
        yield (
            dict(**section(r), youngs_modulus_mpa=207000, poisson_ratio=0.3, ovality_fraction=f),
            {
                "collapse_pressure_mpa": root,
                "elastic_collapse_pressure_mpa": elastic,
                "plastic_collapse_pressure_mpa": plastic,
            },
        )


def pipe_pressure_containment_dnv():
    """DNV F101 §5 containment model, low-class test assumption. Fabrication deduction reaches 50%."""
    for grade, tol, uts, temp in [
        ("low", 0, 520, 0),
        ("normal", 12.5, 440, 0),
        ("high", 10, 490, 10),
        ("low", 15, 450, 20),
        ("normal", 50, 530, 5),
    ]:
        factor = {"low": 1.046 * 1.03, "normal": 1.138, "high": 1.308}[grade]
        wall = 16 * (1 - tol / 100) - 2
        stress = 0.96 * min(400 - temp, (uts - temp) / 1.15)
        p = 4 * stress / (sqrt(3) * (400 / wall - 1))
        yield (
            dict(
                **section(25),
                smts_mpa=uts,
                safety_class=grade,
                fabrication_tolerance_pct=tol,
                temperature_derating_mpa=temp,
                corrosion_allowance_m=0.002,
            ),
            {"t1_m": wall / 1000, "burst_resistance_mpa": p, "maop_mpa": p / (1.1 * 1.15 * factor)},
        )


def corrosion_capacity():
    """DNV-RP-F101 Part B, axial defect. Depth reaches 85% of wall."""
    for loss, length, temp in [(0, 8, 20), (0.1, 2, 50), (0.25, 7, 80), (0.4, 18, 40), (0.425, 40, 30)]:
        strength_loss = 3000 if temp > 50 else 0
        intact = (74000 - strength_loss) / 19.5
        q = sqrt(1 + 0.031 * length**2)
        yield (
            {
                "outside_diameter_in": 20,
                "wall_thickness_in": 0.5,
                "smts_psi": 74000,
                "pipe_temperature_c": temp,
                "smts_reduction_psi": strength_loss,
                "defect_depth_in": loss,
                "defect_length_in": length,
            },
            {
                "intact_pressure_psi": intact,
                "Q": q,
                "capacity_pressure_psi": intact * (0.5 - loss) / (0.5 - loss / q),
            },
        )


def pipe_wall_thickness():
    """ASME B31.1, B31.3 §304.1.2, B31.4 and B31.8 straight pipe equations in that order. Mill deduction reaches 30%."""
    for pressure, loss in [(2, 0), (5, 0.05), (12, 0.125), (20, 0.15), (24, 0.3)]:
        # Solve for t from hoop equilibrium on the effective diameter D-2Yt.
        walls = [(300 / (2 * stress / pressure + 0.8) + 2) / (1 - loss) for stress in (125, 120 * 0.9)]

        # Liquid and gas pipeline equations use nominal D with the stated design factors.
        walls += [150 * pressure / (350 * 0.72) + 2, 150 * pressure / (350 * 0.6 * 0.9) + 2]
        expected = {f"codes.{i}.nominal_thickness_mm": t for i, t in enumerate(walls)}
        expected["governing_nominal_thickness_mm"] = max(walls)
        yield (
            {
                "design_pressure_mpa": pressure,
                "outside_diameter_mm": 300,
                "corrosion_allowance_mm": 2,
                "mill_undertolerance_fraction": loss,
                "smys_mpa": 350,
                "smts_mpa": 500,
                "b31_1": {
                    "allowable_stress_mpa": 125,
                    "joint_efficiency": 1,
                    "weld_strength_factor": 1,
                    "y": 0.4,
                },
                "b31_3": {
                    "allowable_stress_mpa": 120,
                    "quality_factor": 0.9,
                    "weld_strength_factor": 1,
                    "y": 0.4,
                },
                "b31_4": {"design_factor": 0.72, "joint_factor": 1},
                "b31_8": {"design_factor": 0.6, "joint_factor": 1, "temperature_derating_factor": 0.9},
            },
            expected,
        )


def thermal_growth():
    """OpenStax University Physics 2 §1.3, constant thermal expansion. Temperature change reaches −300 °C."""
    for dt in (-50, 0, 40, 175, -300):
        yield (
            {"length_m": 750, "expansion_coefficient_per_c": 12e-6, "temperature_change_c": dt},
            {"thermal_strain": dt * 12e-6, "free_growth_mm": 9 * dt, "free_growth_m": 0.009 * dt},
        )


def submerged_pipe_weight():
    """DNV-RP-F109 §§1.5, 2.3, mass balance with Archimedes buoyancy. Coating reaches zero thickness."""
    for coat, fluid in [(0.005, 0), (0.02, 800), (0.04, 1000), (0.08, 1200), (0, 0)]:
        # Concentric disks. At each radius add the density jump times the area.
        radius = 0.2 + coat
        mass = pi * ((fluid - 7850) * 0.19**2 + (7850 - 2400) * 0.2**2 + (2400 - 1025) * radius**2)
        yield (
            {
                "outside_diameter_m": 0.4,
                "wall_thickness_m": 0.01,
                "steel_density_kg_m3": 7850,
                "coating_density_kg_m3": 2400,
                "coating_thickness_m": coat,
                "contents_density_kg_m3": fluid,
                "water_density_kg_m3": 1025,
            },
            {"submerged_weight_n_per_m": 9.81 * mass, "coated_diameter_m": 2 * radius},
        )


def stability_weight():
    """DNV-RP-F109 §3.6.2, lateral and uplift equilibrium. Horizontal load reaches zero."""
    for drag, lift, passive in [(100, 50, 0), (200, 150, 25), (400, 0, 250), (150, 80, 210), (0, 120, 0)]:
        # γ = 1.2, μ = 0.5. Only positive residual horizontal demand needs friction.
        w = 1.2 * lift + 2 * max(0, 1.2 * drag - passive)
        yield (
            dict(
                submerged_weight_n_per_m=600,
                horizontal_peak_n_per_m=drag,
                lift_peak_n_per_m=lift,
                mu_soil=0.5,
                gamma_sc=1.2,
                passive_resistance_n_per_m=passive,
                **({"passive_resistance_basis": "prior_loading"} if passive else {}),
            ),
            {
                "required_weight_n_per_m": w,
                "weight_margin_n_per_m": 600 - w,
                "lateral_utilisation": (1.2 * drag + 0.6 * lift) / (300 + passive),
                "vertical_utilisation": lift / 500,
            },
        )
