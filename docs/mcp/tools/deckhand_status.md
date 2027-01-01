# `deckhand_status`

`deckhand_status` lists the live tools in this release and the work in proof, in build and promised. It makes no network calls. Pass `{}` for all live tools or supply only `domain`, a live engine name of 2 to 40 lowercase letters or underscores. This filter applies only to live tools. With the [trial counter](../TRIAL-COUNTER.md) enabled, a trial key sees its used and remaining calls, including this status request. Otherwise the allowance reads "not counted yet".

Each live row gives the engine domain, method reference, edition basis, fixture coverage and go-live date. `live_utc` is the cutoff for recording go-live dates. The other stages use `snapshot_utc` from the public GitHub snapshot in `mcp-server/data/deckhand_status.json`.

`parity.total_cases` counts committed cases in `tests/parity/`. The parity suite allows declared differences (`known_drift`), so even a successful run can include cases outside tolerance. Status reads only the case counts and leaves `parity.pass` at `null`. If no fixture count is available, the whole `parity` field is `null`.

- **In proof** counts one entry per tool and open pull request that adds its file. A tool in two pull requests counts twice. Tools already live in this release drop out of proof.
- **In build** lists open candidate issues labelled `mcp-candidate` in the public repositories.
- **Promised** lists candidates in the digitalmodel analysis-input programme (#7286) that no Deckhand tool issue names yet.

The 7-day and 30-day counts include rows still in the stage whose date at midnight UTC is at or before the relevant cutoff and less than 7 or 30 days old. `counts.live.dated` counts live tools with a recorded date. A tool showing "date not recorded" still counts as live but contributes to neither window.

## Refresh and check the data

`npm run build` writes one row per registered tool and checks the rows against the registry, parity fixtures and `mcp-server/data/deckhand_live_dates.json`. A checkout reads current fixtures on each call. The deployed function reads fixture counts from the checked build. Both read the committed go-live dates.

Leave `deckhand_live_dates.json` unchanged on a tool branch. The preview lists the tool with "date not recorded" and a warning. A date entered before the file reaches `origin/main` fails verification.

After merge, run `node scripts/mcp/build-deckhand-status.js --dates` with full, current `origin/main` history. The script fills missing dates, advances the cutoff when it fills a date and refreshes any existing build. It uses the UTC day of the first commit on main's first-parent history that added the file at its current path, even if the file was later removed and restored.

Run the script without flags to refresh the three GitHub stages with `gh`. The snapshot stores their columns compressed with Brotli and must stay below 4,096 bytes including the final newline. The scheduled workflow builds the snapshot, runs `--dates`, then `--check --strict` and `--summary`. The summary compares the saved snapshot with the previous one on standard input without rebuilding it. Review both files in the `deckhand-status` artifact and publish them together in a release data PR. Dates remain pending until that update ships.

`node scripts/mcp/build-deckhand-status.js --check` checks the snapshot and any existing build against the registry, dates and parity fixtures. Every tool added by `dates_utc` must have its exact Git date. Later additions must be absent, even on the same day. `--check --strict` also requires compression and a date for every served tool that has reached main, including additions after the cutoff. Date verification and example replay require full history. In a shallow clone, run `git fetch --unshallow origin main` and ensure `origin/main` is current.

Dates must be real calendar days (`YYYY-MM-DD`) and timestamps must be real UTC minutes (`YYYY-MM-DDTHH:MMZ`).

## Worked example

This example uses a fixed registry with one tug tool and one well tool. The snapshot lists two pull requests for the same proposed tug tool and one for the well tool that has since gone live. Both tug requests count in proof. The well request drops out even when filtering for tug work. A real call reads the current release.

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
  "live_utc": "2027-01-01T00:00Z",
  "snapshot_utc": "2026-12-31T18:46Z",
  "domain": "tug",
  "counts": {
    "live": {
      "now": 1,
      "dated": 1,
      "entered_last_7_days": 0,
      "entered_last_30_days": 1
    },
    "in_proof": {
      "now": 2,
      "entered_last_7_days": 2,
      "entered_last_30_days": 2
    },
    "in_build": {
      "now": 1,
      "entered_last_7_days": 1,
      "entered_last_30_days": 1
    },
    "promised": {
      "now": 1,
      "entered_last_7_days": 1,
      "entered_last_30_days": 1
    }
  },
  "live": [
    {
      "tool": "snapback_energy",
      "domain": "tug",
      "engine_module": "digitalmodel.tug",
      "method_reference": "Elastic energy of a linear spring, as implemented by digitalmodel snapback_recoil_energy",
      "edition_basis": null,
      "parity": {
        "pass": null,
        "total_cases": 7
      },
      "live_since": "2026-12-19"
    }
  ],
  "in_proof": [
    {
      "tool": "tug_rom31_current_factor",
      "pull_request": "aceengineer-website#691",
      "opened": "2026-12-27"
    },
    {
      "tool": "tug_rom31_current_factor",
      "pull_request": "aceengineer-website#604",
      "opened": "2026-12-25"
    }
  ],
  "in_build": [
    {
      "issue": "aceengineer-website#546",
      "engine_repo": "not stated",
      "opened": "2026-12-25",
      "goal": "weld carbon equivalent and minimum preheat"
    }
  ],
  "promised": [
    {
      "issue": "digitalmodel#7292",
      "opened": "2026-12-25",
      "goal": "top-tensioned risers (TTR) and dry-tree risers"
    }
  ],
  "allowance": "not counted yet",
  "repos_read": [
    "aceengineer-website",
    "digitalmodel"
  ]
}
```

## Continual improvement

Track how long new tools wait for their first published go-live date.
