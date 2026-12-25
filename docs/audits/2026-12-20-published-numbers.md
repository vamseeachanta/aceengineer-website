# Published numbers after this week's engine corrections (PRO-111)

Job PRO-111 (#433) compares the calculated numbers on live pages with the code on main, and corrects the live numbers that are wrong.

The comparison baseline is:
- digitalmodel at `43a44d011` (20 December 2026 04:37 UTC);
- this repository's MCP tools and calculators on main `8981784`.

The basis of each value is as follows:
- **MCP tools:** called through the JSON-RPC handler.
- **Calculators:** run from their `assets/js/` engines.
- **digitalmodel functions:** run from a worktree of that commit.
- **Outside sources:** a number from an outside source is compared only with the source recorded in the repository.

digitalmodel #5442 (PRO-108) merged later, at 11:03 UTC. It changes no function that a page or an MCP tool uses: the only related tool, `ovality_collapse`, ports `dnv_collapse_pressure`, which #5442 does not change.

## MCP guide (#267)

The five worked examples on branch `desk/art1r1` match main: sling, burst, the fatigue unit check and its rerun, and the lease lookup. The table is posted on #267. That branch is not changed.

## Corrected pages

| Page | Quantity | Stated | Value on main | Change on main | Side |
|---|---|---|---|---|---|
| `content/calculators/fatigue-sn-curve.html` (`assets/js/sn-design-curves-engine.js`) | BS 7608 class B, free corrosion, cycles at 100 MPa | 3,375,816 (class B curve ÷ 3) | 1,409,544 (class C curve ÷ 3, clause 16.3.4, Table 20) | digitalmodel #5231 | unsafe: life 2.39 times too long at 100 MPa, 5.36 times at 20 MPa |
| `content/blog/sn-curves-stress-concentration-girth-weld-fatigue.html`, Figure 7 and text | Library butt-weld SCF at a wall step, 3.0 mm misalignment, wall 25.400 mm | 1.35 at T/t 1.2; 1.44 at 1.5 | 1.5654 at 1.2; 1.7785 at 1.5 | digitalmodel #4948 | unsafe: SCF understated |
| `content/demos/jumper-installation.html` | Lift dynamic factor, 50 t offshore lift | 1.3; 65.0 Te; utilisation 0.84 and 0.65 | 1.354 (DNVGL-ST-N001 (2016) Table 16-1); 67.7 Te; 0.87 and 0.68 | digitalmodel #5223, #5262 | unsafe |
| `content/demos/mudmat.html` | Lift-off factor and landing bearing check at Hs 2.0 m | factor 1.10; fixed 50 kPa limit; 24.7 %, 21.5 % / 34.8 %, 20.6 % | factor 1.354 / 1.25; derived capacity 31.46 / 30.41 / 30.61 kPa; 39.3 %, 35.4 %, 32.3 % | digitalmodel #5223; landing method already on main | unsafe; every case stays GO |
| `content/blog/engineering-calculations-inside-chatgpt-and-claude.html`, Table 4 | `decline_and_eur` r² | 0.795 | 0.824 on monthly rates | digitalmodel #4814 | neutral |
| `content/demos/freespan.html`, correction note | Cross-flow onset span quoted for main, 8 in line at 1.0 m/s | 15.9 m | 7.966 m | digitalmodel #5261, #5357 | unsafe value in the note; the results stay withdrawn |

Table 1. Corrected live numbers. Each page carries a dated correction note.

Two capability tables come from Hugging Face snapshots, so only a correction note in `config/capabilities.yaml` is added:

| Capability table | Quantity | Snapshot | Main | Side |
|---|---|---|---|---|
| Atlas explorer, mooring fatigue | Damage at 11 MPa, 10,000 cycles | 1.849e-6, using C203 class D | 2.218e-4, using DNVGL-OS-E301 studless chain (digitalmodel #5105) | unsafe |
| Corrosion control, anode sizing | 4-leg jacket, temperate, bare, 10 years | 12,692.3 kg, 64 anodes, 312.4 A final | 12,867.5 kg, 65 anodes, 341.8 A final; all 100 rows differ | unsafe |

Table 2. Snapshot tables that need a dataset republish.

## Pages that match main

The following were checked and agree with main:
- **Pipe burst, collapse, water head, submerged weight and corrosion capacity:** the ChatGPT and Claude article.
- **DNV pressure-containment example:** `content/mcp/index.html`.
- **Calculators:**
  - the wall-thickness and on-bottom stability calculators;
  - the five calculator-parity calculators, with 0 differences on a fresh `generate.py`;
  - the mooring-fatigue calculator;
  - the S-N calculator's 42 DNV curves and its EN 1993-1-9, API WJ and BS 7608 class D points.
- **Demos:** the wall-thickness demo (regenerated on main; results identical to 1e-9) and the free-span natural-frequency chart.
- **Articles:**
  - the anode-design article and newsletter issue 2, where 74 of 74 study rows match;
  - the mudmat weather-window article;
  - the LNG economics pages (0 differences over 353 values);
  - the anti-roll tank figures;
  - the jack-up road map (0 differences over 6,411 values).
- **MCP tools:** all 34 digitalmodel-backed MCP tools. The parity goldens regenerated from main give 0 differences, and `npm run test:mcp-parity` gives 39 pass.

## Not reproducible from the repository

| Page | Reason |
|---|---|
| Wait-on-weather wave persistence | NDBC records are not in the repository; the engine is unchanged since 18 December |
| API 579 pressure vessel rerate | Thickness grids are not in the repository; the page uses the Table 5.2 polynomial, not digitalmodel output |
| Typhoon, Shenandoah and Mars NPV pages; NPV tornado article | NPV inputs or script are not in the repository |
| API 6A flange article | Flange dimensions are licensed and not published |
| Fracture mechanics article | The 50,000-sample Monte Carlo was not rerun; the crack-growth code has gained only input refusals since its pinned commit |
| FOWT mooring outreach, mooring demo, machine-learning fatigue article, 3D-printed bridge | Values are illustrative, or no inputs are given |
| CFD, OrcaWave and AQWA report pages | Solver output, not a digitalmodel function |

Table 3. Calculated numbers that cannot be reproduced from the repository, with the missing input.

## Open items

- The two Hugging Face datasets need republishing from main, followed by `scripts/refresh-hf-data.js`:
  - `aceengineer/digitalmodel-atlas-explorer`, config `mooring_fatigue`, from atlas `944e46c340e7`;
  - `aceengineer/digitalmodel-corrosion`, config `cathodic_protection`.

  Republishing needs the network and publishes outward, so it is not done here.
- The mudmat animation (GIF) still shows the earlier results, and its page says so. Whether the jumper demo animation shows the old 1.3 factor was not checked.
- The free-span demo results could be republished from main's report, which now applies the DNV-RP-F105 screens. That is an owner decision.
- In the wall-thickness demo, "external pressure ≈ 5.02 MPa" is hard-coded in the digitalmodel generator. The sweep uses 5.026 MPa, which rounds to 5.03. The change belongs in `demo_02_wall_thickness_multicode.py`.
- The BS 7608 cathodic-protection option divides life by 2.5. digitalmodel main has no BS 7608 cathodic-protection curve, so the option has no comparator.
- One study script, `issue-002-cp-anode-editions/eval.py`, tried to fetch a CSV from aceengineer.com even with `--skip-live`. The session's proxy refused it, and its 11 live rows were not evaluated.
