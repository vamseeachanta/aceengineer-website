/**
 * On-Bottom Stability Calculator Engine
 *
 * Pure calculation functions for subsea pipeline on-bottom stability
 * per DNV-RP-F109 (absolute stability method).
 * No DOM dependencies — suitable for unit testing and browser use.
 *
 * Exports:
 *   hydrodynamicForcePerMeter, liftForcePerMeter, submergedWeightPerMeter,
 *   absoluteStabilityCheck, obsPipeline
 *
 * References:
 *   DNV-RP-F109 — On-Bottom Stability Design of Submarine Pipelines
 *   Eq 3.1: Hydrodynamic force (drag + inertia)
 *   Eq 3.2: Lift force
 *   Eq 4.1: Absolute stability criterion
 */

'use strict';

/**
 * Hydrodynamic (inline) force per unit length.
 * F_H = 0.5 * rho_w * D * C_D * U * |U| + (pi/4) * rho_w * D^2 * C_M * a
 *
 * @param {number} rho_w  Seawater density (kg/m^3)
 * @param {number} D      Outer diameter including coating (m)
 * @param {number} U      Near-seabed flow velocity (m/s)
 * @param {number} a      Near-seabed flow acceleration (m/s^2)
 * @param {number} C_D    Drag coefficient (-)
 * @param {number} C_M    Inertia coefficient (-)
 * @returns {number} Hydrodynamic force per meter (N/m)
 */
function hydrodynamicForcePerMeter(rho_w, D, U, a, C_D, C_M) {
  var drag = 0.5 * rho_w * D * C_D * U * Math.abs(U);
  var inertia = (Math.PI / 4) * rho_w * D * D * C_M * a;
  return drag + inertia;
}

/**
 * Lift force per unit length.
 * F_L = 0.5 * rho_w * D * C_L * U^2
 *
 * @param {number} rho_w  Seawater density (kg/m^3)
 * @param {number} D      Outer diameter including coating (m)
 * @param {number} U      Near-seabed flow velocity (m/s)
 * @param {number} C_L    Lift coefficient (-)
 * @returns {number} Lift force per meter (N/m)
 */
function liftForcePerMeter(rho_w, D, U, C_L) {
  return 0.5 * rho_w * D * C_L * U * U;
}

/**
 * Submerged weight per unit length.
 * Accounts for steel pipe, coating, contents, and displaced seawater.
 *
 * @param {number} D_outer       Pipe outer diameter (m)
 * @param {number} t_wall        Pipe wall thickness (m)
 * @param {number} rho_steel     Steel density (kg/m^3)
 * @param {number} rho_coat      Coating density (kg/m^3)
 * @param {number} t_coat        Coating thickness (m)
 * @param {number} rho_contents  Contents density (kg/m^3)
 * @param {number} rho_w         Seawater density (kg/m^3)
 * @returns {number} Submerged weight per meter (N/m), positive = sinks
 */
function submergedWeightPerMeter(D_outer, t_wall, rho_steel, rho_coat, t_coat, rho_contents, rho_w) {
  var D_inner = D_outer - 2 * t_wall;
  var A_steel = (Math.PI / 4) * (D_outer * D_outer - D_inner * D_inner);
  var D_coated = D_outer + 2 * t_coat;
  var A_coat = (Math.PI / 4) * (D_coated * D_coated - D_outer * D_outer);
  var A_contents = (Math.PI / 4) * D_inner * D_inner;
  var A_displaced = (Math.PI / 4) * D_coated * D_coated;

  var W_dry = (A_steel * rho_steel + A_coat * rho_coat + A_contents * rho_contents) * 9.81;
  var buoyancy = A_displaced * rho_w * 9.81;
  return W_dry - buoyancy;
}

