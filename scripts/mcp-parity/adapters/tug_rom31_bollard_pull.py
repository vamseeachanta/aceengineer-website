"""Parity adapter for the `tug_rom31_bollard_pull` MCP tool: tool arguments -> digitalmodel -> Node result keys."""

from __future__ import annotations


def tug_rom31_bollard_pull(a):
    from digitalmodel.tug.rom31_bollard_pull import bollard_pull_from_brake_power as engine

    r = engine(brake_power_kw=a["brake_power_kw"], propeller=a["propeller"])
    kpf, per_kw, bp, tk = r["k_pf"], r["k_pf_t_per_kw"], r["bollard_pull_t"], r["toolkit"]

    def pick(d, key):
        return None if d is None else d[key]

    return {
        "brake_power_kw": r["brake_power_kw"],
        "brake_power_cv": r["brake_power_cv"],
        "propeller": r["propeller"],
        "rom_row": r["rom_row"],
        "band_cv": r["band_cv"],
        "kpf_min": pick(kpf, "min"),
        "kpf_mid": pick(kpf, "mid"),
        "kpf_max": pick(kpf, "max"),
        "kpf_t_per_kw_min": pick(per_kw, "min"),
        "kpf_t_per_kw_mid": pick(per_kw, "mid"),
        "kpf_t_per_kw_max": pick(per_kw, "max"),
        "bollard_pull_t_min": pick(bp, "min"),
        "bollard_pull_t_mid": pick(bp, "mid"),
        "bollard_pull_t_max": pick(bp, "max"),
        "toolkit_propulsion": pick(tk, "propulsion"),
        "toolkit_factor_t_per_kw": pick(tk, "factor_t_per_kw"),
        "toolkit_bollard_pull_t": pick(tk, "bollard_pull_t"),
        "toolkit_ratio_to_rom_mid": pick(tk, "ratio_to_rom_mid"),
        "toolkit_inside_rom_range": pick(tk, "within_rom_range"),
        "status": r["status"],
    }
