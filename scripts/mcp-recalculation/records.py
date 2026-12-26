"""Use source rows, without loading any implementation, fixtures or saved replies."""

import csv
import gzip
import json
from pathlib import Path
from statistics import quantiles

DATA = Path(__file__).resolve().parents[2] / "mcp-server" / "data"


def bsee_production_lookup():
    """BSEE OGOR-A, field GC478. Sum reported annual records through the partial 2026 data limit."""
    with (DATA / "bsee_annual_production.csv").open() as stream:
        rows = [r for r in csv.DictReader(stream) if r["field"] == "GC478"]
    for last in (2022, 2023, 2024, 2025, 2026):
        group = [r for r in rows if 2022 <= int(r["year"]) <= last]
        assert len(group) == last - 2021
        yield (
            {"lookup_by": "field", "code": "GC478", "first_year": 2022, "last_year": last},
            {f"total.{key}": sum(int(r[key]) for r in group) for key in ("oil_bbl", "gas_mcf", "water_bbl")},
        )


def bsee_lease_history():
    """BOEM register. Count rows and sum current shares where repeated records trigger a flag. First row reaches 1."""
    leases = ["G00981", "G01019", "G01201", "G02116", "G03229"]
    with gzip.open(DATA / "bsee_lease_history.jsonl.gz", "rt") as stream:
        next(stream)  # name index
        next(stream)  # block index
        entries = {key: tables for key, tables, _ in map(json.loads, stream) if key in leases}
    for key in leases:
        tables = entries[key]
        assert not tables[4]  # no assignment groups to expand
        expected = {"row_count": sum(map(len, tables))}
        current = [r for r in tables[2] if r[3].strip() == "C"]
        if current:
            assert len({r[4].strip() for r in current}) == 1
            pct = sum(float(r[7].strip().rstrip("%")) for r in current)
            if pct > 100:
                expected["interest_check.failures.0.total_pct"] = pct
        yield {"lease": key, "first_row": 1 if key == leases[-1] else 2}, expected


def cost_escalation_factor():
    """BLS PPIs for drilling and machinery. Equal growth weights to 2026. Base reaches 1998."""
    with (DATA / "cost_escalation_ppi_snapshot.csv").open() as stream:
        table = {(r["COMPONENT"], int(r["YEAR"])): float(r["VALUE"]) for r in csv.DictReader(stream)}

    def index(year):
        return sum(table[k, 2026] / table[k, year] for k in ("index_ppi_drilling", "index_ppi_machinery"))

    for start, end in [(2001, 2020), (2020, 2001), (2014, 2014), (2025, 2026), (1998, 2026)]:
        yield {"base_year": start, "target_year": end, "amount_usd": 1}, {"factor": index(start) / index(end)}


def cost_scope_crosscheck():
    """Sanctioned register, well counts by development type. Inclusive deciles. Well count reaches 500."""
    rows = json.loads((DATA / "cost_scope_crosscheck_rows.json").read_text())["register"]
    for kind, count in [
        ("subsea_tieback", 4),
        ("new_host_fixed", 8),
        ("new_host_fpso", 10),
        ("fixed_wellhead_tieback", 3),
        ("subsea_tieback", 500),
    ]:
        wells = [
            r["quantities"]["well_count"]
            for r in rows
            if r["development_type"] == kind and "well_count" in r["quantities"]
        ]
        assert len(wells) >= 5
        cuts = quantiles(wells, n=10, method="inclusive")
        values = {f"quantity_checks.0.range.p{i * 10}": cuts[i - 1] for i in (1, 5, 9)}
        values["quantity_checks.0.position.row_positions.above"] = sum(count > n for n in wells)
        yield {"development_type": kind, "quantities": {"wells": count}}, values


def code_values_needed():
    """Metadata only. Check D in air, B401 Al capacity and F101 class factors through the highest class."""
    yield (
        {"calculation": "sn_fatigue_life", "detail_class": "D", "environment": "air"},
        {"values.6.our_value": 25},
    )  # reference plate thickness in mm
    yield (
        {"calculation": "cathodic_protection_anode_design", "b401_edition": "2010"},
        {"values.7.our_value": 2000},
    )  # Ah/kg
    for level, factor in [("low", 1.046), ("normal", 1.138), ("high", 1.308)]:
        yield (
            {"calculation": "pipe_pressure_containment_dnv", "safety_class": level},
            {"values.0.our_value": factor},
        )
