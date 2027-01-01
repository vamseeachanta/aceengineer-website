# `deckhand_status`

`deckhand_status` lists the live tools in this release and the work in proof, in build and promised. It makes no network calls. The optional `domain` filter applies only to live tools. The call allowance reads "not counted yet" until the per-user counter (#544) exists.

Each live row gives the engine domain, method reference, edition basis, parity cases and go-live date. `live_utc` is the cutoff for recording go-live dates. The other stages use `snapshot_utc` from the public GitHub snapshot in `mcp-server/data/deckhand_status.json`.

- **In proof** counts one entry per tool and open pull request that adds its file. A tool in two pull requests counts twice. Tools already live in this release drop out of proof.
- **In build** lists open candidate issues labelled `mcp-candidate` in the public repositories.
- **Promised** lists candidates in the digitalmodel analysis-input programme (#7286) that no Deckhand tool issue names yet.

The 7-day and 30-day counts include rows still in the stage whose date at midnight UTC is at or before the relevant cutoff and less than 7 or 30 days old. `counts.live.dated` counts live tools with a recorded date. A tool showing "date not recorded" still counts as live but contributes to neither window.

## Refresh and check the data

`npm run build` writes one row per registered tool and checks the rows against the registry, parity fixtures and `mcp-server/data/deckhand_live_dates.json`. A checkout reads current fixtures on each call. The deployed function uses the checked build for parity. Both read the committed go-live dates.

`node scripts/mcp/build-deckhand-status.js --dates` fills missing dates from full Git history and refreshes an existing build file. A tool's date is the UTC day of the first commit on main's first-parent history that added the file at its current path. Run the script without flags to refresh the public GitHub snapshot with `gh` as well.

`node scripts/mcp/build-deckhand-status.js --check` checks the snapshot, recorded dates and any existing build file. Dates must be real calendar days (`YYYY-MM-DD`) and timestamps must be real UTC minutes (`YYYY-MM-DDTHH:MMZ`). With full history, a known addition must be absent from the date record before its addition minute and present from that minute onward, even on the same day. Its date must match Git.

## Worked example

Prompt:

> Which Deckhand tools are live for tug work, and what else is in proof, in build or promised?

Arguments:

```json
{
  "domain": "tug"
}
```

Result:

```json
{
  "live_utc": "2027-01-01T09:07Z",
  "snapshot_utc": "2026-12-31T18:46Z",
  "domain": "tug",
  "counts": {
    "live": {
      "now": 8,
      "dated": 8,
      "entered_last_7_days": 1,
      "entered_last_30_days": 8
    },
    "in_proof": {
      "now": 50,
      "entered_last_7_days": 48,
      "entered_last_30_days": 50
    },
    "in_build": {
      "now": 30,
      "entered_last_7_days": 28,
      "entered_last_30_days": 29
    },
    "promised": {
      "now": 8,
      "entered_last_7_days": 8,
      "entered_last_30_days": 8
    }
  },
  "live": [
    {
      "tool": "berthing_energy",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "PIANC MarCom WG33, Guidelines for the Design of Fender Systems (2002), berthing energy (as implemented by digitalmodel berthing_energy)",
      "edition_basis": "The edition was not established. Do not cite a clause from this result without checking it.",
      "parity": {
        "pass": 6,
        "total_cases": 6
      },
      "live_since": "2026-12-19"
    },
    {
      "tool": "bollard_pull_required",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "DNV-OS-C301 (April 2011), Ch. 2 Sec. 1 B101 (wind force), as cited by digitalmodel required_bollard_pull",
      "edition_basis": "The edition was not established. Do not cite a clause from this result without checking it.",
      "parity": {
        "pass": 6,
        "total_cases": 6
      },
      "live_since": "2026-12-19"
    },
    {
      "tool": "snapback_energy",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Elastic energy of a linear spring, as implemented by digitalmodel snapback_recoil_energy",
      "edition_basis": null,
      "parity": {
        "pass": 7,
        "total_cases": 7
      },
      "live_since": "2026-12-19"
    },
    {
      "tool": "tug_beam_coefficients",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "UFC 4-159-03 (12 March 2020) Design: Moorings: Eq. 4-2, 4-3 and Table 4-2 (transverse wind); Eq. 4-8 and Table 4-5 (wind yaw); Eq. 4-10 (transverse current, Seelig et al. 1992); Eq. 4-25 and Table 4-10 (current yaw eccentricity)",
      "edition_basis": null,
      "parity": {
        "pass": 5,
        "total_cases": 5
      },
      "live_since": "2026-12-25"
    },
    {
      "tool": "tug_push_alongside",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "digitalmodel tug.push_alongside.tug_push_alongside (first slice of digitalmodel issue 7718): drag-form loads and two-support statics",
      "edition_basis": "The edition was not established. Do not cite a clause from this result without checking it.",
      "parity": {
        "pass": 8,
        "total_cases": 8
      },
      "live_since": "2026-12-25"
    },
    {
      "tool": "tug_rom31_beam_coefficients",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): Table 4.1 (wind, simplified form, C_VF and K_ev, p. 127-131); Table 4.2 (current pressure, C_CT, K_ec, p. 133-135); Table 4.3 (current friction, C_r, p. 135-136); 5.7.3 a) (holding safety coefficient 1.25, p. 163)",
      "edition_basis": null,
      "parity": {
        "pass": 11,
        "total_cases": 11
      },
      "live_since": "2026-12-25"
    },
    {
      "tool": "tug_rom31_bollard_pull",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): 5.4.4, p. 159 (bollard pull from brake power, K_PF by propeller system)",
      "edition_basis": null,
      "parity": {
        "pass": 7,
        "total_cases": 7
      },
      "live_since": "2026-12-25"
    },
    {
      "tool": "tug_rom31_speed_thrust",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): Figure 5.05, p. 154 (ahead thrust against tug speed, 2000 CV tug)",
      "edition_basis": null,
      "parity": {
        "pass": 9,
        "total_cases": 9
      },
      "live_since": "2026-12-26"
    }
  ],
  "in_proof": [
    {
      "tool": "scale_index",
      "pull_request": "aceengineer-website#949",
      "opened": "2026-12-31"
    },
    {
      "tool": "bsee_decommissioning_estimate",
      "pull_request": "aceengineer-website#941",
      "opened": "2026-12-31"
    },
    {
      "tool": "eia_weekly_series",
      "pull_request": "aceengineer-website#940",
      "opened": "2026-12-31"
    },
    {
      "tool": "bsee_field_reserves",
      "pull_request": "aceengineer-website#939",
      "opened": "2026-12-31"
    },
    {
      "tool": "bsee_well_status",
      "pull_request": "aceengineer-website#935",
      "opened": "2026-12-31"
    },
    {
      "tool": "marine_incident_query",
      "pull_request": "aceengineer-website#934",
      "opened": "2026-12-31"
    },
    {
      "tool": "offshore_operator_production",
      "pull_request": "aceengineer-website#933",
      "opened": "2026-12-31"
    },
    {
      "tool": "offshore_incident_statistics",
      "pull_request": "aceengineer-website#932",
      "opened": "2026-12-31"
    },
    {
      "tool": "oil_price_history",
      "pull_request": "aceengineer-website#929",
      "opened": "2026-12-31"
    },
    {
      "tool": "safety_incidence_rate",
      "pull_request": "aceengineer-website#927",
      "opened": "2026-12-31"
    },
    {
      "tool": "pipe_corrosion_b31g",
      "pull_request": "aceengineer-website#926",
      "opened": "2026-12-31"
    },
    {
      "tool": "mooring_chain_mbl",
      "pull_request": "aceengineer-website#924",
      "opened": "2026-12-31"
    },
    {
      "tool": "lng_cargo_economics",
      "pull_request": "aceengineer-website#911",
      "opened": "2026-12-31"
    },
    {
      "tool": "blowdown_fire_screen",
      "pull_request": "aceengineer-website#909",
      "opened": "2026-12-31"
    },
    {
      "tool": "nodal_analysis",
      "pull_request": "aceengineer-website#906",
      "opened": "2026-12-31"
    },
    {
      "tool": "wellbore_hydraulics",
      "pull_request": "aceengineer-website#904",
      "opened": "2026-12-30"
    },
    {
      "tool": "casing_seat_selection",
      "pull_request": "aceengineer-website#903",
      "opened": "2026-12-30"
    },
    {
      "tool": "compressor_stage_power",
      "pull_request": "aceengineer-website#902",
      "opened": "2026-12-30"
    },
    {
      "tool": "carbon_breakeven_price",
      "pull_request": "aceengineer-website#899",
      "opened": "2026-12-30"
    },
    {
      "tool": "swab_surge_screen",
      "pull_request": "aceengineer-website#895",
      "opened": "2026-12-30"
    },
    {
      "tool": "pump_suction_npsh",
      "pull_request": "aceengineer-website#889",
      "opened": "2026-12-30"
    },
    {
      "tool": "cement_volumes",
      "pull_request": "aceengineer-website#887",
      "opened": "2026-12-30"
    },
    {
      "tool": "water_injection_power",
      "pull_request": "aceengineer-website#885",
      "opened": "2026-12-30"
    },
    {
      "tool": "host_concept_screen",
      "pull_request": "aceengineer-website#882",
      "opened": "2026-12-30"
    },
    {
      "tool": "after_tax_field_value",
      "pull_request": "aceengineer-website#872",
      "opened": "2026-12-30"
    },
    {
      "tool": "resource_volumetrics",
      "pull_request": "aceengineer-website#849",
      "opened": "2026-12-29"
    },
    {
      "tool": "pisa_lateral_pile_response",
      "pull_request": "aceengineer-website#693",
      "opened": "2026-12-27"
    },
    {
      "tool": "ppa_vs_grid_cost_screen",
      "pull_request": "aceengineer-website#693",
      "opened": "2026-12-27"
    },
    {
      "tool": "spudcan_punch_through_risk_zone",
      "pull_request": "aceengineer-website#691",
      "opened": "2026-12-27"
    },
    {
      "tool": "tug_rom31_current_factor",
      "pull_request": "aceengineer-website#691",
      "opened": "2026-12-27"
    },
    {
      "tool": "interconnection_queue_screen",
      "pull_request": "aceengineer-website#662",
      "opened": "2026-12-26"
    },
    {
      "tool": "energization_readiness_check",
      "pull_request": "aceengineer-website#661",
      "opened": "2026-12-26"
    },
    {
      "tool": "plate_anchor_design_check",
      "pull_request": "aceengineer-website#660",
      "opened": "2026-12-26"
    },
    {
      "tool": "sea_state_response",
      "pull_request": "aceengineer-website#658",
      "opened": "2026-12-26"
    },
    {
      "tool": "plane_stress_state",
      "pull_request": "aceengineer-website#657",
      "opened": "2026-12-26"
    },
    {
      "tool": "generator_sizing_screen",
      "pull_request": "aceengineer-website#655",
      "opened": "2026-12-26"
    },
    {
      "tool": "equipment_pad_bearing_check",
      "pull_request": "aceengineer-website#654",
      "opened": "2026-12-26"
    },
    {
      "tool": "chilled_water_plant_screen",
      "pull_request": "aceengineer-website#652",
      "opened": "2026-12-26"
    },
    {
      "tool": "seabed_penetration_resistance",
      "pull_request": "aceengineer-website#651",
      "opened": "2026-12-26"
    },
    {
      "tool": "ppa_vs_grid_cost_screen",
      "pull_request": "aceengineer-website#642",
      "opened": "2026-12-26"
    },
    {
      "tool": "pisa_lateral_pile_response",
      "pull_request": "aceengineer-website#640",
      "opened": "2026-12-26"
    },
    {
      "tool": "cooling_plant_annual_energy",
      "pull_request": "aceengineer-website#629",
      "opened": "2026-12-26"
    },
    {
      "tool": "liquid_cooling_loop_screen",
      "pull_request": "aceengineer-website#613",
      "opened": "2026-12-26"
    },
    {
      "tool": "fire_water_demand_screen",
      "pull_request": "aceengineer-website#609",
      "opened": "2026-12-26"
    },
    {
      "tool": "tug_rom31_current_factor",
      "pull_request": "aceengineer-website#604",
      "opened": "2026-12-25"
    },
    {
      "tool": "shut_in_wellhead_pressure",
      "pull_request": "aceengineer-website#603",
      "opened": "2026-12-25"
    },
    {
      "tool": "spudcan_punch_through_risk_zone",
      "pull_request": "aceengineer-website#601",
      "opened": "2026-12-25"
    },
    {
      "tool": "mooring_line_utilisation",
      "pull_request": "aceengineer-website#559",
      "opened": "2026-12-25"
    },
    {
      "tool": "mooring_line_loss",
      "pull_request": "aceengineer-website#456",
      "opened": "2026-12-20"
    },
    {
      "tool": "riser_travel",
      "pull_request": "aceengineer-website#452",
      "opened": "2026-12-20"
    }
  ],
  "in_build": [
    {
      "issue": "aceengineer-website#912",
      "engine_repo": "not stated",
      "opened": "2026-12-31",
      "goal": "feat(mcp): metocean_weibull_hs: Weibull fit of…"
    },
    {
      "issue": "aceengineer-website#684",
      "engine_repo": "not stated",
      "opened": "2026-12-27",
      "goal": "concrete mattress restraint and spacing for a p…"
    },
    {
      "issue": "aceengineer-website#546",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "weld carbon equivalent and minimum preheat"
    },
    {
      "issue": "aceengineer-website#543",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "deckhand_status, the life cycle of the work (li…"
    },
    {
      "issue": "aceengineer-website#305",
      "engine_repo": "not stated",
      "opened": "2026-12-19",
      "goal": "weld strength and weld fatigue (AWS D1.1, EN 19…"
    },
    {
      "issue": "digitalmodel#9479",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-29",
      "goal": "P50 to P90, best start month and what causes th…"
    },
    {
      "issue": "digitalmodel#9478",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-29",
      "goal": "join our flooding, damping and sloshing parts i…"
    },
    {
      "issue": "digitalmodel#9477",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-29",
      "goal": "Deckhand tool plus a free finite-element model…"
    },
    {
      "issue": "digitalmodel#9269",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-27",
      "goal": "stability lost to slack tanks, and what a bulkh…"
    },
    {
      "issue": "digitalmodel#8068",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "technology LCOE, PPA against grid, interconnect…"
    },
    {
      "issue": "digitalmodel#8066",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Commissioning script and energization readiness…"
    },
    {
      "issue": "digitalmodel#8065",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "generator sizing, microgrid load step, capacity…"
    },
    {
      "issue": "digitalmodel#8063",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Tolerance stack-up and DFM feasibility check (w…"
    },
    {
      "issue": "digitalmodel#8061",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Equipment support, pad bearing and rack floor l…"
    },
    {
      "issue": "digitalmodel#8060",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Package thermal resistance stack and warpage sc…"
    },
    {
      "issue": "digitalmodel#8058",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Direct-to-chip liquid cooling loop screen (flow…"
    },
    {
      "issue": "digitalmodel#8057",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Critical power capacity and redundancy screen (…"
    },
    {
      "issue": "digitalmodel#8056",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Arc-flash incident energy and point-to-point fa…"
    },
    {
      "issue": "digitalmodel#8045",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Data-center cooling plant annual energy and wat…"
    },
    {
      "issue": "digitalmodel#8044",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Data-center cooling redundancy and availability…"
    },
    {
      "issue": "digitalmodel#8043",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-26",
      "goal": "Data-center chilled-water plant and loop sizing…"
    },
    {
      "issue": "digitalmodel#7835",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "Hs Weibull fit from a binned histogram and Kuwa…"
    },
    {
      "issue": "digitalmodel#7827",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "real-gas static column (Hall-Yarborough Z) and…"
    },
    {
      "issue": "digitalmodel#7737",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "box subsea structure hydrodynamic coefficients…"
    },
    {
      "issue": "digitalmodel#7720",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "line hydraulics, ballast time and pump duty, fi…"
    },
    {
      "issue": "digitalmodel#7718",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "beam wind and current, ASD push capacity (MCP-r…"
    },
    {
      "issue": "digitalmodel#7717",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "uplift resistance, vertical stability in backfi…"
    },
    {
      "issue": "digitalmodel#7715",
      "engine_repo": "digitalmodel",
      "opened": "2026-12-25",
      "goal": "Holtrop-Mennen module with KCS and DTMB 5415 be…"
    },
    {
      "issue": "digitalmodel#818",
      "engine_repo": "digitalmodel",
      "opened": "2026-06-18",
      "goal": "weld-fatigue S-N quick-check"
    },
    {
      "issue": "assethold#44",
      "engine_repo": "assethold",
      "opened": "2026-12-25",
      "goal": "Fundamental ('true') value and 10-year real pro…"
    }
  ],
  "promised": [
    {
      "issue": "digitalmodel#7713",
      "opened": "2026-12-25",
      "goal": "stiff clay over soft clay (thin crust), with me…"
    },
    {
      "issue": "digitalmodel#7322",
      "opened": "2026-12-25",
      "goal": "pipe-soil and riser-soil interaction"
    },
    {
      "issue": "digitalmodel#7321",
      "opened": "2026-12-25",
      "goal": "jack-up spudcan penetration and punch-through"
    },
    {
      "issue": "digitalmodel#7320",
      "opened": "2026-12-25",
      "goal": "drag embedment, plate and dynamically installed…"
    },
    {
      "issue": "digitalmodel#7319",
      "opened": "2026-12-25",
      "goal": "shallow foundations and mudmats under combined…"
    },
    {
      "issue": "digitalmodel#7318",
      "opened": "2026-12-25",
      "goal": "suction caissons and suction anchors"
    },
    {
      "issue": "digitalmodel#7316",
      "opened": "2026-12-25",
      "goal": "pile axial capacity (clay and sand, CPT-based m…"
    },
    {
      "issue": "digitalmodel#7292",
      "opened": "2026-12-25",
      "goal": "top-tensioned risers (TTR) and dry-tree risers"
    }
  ],
  "allowance": "not counted yet",
  "repos_read": [
    "aceengineer-website",
    "digitalmodel",
    "worldenergydata",
    "assetutilities",
    "assethold",
    "worldenergydata-wiki",
    "raw-to-knowledge-playbook",
    "deckhand-sandbox"
  ]
}
```

## Continual improvement

Keep the live and GitHub cutoffs distinct in generated report summaries as well as in the tool reply.