/**
 * Absolute stability check in the form of the MCP tool stability_weight and
 * digitalmodel absolute_stability_margin (DNV-RP-F109, October 2010 as
 * amended November 2011, Eqs. 3.38 and 3.39), with gamma = 1 by default:
 *   lateral  = gamma * (F_H + mu * F_L) / (mu * W_s)
 *   vertical = gamma * F_L / W_s
 * Stable when both are at most 1.0. With no passive resistance the lateral
 * value is never below the vertical one, so it is the reported utilisation.
 * The earlier form F_H / (mu * (W_s - F_L)) passed and failed at the same
 * point but read lower below 1.0 (PRO-100, 20 December 2026).
 * @param {number} W_s   Submerged weight per meter (N/m)
 * @param {number} F_H   Hydrodynamic force per meter (N/m)
 * @param {number} F_L   Lift force per meter (N/m)
 * @param {number} mu    Soil friction coefficient (-)
 * @param {number} [gamma=1] Safety factor gamma for the case (-)
 * @returns {object} { utilisation, lateral_utilisation, vertical_utilisation, is_stable, details }
 */
function absoluteStabilityCheck(W_s, F_H, F_L, mu, gamma) {
  if (gamma === undefined || gamma === null) { gamma = 1; }
  if (W_s <= 0) {
    return {
      utilisation: Infinity, lateral_utilisation: Infinity, vertical_utilisation: Infinity,
      is_stable: false, details: 'Negative/zero submerged weight',
    };
  }
  var lateral = gamma * (F_H + mu * F_L) / (mu * W_s);
  var vertical = gamma * F_L / W_s;
  var isStable = lateral <= 1.0 && vertical <= 1.0;
  return {
    utilisation: lateral,
    lateral_utilisation: lateral,
    vertical_utilisation: vertical,
    is_stable: isStable,
    details: 'Utilisation: ' + (lateral * 100).toFixed(1) + '%'
      + (vertical > 1.0 ? '; lift exceeds the submerged weight' : ''),
  };
}

/**
 * Convenience pipeline function accepting all 13 manifest inputs.
 * Computes intermediate forces and returns full stability result.
 *
 * @param {object} params
 * @param {number} params.rho_w         Seawater density (kg/m^3)
 * @param {number} params.D_outer       Steel pipe outer diameter, without coating (m)
 * @param {number} params.t_wall        Pipe wall thickness (m)
 * @param {number} params.rho_steel     Steel density (kg/m^3)
 * @param {number} params.rho_coat      Coating density (kg/m^3)
 * @param {number} params.t_coat        Coating thickness (m)
 * @param {number} params.rho_contents  Contents density (kg/m^3)
 * @param {number} params.U             Flow velocity (m/s)
 * @param {number} params.a             Flow acceleration (m/s^2)
 * @param {number} params.C_D           Drag coefficient (-)
 * @param {number} params.C_M           Inertia coefficient (-)
 * @param {number} params.C_L           Lift coefficient (-)
 * @param {number} params.mu            Soil friction coefficient (-)
 * The hydrodynamic and lift forces act on the coated outer diameter,
 * D_outer + 2 * t_coat, the same diameter that sets the buoyancy.
 * No safety class factor (gamma_SC) is applied: the utilisation is
 * (F_H + mu * F_L) / (mu * W_s) with a unit factor.
 *
 * @returns {object} { utilisation, is_stable, details, F_H, F_L, W_s, D_hydro }
 */
function obsPipeline(params) {
  var D_hydro = params.D_outer + 2 * params.t_coat;
  var F_H = hydrodynamicForcePerMeter(
    params.rho_w, D_hydro, params.U, params.a, params.C_D, params.C_M
  );
  var F_L = liftForcePerMeter(params.rho_w, D_hydro, params.U, params.C_L);
  var W_s = submergedWeightPerMeter(
    params.D_outer, params.t_wall, params.rho_steel, params.rho_coat,
    params.t_coat, params.rho_contents, params.rho_w
  );
  var stability = absoluteStabilityCheck(W_s, F_H, F_L, params.mu);

  return {
    utilisation: stability.utilisation,
    is_stable: stability.is_stable,
    details: stability.details,
    F_H: F_H,
    F_L: F_L,
    W_s: W_s,
    D_hydro: D_hydro,
  };
}

// CommonJS export for Node.js/Jest; also exposed as browser globals
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    hydrodynamicForcePerMeter,
    liftForcePerMeter,
    submergedWeightPerMeter,
    absoluteStabilityCheck,
    obsPipeline,
  };
}
