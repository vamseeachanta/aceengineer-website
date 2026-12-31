# `bsee_well_status`

`bsee_well_status` returns the BSEE borehole record of one US Gulf wellbore (a 12-digit API number), or of every bore under a 10-digit API number, in API order. Each bore gives the API-12, well name and suffix, BSEE status code and its meaning, status, spud and total-depth dates, water depth, measured and true vertical depth (ft, from the kelly bushing), surface and bottom lease, area and block, and surface latitude and longitude as published. BSEE does not state the coordinate datum, and the tool does not convert it. Depths that BSEE masks (#####) are null and named in `masked_in_source`. An unknown API returns `found: false` with a note, never an empty success. An API that is not 10 or 12 digits and any extra field are refused. The data are the 16 snapshot columns of every row of BSEE 5010.txt (55,601 bores, file dated 27 Dec 2026, retrieved 31 Dec 2026), cut by the engine's `write_well_status_snapshot` and pinned by sha256; the tool is a port of `worldenergydata.bsee.borehole_status.mcp_tool`. BSEE terms: a working database, errors may exist, not a legal document. Every answer names the file, its retrieval date and the snapshot age.

Prompt:

> What is the status and depth of the US Gulf wellbore with API number 608124005900?

Arguments:

```json
{
  "api": "608124005900"
}
```

Result:

```json
{
  "query": {
    "api": "608124005900"
  },
  "found": true,
  "bores": [
    {
      "api12": "608124005900",
      "well_name": "A012",
      "well_name_suffix": "ST00BP00",
      "status_code": "COM",
      "status_meaning": "Borehole completed",
      "status_date": "2026-05-15",
      "spud_date": "2013-02-24",
      "total_depth_date": "2026-02-07",
      "water_depth_ft": 5189,
      "measured_depth_ft": 23217,
      "true_vertical_depth_ft": 21452,
      "bottom_lease": "G16942",
      "surface_lease": "G16942",
      "surface_area": "WR",
      "surface_block": "0029",
      "bottom_area": "WR",
      "bottom_block": "0029",
      "surface_latitude": 26.932543,
      "surface_longitude": -90.520195,
      "masked_in_source": []
    }
  ],
  "status_definitions_url": "https://www.data.bsee.gov/Main/HtmlPage.aspx?page=boreholeFields",
  "notes": [
    "Surface latitude and longitude as published in the BSEE borehole file. The BSEE layout page does not state the datum; it is not converted.",
    "Depths as published, in feet. The BSEE layout states feet for true vertical depth only; measured and true vertical depth are from the rig kelly bushing; water depth is water level to mud line."
  ],
  "source": {
    "dataset": "BSEE Borehole raw data (5010.txt)",
    "address": "https://www.data.bsee.gov/Well/Files/5010delimit.zip",
    "member": "5010.txt",
    "member_modified": "2026-12-27T07:59:04",
    "retrieved": "2026-12-31",
    "archive_sha256": "34bf09579100b4dc083eca1656543bf9fbd34da426ce78ae1879513e964eb83e",
    "licence": "US Government work (BSEE, US Department of the Interior); 17 U.S.C. 105. BSEE terms: Working database; errors may exist; not a legal document; not for navigational use. No explicit licence stated on download page.",
    "terms_url": "https://www.data.bsee.gov/Main/HtmlPage.aspx?page=Disclaimer"
  }
}
```
