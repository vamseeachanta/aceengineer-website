# `bsee_field_reserves`

`bsee_field_reserves` returns BOEM’s historical estimates of original reserves, cumulative production and remaining reserves for one US Gulf field. The [2024 vintage](https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip) gives estimates as of December 31 of each available year. These may differ from earlier publications. For example, the 2024 vintage lists 501,350,586 bbl of remaining oil for MC807 in 2008. The [2008 history](https://www.boem.gov/sites/default/files/uploadedFiles/BOEM/Oil_and_Gas_Energy_Program/Resource_Evaluation/Reserves_Inventory/2008GOMR-ReservesHistory.pdf#page=150) lists 444,759,688 bbl for the same field and year.

Supply only `field`, a BOEM field name code such as `MC807`. The tool accepts up to 12 characters, including surrounding spaces. Use two letters, an optional space, up to four digits and an optional final letter. Case does not matter. A partial match returns candidate codes without quantities. Unknown and malformed codes are refused. The history gives no text name, operator or water depth.

The headline uses the latest year listed for the field (`as_of_year`). Oil in MMbbl and gas in Bcf equal the workbook values in bbl and Mcf divided by 1,000,000. `history` gives oil, gas and BOE together in source units for every available year. The snapshot contains 43,386 rows for 1,343 fields across 47 years from 1975 to 2024. It has no rows for 2020 through 2022.

## Balance warnings

[BOEM defines original reserves](https://www.boem.gov/sites/default/files/documents/oil-gas-energy/leasing/BOEM2026-010_2025EstimatedOilandGasReservesReport.pdf?VersionId=nQhZx77s8nK6FOvay7ZZ2bRq6DWEIBMV#page=8) as cumulative production plus remaining reserves. The tool checks oil and gas separately wherever all three values are present. The response and report flag discrepancies and retain BOEM’s figures. BOE comes directly from the workbook.

For EI330 in 2024, original minus cumulative is −32,308,588 bbl of oil and −9,703,732 Mcf of gas. BOEM reports 31,314,736 bbl and 65,469,503 Mcf remaining. Check these figures against the source before using them.

The tool ports `worldenergydata.bsee.fieldreserves_loader.mcp_tool` and checks the snapshot’s gzip and CSV files against their recorded SHA-256 digests. Each response identifies the workbook dated 2026-05-19, the retrieval date of 2026-12-31 and the snapshot age. [BOEM excludes navigational use](https://www.data.boem.gov/Main/HtmlPage.aspx?page=Disclaimer).

## Example

Prompt:

> What are the original and remaining oil and gas reserves of US Gulf field MC807 according to BOEM?

Arguments:

```json
{
  "field": "MC807"
}
```

Result:

```json
{
  "query": {
    "field": "MC807"
  },
  "field_code": "MC807",
  "field_name": "MC807",
  "discovery_year": 1989,
  "field_class": "PDP",
  "as_of_year": 2024,
  "original_oil_mmbbl": 2102.900219,
  "original_gas_bcf": 2657.588093,
  "remaining_oil_mmbbl": 303.624668,
  "remaining_gas_bcf": 373.889038,
  "history": [
    {
      "year": 1993,
      "field_class": "PDP",
      "original_oil_bbl": 161304440,
      "original_gas_mcf": 227568474,
      "original_boe_bbl": 201797051,
      "cumulative_oil_bbl": 0,
      "cumulative_gas_mcf": 0,
      "cumulative_boe_bbl": 0,
      "remaining_oil_bbl": 161304440,
      "remaining_gas_mcf": 227568474,
      "remaining_boe_bbl": 201797051
    },
    {
      "year": 1994,
      "field_class": "PDP",
      "original_oil_bbl": 203097697,
      "original_gas_mcf": 285946946,
      "original_boe_bbl": 253977937,
      "cumulative_oil_bbl": 0,
      "cumulative_gas_mcf": 0,
      "cumulative_boe_bbl": 0,
      "remaining_oil_bbl": 203097697,
      "remaining_gas_mcf": 285946946,
      "remaining_boe_bbl": 253977937
    },
    {
      "year": 1995,
      "field_class": "PDP",
      "original_oil_bbl": 203097697,
      "original_gas_mcf": 285946946,
      "original_boe_bbl": 253977937,
      "cumulative_oil_bbl": 0,
      "cumulative_gas_mcf": 0,
      "cumulative_boe_bbl": 0,
      "remaining_oil_bbl": 203097697,
      "remaining_gas_mcf": 285946946,
      "remaining_boe_bbl": 253977937
    },
    {
      "year": 1996,
      "field_class": "PDP",
      "original_oil_bbl": 346160670,
      "original_gas_mcf": 406267604,
      "original_boe_bbl": 418450279,
      "cumulative_oil_bbl": 5594570,
      "cumulative_gas_mcf": 6530547,
      "cumulative_boe_bbl": 6756589,
      "remaining_oil_bbl": 340566100,
      "remaining_gas_mcf": 399737057,
      "remaining_boe_bbl": 411693690
    },
    {
      "year": 1997,
      "field_class": "PDP",
      "original_oil_bbl": 686473090,
      "original_gas_mcf": 1077663739,
      "original_boe_bbl": 878228204,
      "cumulative_oil_bbl": 37587434,
      "cumulative_gas_mcf": 39070684,
      "cumulative_boe_bbl": 44539513,
      "remaining_oil_bbl": 648885656,
      "remaining_gas_mcf": 1038593055,
      "remaining_boe_bbl": 833688691
    },
    {
      "year": 1998,
      "field_class": "PDP",
      "original_oil_bbl": 705334114,
      "original_gas_mcf": 961530386,
      "original_boe_bbl": 876424930,
      "cumulative_oil_bbl": 80773487,
      "cumulative_gas_mcf": 81481822,
      "cumulative_boe_bbl": 95272032,
      "remaining_oil_bbl": 624560627,
      "remaining_gas_mcf": 880048564,
      "remaining_boe_bbl": 781152898
    },
    {
      "year": 1999,
      "field_class": "PDP",
      "original_oil_bbl": 714610165,
      "original_gas_mcf": 1028107505,
      "original_boe_bbl": 897547444,
      "cumulative_oil_bbl": 140734770,
      "cumulative_gas_mcf": 150297880,
      "cumulative_boe_bbl": 167478165,
      "remaining_oil_bbl": 573875395,
      "remaining_gas_mcf": 877809625,
      "remaining_boe_bbl": 730069279
    },
    {
      "year": 2000,
      "field_class": "PDP",
      "original_oil_bbl": 745492858,
      "original_gas_mcf": 1058885302,
      "original_boe_bbl": 933906613,
      "cumulative_oil_bbl": 224754370,
      "cumulative_gas_mcf": 260447060,
      "cumulative_boe_bbl": 271097263,
      "remaining_oil_bbl": 520738488,
      "remaining_gas_mcf": 798438242,
      "remaining_boe_bbl": 662809350
    },
    {
      "year": 2001,
      "field_class": "PDP",
      "original_oil_bbl": 1071049815,
      "original_gas_mcf": 1467753696,
      "original_boe_bbl": 1332215953,
      "cumulative_oil_bbl": 321622783,
      "cumulative_gas_mcf": 392572768,
      "cumulative_boe_bbl": 391475589,
      "remaining_oil_bbl": 749427032,
      "remaining_gas_mcf": 1075180928,
      "remaining_boe_bbl": 940740364
    },
    {
      "year": 2002,
      "field_class": "PDP",
      "original_oil_bbl": 1209972572,
      "original_gas_mcf": 1759887057,
      "original_boe_bbl": 1523119736,
      "cumulative_oil_bbl": 414631297,
      "cumulative_gas_mcf": 510084330,
      "cumulative_boe_bbl": 505393633,
      "remaining_oil_bbl": 795341275,
      "remaining_gas_mcf": 1249802727,
      "remaining_boe_bbl": 1017726103
    },
    {
      "year": 2003,
      "field_class": "PDP",
      "original_oil_bbl": 1371072477,
      "original_gas_mcf": 1833921521,
      "original_boe_bbl": 1697393032,
      "cumulative_oil_bbl": 511421942,
      "cumulative_gas_mcf": 640347489,
      "cumulative_boe_bbl": 625362776,
      "remaining_oil_bbl": 859650535,
      "remaining_gas_mcf": 1193574032,
      "remaining_boe_bbl": 1072030256
    },
    {
      "year": 2004,
      "field_class": "PDP",
      "original_oil_bbl": 1287241138,
      "original_gas_mcf": 1791366486,
      "original_boe_bbl": 1605989623,
      "cumulative_oil_bbl": 610946206,
      "cumulative_gas_mcf": 790310589,
      "cumulative_boe_bbl": 751570866,
      "remaining_oil_bbl": 676294932,
      "remaining_gas_mcf": 1001055897,
      "remaining_boe_bbl": 854418757
    },
    {
      "year": 2005,
      "field_class": "PDP",
      "original_oil_bbl": 1355586046,
      "original_gas_mcf": 1866699894,
      "original_boe_bbl": 1687739052,
      "cumulative_oil_bbl": 673096608,
      "cumulative_gas_mcf": 875719452,
      "cumulative_boe_bbl": 828918575,
      "remaining_oil_bbl": 682489438,
      "remaining_gas_mcf": 990980442,
      "remaining_boe_bbl": 858820477
    },
    {
      "year": 2006,
      "field_class": "PDP",
      "original_oil_bbl": 1355586067,
      "original_gas_mcf": 1866709497,
      "original_boe_bbl": 1687740782,
      "cumulative_oil_bbl": 734663085,
      "cumulative_gas_mcf": 959606267,
      "cumulative_boe_bbl": 905411531,
      "remaining_oil_bbl": 620922982,
      "remaining_gas_mcf": 907103230,
      "remaining_boe_bbl": 782329251
    },
    {
      "year": 2007,
      "field_class": "PDP",
      "original_oil_bbl": 1294904780,
      "original_gas_mcf": 1804086932,
      "original_boe_bbl": 1615916690,
      "cumulative_oil_bbl": 809891559,
      "cumulative_gas_mcf": 1057727663,
      "cumulative_boe_bbl": 998099328,
      "remaining_oil_bbl": 485013221,
      "remaining_gas_mcf": 746359269,
      "remaining_boe_bbl": 617817362
    },
    {
      "year": 2008,
      "field_class": "PDP",
      "original_oil_bbl": 1373124546,
      "original_gas_mcf": 1906254316,
      "original_boe_bbl": 1712315706,
      "cumulative_oil_bbl": 871773960,
      "cumulative_gas_mcf": 1135246798,
      "cumulative_boe_bbl": 1073775170,
      "remaining_oil_bbl": 501350586,
      "remaining_gas_mcf": 771007518,
      "remaining_boe_bbl": 638540536
    },
    {
      "year": 2009,
      "field_class": "PDP",
      "original_oil_bbl": 1325901979,
      "original_gas_mcf": 1871387911,
      "original_boe_bbl": 1658889152,
      "cumulative_oil_bbl": 938524828,
      "cumulative_gas_mcf": 1215687038,
      "cumulative_boe_bbl": 1154839248,
      "remaining_oil_bbl": 387377151,
      "remaining_gas_mcf": 655700873,
      "remaining_boe_bbl": 504049904
    },
    {
      "year": 2010,
      "field_class": "PDP",
      "original_oil_bbl": 1348975647,
      "original_gas_mcf": 1889372948,
      "original_boe_bbl": 1685163004,
      "cumulative_oil_bbl": 994395905,
      "cumulative_gas_mcf": 1285293336,
      "cumulative_boe_bbl": 1223095787,
      "remaining_oil_bbl": 354579742,
      "remaining_gas_mcf": 604079612,
      "remaining_boe_bbl": 462067217
    },
    {
      "year": 2011,
      "field_class": "PDP",
      "original_oil_bbl": 1370824610,
      "original_gas_mcf": 1928466725,
      "original_boe_bbl": 1713968155,
      "cumulative_oil_bbl": 1044503054,
      "cumulative_gas_mcf": 1347872998,
      "cumulative_boe_bbl": 1284338107,
      "remaining_oil_bbl": 326321556,
      "remaining_gas_mcf": 580593727,
      "remaining_boe_bbl": 429630048
    },
    {
      "year": 2012,
      "field_class": "PDP",
      "original_oil_bbl": 1400428480,
      "original_gas_mcf": 1963128550,
      "original_boe_bbl": 1749739610,
      "cumulative_oil_bbl": 1085532826,
      "cumulative_gas_mcf": 1397043033,
      "cumulative_boe_bbl": 1334116996,
      "remaining_oil_bbl": 314895654,
      "remaining_gas_mcf": 566085517,
      "remaining_boe_bbl": 415622614
    },
    {
      "year": 2013,
      "field_class": "PDP",
      "original_oil_bbl": 1391526093,
      "original_gas_mcf": 1952771867,
      "original_boe_bbl": 1738994397,
      "cumulative_oil_bbl": 1124542200,
      "cumulative_gas_mcf": 1445748036,
      "cumulative_boe_bbl": 1381792740,
      "remaining_oil_bbl": 266983893,
      "remaining_gas_mcf": 507023831,
      "remaining_boe_bbl": 357201657
    },
    {
      "year": 2014,
      "field_class": "PDP",
      "original_oil_bbl": 1456064519,
      "original_gas_mcf": 2039249778,
      "original_boe_bbl": 1818920351,
      "cumulative_oil_bbl": 1174155477,
      "cumulative_gas_mcf": 1506302481,
      "cumulative_boe_bbl": 1442180829,
      "remaining_oil_bbl": 281909042,
      "remaining_gas_mcf": 532947297,
      "remaining_boe_bbl": 376739522
    },
    {
      "year": 2015,
      "field_class": "PDP",
      "original_oil_bbl": 1486050002,
      "original_gas_mcf": 2050909244,
      "original_boe_bbl": 1850980472,
      "cumulative_oil_bbl": 1225220575,
      "cumulative_gas_mcf": 1569302190,
      "cumulative_boe_bbl": 1504455840,
      "remaining_oil_bbl": 260829427,
      "remaining_gas_mcf": 481607054,
      "remaining_boe_bbl": 346524632
    },
    {
      "year": 2016,
      "field_class": "PDP",
      "original_oil_bbl": 1696609992,
      "original_gas_mcf": 2291824946,
      "original_boe_bbl": 2104408025,
      "cumulative_oil_bbl": 1282474003,
      "cumulative_gas_mcf": 1648264411,
      "cumulative_boe_bbl": 1575759485,
      "remaining_oil_bbl": 414135989,
      "remaining_gas_mcf": 643560535,
      "remaining_boe_bbl": 528648540
    },
    {
      "year": 2017,
      "field_class": "PDP",
      "original_oil_bbl": 1871251107,
      "original_gas_mcf": 2542742058,
      "original_boe_bbl": 2323696313,
      "cumulative_oil_bbl": 1352910699,
      "cumulative_gas_mcf": 1740915317,
      "cumulative_boe_bbl": 1662682108,
      "remaining_oil_bbl": 518340408,
      "remaining_gas_mcf": 801826741,
      "remaining_boe_bbl": 661014205
    },
    {
      "year": 2018,
      "field_class": "PDP",
      "original_oil_bbl": 1741938342,
      "original_gas_mcf": 2319987553,
      "original_boe_bbl": 2154747515,
      "cumulative_oil_bbl": 1426642400,
      "cumulative_gas_mcf": 1828035117,
      "cumulative_boe_bbl": 1751915552,
      "remaining_oil_bbl": 315295942,
      "remaining_gas_mcf": 491952436,
      "remaining_boe_bbl": 402831963
    },
    {
      "year": 2019,
      "field_class": "PDP",
      "original_oil_bbl": 1977136473,
      "original_gas_mcf": 2609379930,
      "original_boe_bbl": 2441438949,
      "cumulative_oil_bbl": 1503970681,
      "cumulative_gas_mcf": 1921758874,
      "cumulative_boe_bbl": 1845920657,
      "remaining_oil_bbl": 473165792,
      "remaining_gas_mcf": 687621056,
      "remaining_boe_bbl": 595518292
    },
    {
      "year": 2023,
      "field_class": "PDP",
      "original_oil_bbl": 2102927779,
      "original_gas_mcf": 2657623672,
      "original_boe_bbl": 2575814556,
      "cumulative_oil_bbl": 1740058699,
      "cumulative_gas_mcf": 2212956702,
      "cumulative_boe_bbl": 2133823239,
      "remaining_oil_bbl": 362869080,
      "remaining_gas_mcf": 444666970,
      "remaining_boe_bbl": 441991317
    },
    {
      "year": 2024,
      "field_class": "PDP",
      "original_oil_bbl": 2102900219,
      "original_gas_mcf": 2657588093,
      "original_boe_bbl": 2575780666,
      "cumulative_oil_bbl": 1799275551,
      "cumulative_gas_mcf": 2283699055,
      "cumulative_boe_bbl": 2205627696,
      "remaining_oil_bbl": 303624668,
      "remaining_gas_mcf": 373889038,
      "remaining_boe_bbl": 370152970
    }
  ],
  "notes": [
    "BOEM reports estimates as of December 31 of each available year. The 2024 vintage omits 2020 through 2022. as_of_year is the latest year listed for the field.",
    "Source units: oil and BOE in bbl, gas in Mcf (from the workbook's formatted sheet). MMbbl and Bcf values are those divided by 1,000,000.",
    "The reserve history gives no text field name or water depth; field_name is the BOEM field name code."
  ],
  "source": {
    "publisher": "Bureau of Ocean Energy Management (BOEM)",
    "dataset": "BOEM reserve history for fields, Gulf of America OCS Region, as of December 31, 2024",
    "address": "https://www.data.boem.gov/FieldReserves/Files/2024%20Hist.zip",
    "member": "2024 HIST/2024  Reserve History for Fields - GOA OCS Region, December 31, 2024.xlsx",
    "sheet": "2024 OFFLDHIST",
    "member_modified": "2026-05-19T11:04:54",
    "archive_sha256": "8366f35a271b8a29b97bdfde55d08844cbde15a51319d6449c72b806f2f02d53",
    "retrieved_utc": "2026-12-31T10:55:09Z",
    "licence": "US Government work (BOEM, US Department of the Interior); 17 U.S.C. 105. BOEM terms: this data is not for navigational use.",
    "terms_url": "https://www.data.boem.gov/Main/HtmlPage.aspx?page=Disclaimer"
  }
}
```

## Continual improvement

When BOEM publishes a new vintage, compare its year coverage and reserve balances with this snapshot before updating the examples.
