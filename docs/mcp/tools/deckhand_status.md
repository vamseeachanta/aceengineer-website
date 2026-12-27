# `deckhand_status`

`deckhand_status` lists the life cycle of the work behind Deckhand in one call: the live tools with their engine domain, method reference, edition basis, parity cases and the date each went live; the tools in proof (an open pull request in this repository adds the tool file); the candidate tools in build (open issues labelled `mcp-candidate` in the public repositories); and the promised slices of the digitalmodel analysis-input programme (#7286) that no Deckhand tool issue names yet. Counts per stage give the rows that entered the stage in the 7 and 30 days before the snapshot; rows that left a stage are not counted. The data are a release-time snapshot of public GitHub state, `mcp-server/data/deckhand_status.json`, built by `node scripts/mcp/build-deckhand-status.js` and checked with `--check --strict`; the tool makes no network call. The optional `domain` input keeps only the live tools of one engine domain. The call allowance reads "not counted yet" until the per-user call counter (#544) exists.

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
  "snapshot_utc": "2026-12-25T13:04Z",
  "domain": "tug",
  "counts": {
    "live": {
      "now": 9,
      "entered_last_7_days": 3,
      "entered_last_30_days": 3
    },
    "in_proof": {
      "now": 8,
      "entered_last_7_days": 8,
      "entered_last_30_days": 8
    },
    "in_build": {
      "now": 8,
      "entered_last_7_days": 6,
      "entered_last_30_days": 6
    },
    "promised": {
      "now": 6,
      "entered_last_7_days": 6,
      "entered_last_30_days": 6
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
      "parity": null,
      "live_since": null
    },
    {
      "tool": "tug_push_alongside",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "digitalmodel tug.push_alongside.tug_push_alongside (first slice of digitalmodel issue 7718): drag-form loads and two-support statics",
      "edition_basis": "The edition was not established. Do not cite a clause from this result without checking it.",
      "parity": null,
      "live_since": null
    },
    {
      "tool": "tug_rom31_beam_coefficients",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): Table 4.1 (wind, simplified form, C_VF and K_ev, p. 127-131); Table 4.2 (current pressure, C_CT, K_ec, p. 133-135); Table 4.3 (current friction, C_r, p. 135-136); 5.7.3 a) (holding safety coefficient 1.25, p. 163)",
      "edition_basis": null,
      "parity": null,
      "live_since": null
    },
    {
      "tool": "tug_rom31_bollard_pull",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): 5.4.4, p. 159 (bollard pull from brake power, K_PF by propeller system)",
      "edition_basis": null,
      "parity": null,
      "live_since": null
    },
    {
      "tool": "tug_rom31_current_factor",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): Table 4.2, C_CT graph (p. 134); text values 1.00 in deep water and 6.00 at depth/draft 1.00",
      "edition_basis": null,
      "parity": null,
      "live_since": null
    },
    {
      "tool": "tug_rom31_speed_thrust",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Puertos del Estado ROM 3.1-99 (Spanish edition): Figure 5.05, p. 154 (ahead thrust against tug speed, 2000 CV tug)",
      "edition_basis": null,
      "parity": null,
      "live_since": null
    }
  ],
  "in_proof": [
    {
      "tool": "mudmat_vhm_capacity",
      "pull_request": "aceengineer-website#555",
      "opened": "2026-12-25"
    },
    {
      "tool": "asset_class_value_anchor",
      "pull_request": "aceengineer-website#554",
      "opened": "2026-12-25"
    },
    {
      "tool": "lateral_pile_response",
      "pull_request": "aceengineer-website#553",
      "opened": "2026-12-25"
    },
    {
      "tool": "ttr_static_screen",
      "pull_request": "aceengineer-website#551",
      "opened": "2026-12-25"
    },
    {
      "tool": "riser_min_top_tension",
      "pull_request": "aceengineer-website#475",
      "opened": "2026-12-20"
    },
    {
      "tool": "sea_state_response",
      "pull_request": "aceengineer-website#473",
      "opened": "2026-12-20"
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
      "issue": "aceengineer-website#550",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "hole stress concentration (Inglis/Kirsch closed…"
    },
    {
      "issue": "aceengineer-website#546",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "weld carbon equivalent and minimum preheat"
    },
    {
      "issue": "aceengineer-website#545",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "mooring line tension utilisation (intact and on…"
    },
    {
      "issue": "aceengineer-website#544",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "per-user call counter with a 50-call free trial…"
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
      "issue": "digitalmodel#3946",
      "engine_repo": "digitalmodel",
      "opened": "2026-11-12",
      "goal": "axial load, stretch and stress screen with thre…"
    },
    {
      "issue": "digitalmodel#818",
      "engine_repo": "digitalmodel",
      "opened": "2026-06-18",
      "goal": "weld-fatigue S-N quick-check"
    }
  ],
  "promised": [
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

Warning: tug_beam_coefficients, tug_push_alongside, tug_rom31_beam_coefficients, tug_rom31_bollard_pull, tug_rom31_current_factor, tug_rom31_speed_thrust: newer than the snapshot, so live_since and parity are not established here.
