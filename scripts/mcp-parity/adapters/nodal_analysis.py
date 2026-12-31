"""Parity adapter for the `nodal_analysis` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def nodal_analysis(a):
    from digitalmodel.production_engineering.ipr_models import (
        FetkovichIpr,
        LinearIpr,
        ReservoirConditions,
        VogelIpr,
    )
    from digitalmodel.production_engineering.nodal_solver import NodalSolver
    from digitalmodel.production_engineering.vlp_correlations import FluidProperties, TubingConfig

    pr = a["pr_psi"]
    # The bubble point and the PI field are not read by these models.
    reservoir = ReservoirConditions(pr, pr, a.get("pi_bopd_psi", 1.0))
    model = a["ipr_model"]
    if model == "linear":
        ipr = LinearIpr(reservoir, a["pi_bopd_psi"])
    elif model == "vogel":
        ipr = VogelIpr(reservoir, a["qmax_bopd"])
    else:
        ipr = FetkovichIpr(reservoir, a["c_coeff"], a["n_exponent"])
    tubing = TubingConfig(a["depth_ft"], a["tubing_id_in"], a["roughness_in"])
    fluid = FluidProperties(a["oil_api"], a["gas_gravity"], a["temp_f"])
    kw = {}
    if "test_quality_score" in a:
        kw["test_quality_score"] = a["test_quality_score"]
    op = NodalSolver().solve(
        ipr, tubing, fluid, a["watercut"], a["gor_scf_bbl"], a["whp_psi"], **kw
    )
    return {
        "q_bopd": op.q_bopd,
        "pwf_psi": op.pwf_psi,
        "q_low_bopd": op.q_low_bopd,
        "q_high_bopd": op.q_high_bopd,
        "confidence": op.confidence.value,
        "q_uncertainty_fraction": op.q_uncertainty_fraction,
        "aof_bopd": ipr.flow_rate(0.0),
    }
