# `bsee_well_status`

`bsee_well_status` looks up US Gulf wellbores in the BSEE borehole file. Its only input is `api`, a string of ASCII digits. Use 12 digits for one bore or 10 digits for every bore under the API in API order. Keep leading zeros. The tool refuses other formats and extra fields. An unknown API returns `found: false`, an empty `bores` list, a `not_found` note and a warning.

Each bore gives its API-12, name and suffix, status code and meaning, status date, spud date, total-depth date, depths, surface and bottom lease, area and block, and surface coordinates. The [BSEE file layout](https://www.data.bsee.gov/Main/HtmlPage.aspx?page=borehole) assigns two characters to the area and six to the block. It omits the coordinate datum. The tool returns latitude and longitude unchanged.

[BSEE’s borehole query](https://www.data.bsee.gov/Well/Borehole/Default.aspx) labels all three depths in feet. Measured depth and true vertical depth start at the rig kelly bushing. Water depth runs from the water level to the mud line. Blank depths return `null`. Depths masked with `#####` also return `null` and appear in `masked_in_source`. A published `00000` water depth returns 0 ft.

The tool ports `worldenergydata.bsee.borehole_status.mcp_tool`. The engine’s `write_well_status_snapshot` extracts 16 columns from all 55,601 rows of BSEE `5010.txt`, dated 27 Dec 2026 and retrieved 31 Dec 2026. The tool verifies the snapshot by SHA-256. Each answer names the file and retrieval date and gives the snapshot age in `validity_range`. [BSEE’s disclaimer](https://www.data.bsee.gov/Main/HtmlPage.aspx?page=Disclaimer) warns that this working database may contain errors. It is unsuitable for legal or navigational use.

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
