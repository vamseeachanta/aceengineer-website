"""Series lists and sector mapping for the AI and work article (content/blog/where-engineering-and-trade-work-is-going-2027.html).

Sectors are the 11 GICS stock market sectors. Each maps to NAICS industries that BLS publishes.
A component names its CES payroll series, the nearest JOLTS industry, the BTOS two-digit sector
and the BLS Employment Projections matrix code. 'minus' subtracts a component (payrolls and matrix only).
"""

SECTORS = [
    ("Energy", [
        ("211", "Oil and gas extraction", "CES1021100001", "CES1021100003", "110099", "21", "211000"),
        ("213", "Support activities for mining", "CES1021300001", "CES1021300003", "110099", "21", "213000"),
        ("324", "Petroleum and coal products", "CES3232400001", "CES3232400003", "340000", "31-33", "324000"),
    ]),
    ("Materials", [
        ("212", "Mining, except oil and gas", "CES1021200001", "CES1021200003", "110099", "21", "212000"),
        ("322", "Paper products", "CES3232200001", "CES3232200003", "340000", "31-33", "322000"),
        ("325 less 3254", "Chemicals, except pharmaceuticals", "CES3232500001", "CES3232500003", "340000", "31-33", "325000"),
        ("327", "Nonmetallic mineral products", "CES3132700001", "CES3132700003", "320000", "31-33", "327000"),
        ("331", "Primary metals", "CES3133100001", "CES3133100003", "320000", "31-33", "331000"),
    ]),
    ("Industrials", [
        ("23", "Construction", "CES2000000001", "CES2000000003", "230000", "23", "230000"),
        ("332", "Fabricated metal products", "CES3133200001", "CES3133200003", "320000", "31-33", "332000"),
        ("333", "Machinery", "CES3133300001", "CES3133300003", "320000", "31-33", "333000"),
        ("335", "Electrical equipment and appliances", "CES3133500001", "CES3133500003", "320000", "31-33", "335000"),
        ("3364", "Aerospace products and parts", "CES3133640001", "CES3133640003", "320000", "31-33", "336400"),
        ("48-49", "Transportation and warehousing", "CES4300000001", "CES4300000003", "480099", "48-49", "48-490"),
        ("5413", "Architectural and engineering services", "CES6054130001", "CES6054130003", "540099", "54", "541300"),
        ("5416", "Management and technical consulting", "CES6054160001", "CES6054160003", "540099", "54", "541600"),
        ("561", "Administrative and support services", "CES6056100001", "CES6056100003", "540099", "56", "561000"),
    ]),
    ("Consumer discretionary", [
        ("3361-3", "Motor vehicles and parts", "CES3133600101", "CES3133600103", "320000", "31-33", ["336100", "336300"]),
        ("44-45 less 445", "Retail, except food and beverage", "CES4200000001", "CES4200000003", "440000", "44-45", "44-450"),
        ("72", "Accommodation and food services", "CES7072000001", "CES7072000003", "720000", "72", "720000"),
    ]),
    ("Consumer staples", [
        ("311", "Food manufacturing", "CES3231100001", "CES3231100003", "340000", "31-33", "311000"),
        ("445", "Food and beverage retailers", "CES4244500001", "CES4244500003", "440000", "44-45", "445000"),
    ]),
    ("Health care", [
        ("621-623", "Health care (ambulatory, hospitals, nursing)", "CES6562000101", "CES6562000103", "620000", "62", ["621000", "622000", "623000"]),
        ("3254", "Pharmaceuticals and medicines", "CES3232540001", "CES3232540003", "340000", "31-33", "325400"),
        ("3391", "Medical equipment and supplies", "CES3133910001", "CES3133910003", "320000", "31-33", "339100"),
    ]),
    ("Financials", [
        ("52", "Finance and insurance", "CES5552000001", "CES5552000003", "520000", "52", "520000"),
    ]),
    ("Information technology", [
        ("334", "Computer and electronic products", "CES3133400001", "CES3133400003", "320000", "31-33", "334000"),
        ("5132", "Software publishers", "CES5051320001", "CES5051320003", "510000", "51", "513200"),
        ("518", "Computing infrastructure and data processing", "CES5051800001", "CES5051800003", "510000", "51", "518000"),
        ("5415", "Computer systems design", "CES6054150001", "CES6054150003", "540099", "54", "541500"),
    ]),
    ("Communication services", [
        ("5131", "Newspaper, periodical and book publishers", "CES5051310001", "CES5051310003", "510000", "51", "513100"),
        ("512", "Motion picture and sound recording", "CES5051200001", "CES5051200003", "510000", "51", "512000"),
        ("516", "Broadcasting and content providers", "CES5051600001", "CES5051600003", "510000", "51", "516000"),
        ("517", "Telecommunications", "CES5051700001", "CES5051700003", "510000", "51", "517000"),
        ("519", "Web search portals and other information", "CES5051900001", "CES5051900003", "510000", "51", "519000"),
    ]),
    ("Utilities", [
        ("22", "Utilities", "CES4422000001", "CES4422000003", "480099", "22", "221000"),
    ]),
    ("Real estate", [
        ("531", "Real estate", "CES5553100001", "CES5553100003", "530000", "53", "531000"),
    ]),
]

