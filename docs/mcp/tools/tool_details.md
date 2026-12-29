# `tool_details`

`tool_details` gives the catalogue entry of one Deckhand tool and one worked example. The entry is the tool's record in `mcp-server/catalogue.json`, the tool catalogue of this release, unchanged: name, title, domain, one-line purpose, inputs with type, unit and whether each is required, method references, status, version and digitalmodel source. The worked example is the tool's own example input with the result, warnings and method references that the tool returns for it in this release, as a call to the tool would return them. The tool calculates nothing new, stores no input and makes no network call. A name that is not a tool of this release is refused with a pointer to `find_tool`, which ranks tools for a job described in plain words (issue #582, pilot P198).

Prompt:

> What inputs does the Deckhand tool for wavelength in finite depth take, and what does a worked call return?

Arguments:

```json
{
  "tool": "wave_number"
}
```

Result:

```json
{
  "tool": "wave_number",
  "entry": {
    "name": "wave_number",
    "title": "Wave number and wavelength in finite depth (linear wave theory)",
    "domain": "hydrodynamics",
    "purpose": "Linear dispersion ω²=gk tanh(kh). Wave number (rad/m), length (m), speed (m/s), regime. No height, current or breaking.",
    "inputs": [
      {
        "name": "period_s",
        "type": "number",
        "unit": "s",
        "required": true,
        "description": "[s]"
      },
      {
        "name": "water_depth_m",
        "type": "number",
        "unit": "m",
        "required": true,
        "description": "[m]"
      },
      {
        "name": "gravity_m_s2",
        "type": "number",
        "unit": "m/s2",
        "required": false,
        "description": "Default 9.80665 [m/s2]"
      }
    ],
    "method_references": [
      "Linear (Airy) wave theory, dispersion relation ω² = g k tanh(k h) (digitalmodel wavenumber)"
    ],
    "edition_basis": null,
    "status": "live",
    "version": "1.0.0",
    "digitalmodel_source": [
      "digitalmodel.hydrodynamics.diffraction.long_wave_limits.wavenumber"
    ],
    "checked_against": {
      "check_kind": "independent code",
      "comparator": "A 300-step bisection of g k tanh(k h) = omega^2, written apart from the engine's Newton solve, agrees with every golden k within 1e-12 relative (review basis of the golden case, digitalmodel bb41176d). No published worked example is pinned."
    },
    "known_limits": [
      "Linear (small-amplitude) theory: steep or near-breaking waves are longer than this result.",
      "No current: the period is the intrinsic period in still water.",
      "Surface tension is neglected; the result does not apply to ripples a few centimetres long."
    ]
  },
  "worked_example": {
    "prompt": "What are the wavelength and phase speed of a 10 s wave in 20 m of water? How far off is the deep-water wavelength at that depth?",
    "arguments": {
      "period_s": 10,
      "water_depth_m": 20
    },
    "result": {
      "wave_number_rad_per_m": 0.05183725263394577,
      "wavelength_m": 121.20984403916933,
      "phase_speed_m_s": 12.120984403916932,
      "angular_frequency_rad_s": 0.6283185307179586,
      "kh": 1.0367450526789155,
      "depth_to_wavelength": 0.16500309985991682,
      "deep_water_wavelength_m": 156.07768226721353,
      "wavelength_to_deep_water_wavelength": 0.7765994617452829,
      "wavelength_to_shallow_water_wavelength": 0.865491001345697,
      "depth_regime": "intermediate"
    },
    "warnings": [
      "The depth is not deep water (h/L is at most 1/2). Use wavelength_m, not deep_water_wavelength_m."
    ],
    "method_references": [
      "Linear (Airy) wave theory, dispersion relation ω² = g k tanh(k h) (digitalmodel wavenumber)"
    ]
  },
  "server_version": "1.0.0"
}
```

The worked example inputs are illustrative, not design values. Call the named tool for its full reply with assumptions and validity range.
