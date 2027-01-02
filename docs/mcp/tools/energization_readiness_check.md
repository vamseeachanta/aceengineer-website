# `energization_readiness_check`

`energization_readiness_check` screens one piece of data-center equipment before first energization and returns `ready` or a gap list (`readiness_gaps`; digitalmodel `gaps`) that names each missing acceptance record or unmet gate with the document it comes from. The gates are: each acceptance record the equipment type requires (credited to NETA ATS, the ANSI/NETA Standard for Acceptance Testing Specifications for Electrical Power Equipment and Systems, for switchgear (including contact resistance), transformers, UPS, generators and automatic transfer switches, its visual and mechanical inspection and electrical test categories assumed; credited to ASHRAE Guideline 1.1 for chillers, pumps, cooling towers, air handling units and CRAHs, its content assumed); where the type requires a ground resistance record (the five electrical types), a measured ground resistance against the project limit, or an assumed 5 ohm screening default, pending project confirmation, when no limit is given (a reading equal to the limit within a relative 1e-9 passes; with the record present and no measured value the screen is unevaluated and the verdict not ready); for a mechanical type, whose record list holds no ground record, a measured value is recorded but not screened, with a warning in `screening_warnings` (digitalmodel `warnings`), and does not change the verdict; protective-device or interlock settings applied (credited to NETA ATS for electrical and ASHRAE Guideline 1.1 for mechanical equipment, an assumed attribution); as-builts issued (ASHRAE Guideline 0, its content assumed); and, for electrical equipment only, the electrically safe work condition confirmed (an assumed project rule informed by NFPA 70E), which defaults to not confirmed. It is a port of digitalmodel `power.datacenter.commissioning.energization_readiness_check`, part of digitalmodel issue 8066. Not established: the section, clause and table numbers of the cited standards (locators are given to document and section name only), and every acceptance value other than the ground resistance limit, which come from the project and the manufacturer. A ready verdict is a screening result, not a release to energize and not a sign-off (`sign_off` is always false; digitalmodel returns it as `is_signoff`). The inputs below are a synthetic switchgear line-up.

Give one listed equipment type, a list of up to 32 known record names and true or false for both `protection_set` and `as_builts`. An empty list means every required record is missing. The optional `safe_work_confirmed` flag defaults to false.

Use finite numbers in ohms. The reading can range from 0 to 1,000,000. The project limit must be positive and at most 1,000,000. In an MCP request, omit an unknown reading or limit. The server rejects `null`. A direct JavaScript call to `compute` also accepts `null` for those two fields, with the same result as omission. A missing limit selects the assumed 5 ohm default. A missing reading leaves electrical equipment unready.

Prompt:

> A switchgear line-up has its visual and mechanical inspection, insulation resistance, contact resistance, protective device test and ground resistance records, measures 2.4 ohm to ground, has its settings applied and its as-builts issued, and the electrically safe work condition is confirmed. Is it ready to energize?

Arguments:

```json
{
  "equipment_type": "switchgear",
  "records_present": [
    "visual_and_mechanical_inspection",
    "insulation_resistance",
    "contact_resistance",
    "protective_device_test",
    "ground_resistance"
  ],
  "ground_ohm": 2.4,
  "protection_set": true,
  "as_builts": true,
  "safe_work_confirmed": true
}
```

Result:

```json
{
  "equipment_type": "switchgear",
  "discipline": "electrical",
  "required_records": [
    "visual_and_mechanical_inspection",
    "insulation_resistance",
    "contact_resistance",
    "protective_device_test",
    "ground_resistance"
  ],
  "missing_records": [],
  "ground_resistance_threshold_ohm": 5,
  "ground_resistance_limit_basis": "screening default: assumed pending project confirmation",
  "ready": true,
  "readiness_gaps": [],
  "screening_warnings": [],
  "energized_work_gate": "assumed project screening rule: establish an electrically safe work condition and post the approach boundaries before any work inside the enclosure",
  "safe_work_gate_applies": true,
  "sign_off": false,
  "not_established": [
    "project ground-resistance limit: not established. The assumed 5 ohm default needs confirmation against the project specification and the requirements of the authority having jurisdiction. A supporting standard edition and clause are not established.",
    "section, clause and table numbers of the cited standards: not checked in this run; add them from the governing edition"
  ]
}
```

Warning: ready is a screening verdict on the records and gates given; it is not a release to energize and not a sign-off

Warning: not established: project ground-resistance limit: not established. The assumed 5 ohm default needs confirmation against the project specification and the requirements of the authority having jurisdiction. A supporting standard edition and clause are not established.

Warning: not established: section, clause and table numbers of the cited standards: not checked in this run; add them from the governing edition

All five switchgear records are present, 2.4 ohm is below the 5 ohm screening default, the settings and as-builts gates are met and the safe work condition is confirmed, so no gap is named. Left at its default (not confirmed), the safe work condition alone makes the same line-up not ready, with one gap citing NFPA 70E; at 7.5 ohm with no project limit the ground resistance gap is named instead.

## Continual improvement

Verify each record list and gate against the governing editions before adding clause references.
