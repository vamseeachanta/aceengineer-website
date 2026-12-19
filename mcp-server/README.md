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
  `bsee_production_lookup`, `pipe_burst`, `pipe_collapse`, `propagating_buckle`, `corrosion_capacity`,
  `submerged_pipe_weight`, `morison_pipe_loads`, `mooring_catenary`, `scatter_workability`,
  `stability_weight`, `sling_tension`, `current_drag`, `tank_sloshing_period`,
  `wind_lcoe` and `cost_escalation_factor`. Seventeen calculators adapt digitalmodel functions and
  `cost_escalation_factor` adapts a worldenergydata function.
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
- `propagating_buckle` returns the unfactored propagating buckle pressure in MPa,
  p_p = 24 SMYS (t/D)^2.4 (API RP 1111 Section 4.3.2 as implemented by digitalmodel), and the
  transition water depth at which hydrostatic pressure on an empty pipe equals p_p. Supply
  `outside_diameter_m`, `wall_thickness_m` and `smys_mpa`; optional `water_depth_m` adds the
  external pressure and its ratio to p_p, and optional `seawater_density_kg_m3` defaults to 1025.
  No propagation design factor is applied.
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
- `tank_sloshing_period` returns the first-mode convective period in seconds of a vertical cylindrical
  ground-supported tank (API 650 Annex E, E.4.5.2). Supply `tank_diameter_m` and `liquid_height_m`.
  Wave height, freeboard and seismic forces are not calculated.
- `current_drag` returns the steady drag in N/m on a circular member normal to the current. Supply
  `current_speed_m_s`, `diameter_m` and exactly one of `drag_coefficient` and `roughness_ratio` (k/D).
  With a roughness ratio, Cd follows DNV-RP-C205 6.7.1.5, and a warning appears when the Reynolds number
  is not above 1,000,000. Density defaults to 1025 kg/m3 and viscosity to 1.19e-6 m2/s.
- `wind_lcoe` returns the levelised cost of wind energy in USD/MWh by the fixed charge rate method (NREL Cost of
  Wind Energy Review, 2024 edition). Supply `capex_usd_per_kw`, `opex_usd_per_kw_yr`, `net_energy_mwh_per_mw_yr`
  and `fixed_charge_rate_percent`. No default price is built in. Subsidies, curtailment and the sale price are
  not covered.
- `cost_escalation_factor` restates a USD amount between money years 1998 to 2026 with two public BLS producer price
  indices in equal weights: oil and gas field machinery, and drilling oil and gas wells. Supply `amount_usd`,
  `base_year` and `target_year`. Both years are measured against 2026, whose index values are part-year and
  provisional. Other years are refused, never extrapolated.
- Inputs: checked against the published JSON Schema (`validate.js`) and each tool's cross
  checks. Out-of-range values are refused, never clipped. Error text names the field and
  rule, never the value, and never includes a stack trace.
- Limits: 64 KiB per request and a maximum JSON nesting depth of 10. Each function
  instance allows 300 anonymous POSTs per minute per IPv4 address or IPv6 /64
  (`MCP_RATE_LIMIT_ANON`) and 3,000 per minute per API key (`MCP_RATE_LIMIT_KEY`).
  Above the limit the reply is HTTP 429 with a JSON-RPC error (code -32029) and
  `Retry-After` set to the seconds left in the current minute. Once the
  exact counter table fills, additional clients share bounded overflow counters.
  For edge enforcement, configure a Vercel WAF rate-limit rule for POST to
  `/api/mcp` and its trailing-slash variant, keyed by source IP, returning HTTP 429
  above 300 requests in 60 seconds per region. The project firewall configuration and its billing
  are managed in Vercel. [Vercel rate limiting](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting).
- API keys (optional, `access.js`): `Authorization: Bearer <key>` is checked against
  the SHA-256 hashes in `MCP_API_KEYS` (entries `<key_id>:<tier>:<sha256>`, made by
  `scripts/mcp-keys.mjs`). A valid key gets its own limit and its tier in the result
  `_meta` under `com.aceengineer/tier`. An unknown key, or another scheme, gets HTTP 401
  with a JSON-RPC error (code -32001). With `MCP_API_KEYS` unset the header is ignored.
- Usage log, one JSON line per tool call through `console.log`: `event`, `tool`, `tier`,
  `key_id` (keyed calls only), `ok`, `status`, `duration_ms` and `ip_hash`. `ip_hash` is
  the first 12 hex characters of HMAC-SHA256 over the UTC date and the IPv4 address or
  IPv6 /64, keyed with `MCP_LOG_SALT` (a random per-instance salt if unset). Rate-limit
  and key refusals log `mcp_rate_limited` and `mcp_auth_failed` lines with the same
  fields. Inputs, results, the input hash, headers and addresses are never logged.
- Data: `data/bsee_annual_production.csv`, summed from BSEE OGOR-A files listed with their
  sha256 and retrieval dates in `data/bsee_annual_production.json`. The table is checked
  against its recorded sha256 when first loaded. `data/cost_escalation_ppi_snapshot.csv` holds the two public
  BLS series only, written with its `.json` sidecar by `scripts/mcp/build_cost_escalation_snapshot.py` in
  worldenergydata, and is checked the same way. No outbound calls are made.
- Dependencies: none beyond Node's standard library.

Run `npm test -- --selectProjects mcp-server --runInBand` from the repository root.
