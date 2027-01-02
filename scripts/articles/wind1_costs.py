"""Part 1 construction costs. Source rows checked on 20 December 2026.

Inputs are in the original units. Keep the published totals, even where the
rounded components differ. The CSV records each calculation and its source
line in the pinned worldenergydata review, with primary sources in Appendix D.
"""

import csv
import io

SOURCE = "https://github.com/vamseeachanta/worldenergydata/blob/82d8d34f59ff9c8ce1598587b8b65cd8d9145109/"
IMPACT = SOURCE + "docs/data/offshore_wind_article_impact.md?plain=1#L"
INPUTS = SOURCE + "data/modules/wind/offshore_wind_cost_basis_inputs.json#L"
CPI_2023, CPI_2024 = 304.702, 313.689
CPI = CPI_2024 / CPI_2023  # BLS CUUR0000SA0, annual averages, INPUTS lines 12-15
GBP_PER_USD = 0.783  # IRS, United Kingdom, 2024, INPUTS lines 20-22

# NREL/PR-5000-91775, slides 7 and 37, 2023 USD/kW.
FULL = 5411
OMIT = {"Lease": 167, "Construction financing": 240, "Decommissioning": 145}
BASE = FULL - sum(OMIT.values())
FIXED = BASE * CPI
ITEMS = {
    "Turbine": 1770, "Installation": 830, "Substructure": 764,
    "Installation contingency": 289, "Array cable": 251,
    "Offshore substation": 243, "Procurement contingency": 228,
    "Export cable": 227, "Project development": 123,
    "Construction insurance": 55, "Commissioning": 55, "Scour protection": 25,
}
SOFT = ("Installation contingency", "Procurement contingency", "Construction insurance", "Commissioning")
GROUPS = {
    "turbine": ITEMS["Turbine"],
    "installation": ITEMS["Installation"],
    "foundation": ITEMS["Substructure"] + ITEMS["Scour protection"],
    "electrical": ITEMS["Array cable"] + ITEMS["Offshore substation"] + ITEMS["Export cable"],
    "development": ITEMS["Project development"],
    "soft": sum(ITEMS[k] for k in SOFT),
}
# Part 1E retains the full project scope on both sides of the model check.
FULL_GROUPS = dict(GROUPS, development=GROUPS["development"] + OMIT["Lease"],
                   soft=GROUPS["soft"] + OMIT["Construction financing"] + OMIT["Decommissioning"])

# NREL slide 40, separate floating design. Never apply the fixed deductions here.
FLOAT_FULL = 7349
FLOAT_OMIT = {"Lease": 167, "Construction financing": 319, "Decommissioning": 184}
FLOATING = (FLOAT_FULL - sum(FLOAT_OMIT.values())) * CPI
FLOAT_ITEMS = {"Hull": 1541, "Mooring system": 651, "Installation": 1058}

# BVG, Wind farm costs, CAPEX and cost table, 2024 GBP/MW.
UK_TOTAL = 3470000
UK_ITEMS = {
    "Development and project management": 155000,
    "Nacelle": 780000, "Rotor": 340000, "Tower": 94000, "Turbine subtotal": 1200000,
    "Turbine foundation": 420000, "Export cable": 270000, "Offshore substation": 240000,
    "Array cable": 76000, "Onshore substation": 44000, "Cable accessories": 36000,
    "Balance of plant subtotal": 1100000, "Installation and commissioning": 1000000,
    "Contingency and insurance (included)": 343000,
}
UK_OTHER = {"Decommissioning": 426000, "Operation, maintenance and service per year": 85000}
WORLD = 2852  # IRENA 2024 Table S1, offshore, weighted by commissioned capacity


def uk_usd(gbp_per_mw):
    return gbp_per_mw / 1000 / GBP_PER_USD


UK = uk_usd(UK_TOTAL)


def share(usd_2023):
    return 100 * usd_2023 / BASE


# Pin each line to the review. These numbers refer to the source text, not
# the order of chart bars, which may change between editions.
FIXED_LINES = {
    "Turbine": 41, "Installation": 42, "Substructure": 48, "Installation contingency": 49,
    "Array cable": 50, "Offshore substation": 51, "Construction financing": 52,
    "Procurement contingency": 53, "Export cable": 54, "Lease": 55, "Decommissioning": 56,
    "Project development": 57, "Construction insurance": 58, "Commissioning": 58, "Scour protection": 59,
}
UK_LINES = {
    "Development and project management": 87, "Nacelle": 88, "Rotor": 89, "Tower": 90,
    "Turbine subtotal": 91, "Turbine foundation": 92, "Export cable": 93, "Offshore substation": 94,
    "Array cable": 95, "Onshore substation": 96, "Cable accessories": 97,
    "Balance of plant subtotal": 98, "Installation and commissioning": 99,
    "Contingency and insurance (included)": 100,
}
SURVEY_LINE = ("https://github.com/vamseeachanta/aceengineer-website/blob/"
               "9ec8152968597903d51a895df988a2000fec0692/content/blog/"
               "offshore-wind-farms-what-goes-in-cost-and-limits/farm-elements-costs-and-constraints.html#L319")