# Subtracted from a component above: (component code, CES payroll series, matrix code).
MINUS = {
    "325 less 3254": ("CES3232540001", "325400"),
    "44-45 less 445": ("CES4244500001", "445000"),
}

TOTAL = {"payroll": "CES0000000001", "private_pay": "CES0500000003"}

JOLTS_INDUSTRIES = {
    "000000": "Total nonfarm", "110099": "Mining and logging", "230000": "Construction",
    "320000": "Durable goods manufacturing", "340000": "Nondurable goods manufacturing",
    "440000": "Retail trade", "480099": "Transportation, warehousing and utilities",
    "510000": "Information", "520000": "Finance and insurance", "530000": "Real estate and rental and leasing",
    "540099": "Professional and business services", "620000": "Health care and social assistance",
    "720000": "Accommodation and food services",
}

def jolts(ind, element):
    return f"JTS{ind}000000000{element}L"

# Current Population Survey series for people the headline rate leaves out.
CPS = {
    "LNS14000000": "Unemployment rate (U-3), seasonally adjusted",
    "LNS13327709": "U-6 rate: unemployed, marginally attached and part time for economic reasons, seasonally adjusted",
    "LNU05026645": "Discouraged workers, not seasonally adjusted (thousands)",
    "LNU05026642": "Marginally attached to the labor force, not seasonally adjusted (thousands)",
    "LNS15026639": "Not in the labor force, want a job now, seasonally adjusted (thousands)",
    "LNS15000000": "Not in the labor force, seasonally adjusted (thousands)",
    "LNS11300000": "Labor force participation rate, seasonally adjusted",
    "LNS11300060": "Labor force participation rate, ages 25 to 54, seasonally adjusted",
    "LNS12032194": "Part time for economic reasons, seasonally adjusted (thousands)",
    "LNS12032192": "Self-employed, unincorporated, nonagricultural industries, seasonally adjusted (thousands)",
    "LNS12027714": "Self-employed, unincorporated, all industries, seasonally adjusted (thousands)",
}

OTHER = {"PRS85006093": "Nonfarm business labor productivity, output per hour, index"}


def all_series():
    ids = []
    for _, comps in SECTORS:
        for c in comps:
            ids += [c[2], c[3]]
    ids += [m[0] for m in MINUS.values()]
    ids += list(TOTAL.values())
    for ind in JOLTS_INDUSTRIES:
        ids += [jolts(ind, "JO"), jolts(ind, "HI")]
    ids.append(jolts("000000", "LD"))
    ids += list(CPS) + list(OTHER)
    seen = []
    for i in ids:
        if i not in seen:
            seen.append(i)
    return seen


def matrix_codes():
    codes = ["TE1000"]
    for _, comps in SECTORS:
        for c in comps:
            codes += c[6] if isinstance(c[6], list) else [c[6]]
    codes += [m[1] for m in MINUS.values()]
    return list(dict.fromkeys(codes))
