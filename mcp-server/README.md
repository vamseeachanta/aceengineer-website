# Public read-only MCP server

Endpoint: `https://www.aceengineer.com/api/mcp` (Vercel function `api/mcp.js`).
Public page with client set-up: `content/mcp/index.html` (https://www.aceengineer.com/mcp/).

- Transport: MCP Streamable HTTP, stateless. POST one JSON-RPC message, get one
  `application/json` reply. GET and DELETE answer 405 with a short JSON description;
  OPTIONS answers 204 with CORS headers. No sessions, no server-sent events.
- Protocol versions: 2026-07-28 (per-request `_meta`, `server/discover`) and the legacy
  `initialize` handshake for 2025-11-25, 2025-06-18, 2025-03-26 and 2024-11-05.
- The nineteen read-only tools use public methods and data. They are `sn_fatigue_life`,
  `weather_window`, `cathodic_protection_anode_design`, `decline_and_eur`,
  `bsee_production_lookup`, `pipe_burst`, `pipe_collapse`, `corrosion_capacity`,
  `submerged_pipe_weight`, `morison_pipe_loads`, `pipe_wall_thickness`, `ovality_collapse`, `slay_strain`, `thermal_growth`, `seabed_pressure`, `mooring_catenary`, `scatter_workability`,
  `stability_weight` and `sling_tension`. Eighteen calculators adapt digitalmodel functions.
  The BSEE tool reads a bundled snapshot.
  Reference cases and the basis for intentional differences from the ports are in
  `tests/js/fixtures/mcp-golden.json`.
  Numerical comparisons use a relative tolerance of 10⁻⁹.
  The parity suite in `scripts/mcp-parity/README.md` compares each ported tool with
  digitalmodel main on every pull request (`npm run test:mcp-parity`).
- `pipe_collapse` returns unfactored external collapse pressure in MPa using API RP 1111
  Equation (10) as implemented by digitalmodel. Supply `outside_diameter_m` and
  `wall_thickness_m` in metres, `smys_mpa` and `youngs_modulus_mpa` in MPa and
  dimensionless `poisson_ratio`. The result includes yield and elastic collapse pressures
  and D/t. It excludes ovality, design factors and allowable pressure checks.
- `corrosion_capacity` estimates remaining burst capacity for one isolated longitudinal
  corrosion defect under internal pressure (DNV-RP-F101 Part B). Supply `outside_diameter_in`,
  `wall_thickness_in`, maximum `defect_depth_in` and axial `defect_length_in` in inches,
  plus `smts_psi` in psi. The tool returns unfactored capacity and intact pressure in psi,
  relative depth d/t and length correction factor Q. It refuses d/t above 0.85 and
  excludes the separate allowable pressure calculation.
- `submerged_pipe_weight` takes the steel outside diameter and returns net downward weight
  in N/m, the coated diameter for hydrodynamic loads and masses per metre. A negative
  weight indicates buoyancy. Use zero contents density only for an explicitly empty pipe.
- `morison_pipe_loads` returns instantaneous drag, inertia, their signed horizontal sum
  and lift in N/m for a fixed pipe. Supply `coated_diameter_m` in metres, `water_density_kg_m3`
  in kg/m3 and signed `water_velocity_m_s` and `water_acceleration_m_s2` across the pipe
  at the same instant. The Morison equation uses drag and inertia coefficients `cd` and
  `cm`. A separate quadratic lift term uses `cl`. Supply all three coefficients.
  A single sample cannot establish the extreme-cycle peaks required by `stability_weight`.
- `pipe_wall_thickness` compares the required wall of one straight pipe under internal pressure
  across ASME B31.1, B31.3, B31.4 and B31.8. Supply `design_pressure_mpa`, `outside_diameter_mm`,
  `corrosion_allowance_mm`, `mill_undertolerance_fraction` and one block per code: `b31_1` and
  `b31_3` take the tabulated allowable stress at temperature, E, W and y (with `smts_mpa`);
  `b31_4` and `b31_8` take the design factor F, joint factor E and, for B31.8, temperature
  derating T (with `smys_mpa`). Each code returns the pressure design thickness, the nominal
  wall to order and its stress basis. No edition of B31.1, B31.4 or B31.8 was checked.
- `ovality_collapse` solves the cubic collapse interaction equation (EPRG 2022 Equation (3)) for
  the unfactored characteristic collapse pressure in MPa. Supply `outside_diameter_m`,
  `wall_thickness_m`, `smys_mpa`, `youngs_modulus_mpa`, `poisson_ratio` and the initial `ovality`
  f0 = (Dmax - Dmin)/D. No design factors are applied.
- `slay_strain` returns S-lay bending strain D/(2R) in the overbend and sagbend from
  `outside_diameter_m`, `sagbend_radius_m` and `overbend_radius_m`, each utilisation against an
  assumed 0.5 % allowable strain, and PASS or FAIL. Each radius must be at least 10 D.
- `thermal_growth` returns free growth L α ΔT in m and mm and the thermal strain for an
  unrestrained `length_m`, a constant `expansion_coefficient_per_c` (1/°C) and a signed
  `temperature_change_c`. Negative change gives shortening. No restraint or friction is included.
- `seabed_pressure` returns p = p_surface + ρ g h in Pa, MPa, bar and psi and the column rise
  ρ g h for `density_kg_m3`, vertical `height_m`, `gravity_m_s2` and `surface_pressure_pa`, all SI.
  The result is absolute only when the surface pressure is absolute.
- `mooring_catenary` takes horizontal tension `H` in kN, fairlead `height` above touchdown
  and total `length` in m, and submerged `weight` in kg/m. It returns horizontal reach,
  fairlead tension and angle, and suspended and grounded lengths. The line must be
  uniform, inextensible and long enough for the suspended arc (LibreTexts §19.3).
- `scatter_workability` returns `operability_pct`, the percentage of occurrences with
  significant wave height at or below the limit for the peak period. Supply `counts`
  with `Hs` rows (m) and `Tp` columns (s), using increasing bin centres. For `limits`,
  supply one height in m, one per column or a curve such as `{"Tp":[6,10],"Hs":[1,2]}`.
  The tool interpolates linearly between points and uses the nearest end limit beyond
  the curve. Zero total occurrence gives 0% with a warning. Use `weather_window`
  to assess continuous durations from a time series.
- `stability_weight` checks lateral slip and uplift for one extreme cycle under
  DNV-RP-F109 §3.6.2 (static only). Supply positive submerged weight and nonnegative
  horizontal and lift peaks in N/m, the friction coefficient `mu_soil` and the safety
  factor `gamma_sc`. Passive resistance defaults to zero. A positive
  `passive_resistance_n_per_m` requires `passive_resistance_basis` of `initial_penetration`
  or `prior_loading`. The governing check sets the required weight. The margin is
  supplied minus required weight in N/m. The ratio is null for zero required weight.
- `sling_tension` resolves a centered static load on two identical sling legs.
  Supply the total downward force `load_kn` in kN and each leg's angle
  `angle_from_vertical_deg` in degrees, from 0 up to but excluding 90.
  The result gives tension and upward force per leg and the signed left and right
  horizontal forces on the load in kN. It excludes dynamics and sling capacity checks.
- Inputs: checked against the published JSON Schema (`validate.js`) and each tool's cross
  checks. Out-of-range values are refused, never clipped. Error text names the field and
  rule, never the value, and never includes a stack trace.
- Limits: 64 KiB per request and a maximum JSON nesting depth of 10. Each function
  instance allows 300 POSTs per minute per IPv4 address or IPv6 /64. Once the
  exact counter table fills, additional clients share bounded overflow counters.
  For edge enforcement, configure a Vercel WAF rate-limit rule for POST to
  `/api/mcp` and its trailing-slash variant, keyed by source IP, returning HTTP 429
  above 300 requests in 60 seconds per region. The project firewall configuration and its billing
  are managed in Vercel. [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).
- Tool-call logs contain the tool name, duration and status. The reproducibility
  hash is returned in successful tool results and is omitted from application logs.
- Data: `data/bsee_annual_production.csv`, summed from BSEE OGOR-A files listed with their
  sha256 and retrieval dates in `data/bsee_annual_production.json`. The table is checked
  against its recorded sha256 when first loaded. No outbound calls are made.
- Dependencies: none beyond Node's standard library.

Run `npm test -- --selectProjects mcp-server --runInBand` from the repository root.