def nrel_rows(floating=False):
    """Yield label, original, retained, calculation and original line."""
    if floating:
        yield "Total", FLOAT_FULL, FLOAT_FULL - sum(FLOAT_OMIT.values()), "less three exclusions", IMPACT + "73-L76"
        for name, value in FLOAT_OMIT.items():
            yield name, value, 0, "excluded", IMPACT + "74"
        for name, value in FLOAT_ITEMS.items():
            yield name, value, value, name, IMPACT + "75-L76"
        return

    yield "Total", FULL, BASE, "less three exclusions", INPUTS + "27-L53"
    for name, value in OMIT.items():
        yield name, value, 0, "excluded", IMPACT + str(FIXED_LINES[name])
    for name, value in ITEMS.items():
        yield name, value, value, name, IMPACT + str(FIXED_LINES[name])
    for label, keys, line in [
        ("Foundation with scour", ("Substructure", "Scour protection"), 43),
        ("Cables and substation", ("Array cable", "Offshore substation", "Export cable"), 44),
        ("Foundation, electrical and installation", ("Substructure", "Scour protection", "Array cable",
          "Offshore substation", "Export cable", "Installation"), 60),
        ("Hardware", ("Turbine", "Substructure", "Scour protection", "Array cable",
          "Offshore substation", "Export cable"), 61),
    ]:
        value = sum(ITEMS[k] for k in keys)
        yield label, value, value, " + ".join(keys), IMPACT + str(line)
    yield "Development", FULL_GROUPS["development"], GROUPS["development"], "less lease", IMPACT + "45"
    yield "Soft costs", FULL_GROUPS["soft"], GROUPS["soft"], "less financing and decommissioning", IMPACT + "46"
    yield "Balance of system", 2629, 2629 - OMIT["Lease"], "published less lease", IMPACT + "47"
    total = sum(ITEMS.values())
    bos = total - GROUPS["turbine"] - GROUPS["soft"]
    yield "Balance of system line sum", bos + OMIT["Lease"], bos, "line sum less lease", IMPACT + "62"
    yield "Rounded line sum", total + sum(OMIT.values()), total, "line sum less three exclusions", IMPACT + "63"


def uk_rows():
    yield "Total", UK_TOTAL, INPUTS + "57-L83"
    for item, value in UK_ITEMS.items():
        yield item, value, IMPACT + str(UK_LINES[item])
    for label, keys, number in [
        ("Four main categories", ("Development and project management", "Turbine subtotal",
         "Balance of plant subtotal", "Installation and commissioning"), 101),
        ("Electrical excluding accessories", ("Export cable", "Array cable",
         "Offshore substation", "Onshore substation"), 102),
    ]:
        yield label, sum(UK_ITEMS[k] for k in keys), IMPACT + str(number)
    yield "Geotechnical surveys", 5000, SURVEY_LINE
    for item, value in UK_OTHER.items():
        yield item, value, IMPACT + "104-L106"


def ledger():
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["case", "item", "original_unit", "original", "usd_2024_per_kw",
                     "original_share_pct", "construction_share_pct", "method", "source_line", "factor_source_line"])
    for case, slide, total, deductions in [("Fixed", 37, FULL, OMIT), ("Floating", 40, FLOAT_FULL, FLOAT_OMIT)]:
        base = total - sum(deductions.values())
        for item, old, retained, expression, source in nrel_rows(case == "Floating"):
            method = f"NREL slide {slide}, {expression}"
            if retained:
                method += f", multiply by {CPI_2024} / {CPI_2023} (BLS CPI-U)"
            writer.writerow([case, item, "2023 USD/kW", old,
                             f"{retained * CPI:.1f}" if retained else "excluded",
                             f"{100 * old / total:.1f}", f"{100 * retained / base:.1f}",
                             method, source, INPUTS + "8-L15"])
    for item, amount, source in uk_rows():
        capital = item not in UK_OTHER
        unit = "2024 GBP/MW" + (" per year" if item.endswith("per year") else "")
        writer.writerow(["BVG", item, unit, amount, f"{uk_usd(amount):.1f}",
                         f"{100 * amount / UK_TOTAL:.1f}" if capital else "outside total",
                         "not established" if capital else "outside total",
                         f"BVG / 1000 / {GBP_PER_USD} (IRS UK pound)", source, INPUTS + "18-L23"])
    writer.writerow(["IRENA", "World average", "2024 USD/kW", WORLD, WORLD, "100.0",
                     "not established", "Table S1, unchanged, embedded amounts not established",
                     INPUTS + "87-L119", INPUTS + "87-L94"])
    return out.getvalue()
