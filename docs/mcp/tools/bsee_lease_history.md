# `bsee_lease_history`

`bsee_lease_history` lists the BOEM records of a US Gulf lease, or of every lease on a block, in date order: owners with their share and dates, operator designations, segregations, remarks, status and deepwater field. It is a listing of public records, not a title opinion.

| Input | Meaning |
|---|---|
| `lease` | BOEM lease number, such as `G28148` or `OCS-G 28148`. A number without a letter is read as a G lease |
| `area`, `block` | Two-letter area code and block number from 1 to 9999. Give either these or `lease` |
| `as_of` | Optional date, `YYYY-MM-DD`, not after the retrieval date. Keeps the rows dated up to it and adds `holders_by_lease`, the owners on that date |
| `first_row` | Optional. A reply holds at most 100 rows. `row_count` gives the total, and a warning names the next `first_row`. Where `holder_periods` has more than 100 holdings, `first_row` counts them too |

## What is on file

The BOEM files hold 79 MB, too much to bundle. The records on file are a subset: every lease on a block that has a lease in force, or that is in BOEM's deepwater qualified field list, on the retrieval date. That is 5,479 of 31,721 leases, on 1,997 blocks. Each of those leases has all its records. A lease or block outside the subset is refused; the refusal does not mean that BOEM has no record. `source` gives the retrieval time, the address and sha256 of each BOEM archive, and the rule.

Two kinds of lease can be found in one way only:

- A block numbered with a letter, such as HI A 573: by `lease`.
- An old lease that BOEM numbers without a letter, such as 00026: by `area` and `block`.

## Reading the result

- The same assignment can appear in several BOEM files, and each record is a row. Do not add `share_pct` over rows.
- `source_file` and `source_record` name the BOEM file and the record in it, header excluded.
- Undated rows, such as the current status, come last. With `as_of` they are left out.
- In `mv_lease_owners_main`, status `C` marks current owners at retrieval. Status `T` marks a `terminated_interest`. Its effective date is the start of the interest.
- `share_pct` applies to the interest and portion described in that row. Holders show record title. Read `detail` for depth limits on `operating_rights` and the scope of other `assignment_group` rows.
- On multi-block leases, location records keep their own area and block. Lease-wide events leave these fields null.
- `not_issued` covers REJECT, NO-ISS and NO-EXE. A dated `cancelled` event appears from the cancellation date onward.

## Owners on a date

The owners come from the serial register file `mv_serreg_lease_owner_remarks`, which lists the full set of owners after each assignment. Only current rows in `mv_lease_owners_main` confirm the set still open at retrieval.

With `as_of`, `holders_by_lease` has one entry for each lease:

| `status` | Meaning |
|---|---|
| `listed` | `holders` is the full set of owners on that date |
| `shares_do_not_add_up` | The listed shares do not total 100 %. `message` gives the total. Do not read it as a full list |
| `not_in_force` | The date is before the lease took effect or after it ended. No owner is given |
| `not_determinable` | The records do not settle the owners on that date. `message` says why. No owner is given |

Without `as_of`, `holder_periods` lists every holding of each lease, and `gaps` gives the dates that cannot be answered. `holding_count` is the number of holdings.

- Each holder has its share, portion (`aliquot`), `start_date` and `end_date`, and its BOEM record. `end_date` is the day the next assignment took effect. Where `end_basis` is `lease ended`, it is the last day of the lease. For a lease closed by consolidation, the last holding day precedes the explicit effective date in the BOEM remarks. The end date is null for a present owner.
- A changed share or portion starts a new holding. The dates are effective dates, which can be earlier than the approval.
- No owner is given where an assignment was approved after one that takes effect later, for the dates between the two; where a record has no date; where owners are listed for only part of the lease; or where the last set differs from the present owners.
- `holders_source` names the two BOEM files, their address and the retrieval date. A date after the retrieval is refused.
- `interest_check` lists each owner list of the lease that does not total 100 % within 0.01, with the reason, for all dates. A warning names the leases.

For example, G28148 changed hands. On 1 January 2010 Hunt Oil Company held 100 %, from 1 May 2006 to 1 February 2013. On 1 June 2015 Anadarko US Offshore and ConocoPhillips held 30 % each, Cobalt International Energy 20 %, and Marathon Oil and Venari Offshore 10 % each.

### `holders_as_of` is deprecated

Read `holders_by_lease` instead. `holders_as_of` leaves in version 2.0.0. It first listed only the present owners who already held their share on the date, so it left out every owner who had since sold. It now repeats the holders of `holders_by_lease` in the layout of `rows`, and is empty for a lease whose owners cannot be given.

## Example

Prompt:

> What does BOEM list for lease G36780: who owns it, since when, and what is its status?

Arguments:

```json
{
  "lease": "G36780"
}
```

Result:

```json
{
  "query": {"lease": "G36780"},
  "leases": ["G36780"],
  "row_count": 8,
  "first_row": 1,
  "rows": [
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": "2019-11-01", "event": "lease_effective", "assignee": null, "company_number": null, "share_pct": null, "aliquot": null, "effective_date": "2019-11-01", "approval_date": null, "end_date": "2029-10-31", "status": "PROD", "sale_number": "253", "sale_date": "2019-08-21", "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": "Primary term ends on end_date", "source_file": "SerialRegRawData/mv_serreg_leases.txt", "source_record": 30487, "source_sha256": "5da6cfd4986fe92826b3681aeadf37a909328b93ad38323069de72552dd5e323", "joined_records": null},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": "2019-11-01", "event": "owner", "assignee": "Hess Corporation", "company_number": "00059", "share_pct": 100.0, "aliquot": "1", "effective_date": "2019-11-01", "approval_date": "2019-11-01", "end_date": null, "status": "C", "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": null, "source_file": "LeaseOwnerRawData/mv_lease_owners_main.txt", "source_record": 48, "source_sha256": "cc03cc24336f309bf14d56b67e73ceee523e628f7ba6d48a70c5abd7a91b5c17", "joined_records": null},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": "2019-11-01", "event": "owner", "assignee": "Hess Corporation", "company_number": "00059", "share_pct": 100.0, "aliquot": "1", "effective_date": "2019-11-01", "approval_date": "2019-11-01", "end_date": null, "status": null, "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": null, "source_file": "SerialRegRawData/mv_serreg_lease_owner_remarks.txt", "source_record": 232755, "source_sha256": "33d02b0e04cd8803396333b65ec56bd4c43b501b64b2757e93302338c87ca0a3", "joined_records": "SerialRegRawData/mv_serreg_companies.txt:1742"},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": "2019-11-01", "event": "owner", "assignee": "Hess Corporation", "company_number": "00059", "share_pct": 100.0, "aliquot": "1", "effective_date": "2019-11-01", "approval_date": "2019-11-01", "end_date": null, "status": null, "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": null, "source_file": "SerialRegRawData/mv_serreg_lease_owners.txt", "source_record": 26524, "source_sha256": "7fa71c7bf622f607146832d6e1c3471835f4a4efa6eaca257332ef6615ea9eda", "joined_records": null},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": "2019-11-01", "event": "operator_designation", "assignee": "Hess Corporation", "company_number": null, "share_pct": null, "aliquot": null, "effective_date": null, "approval_date": null, "end_date": null, "status": null, "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": "Hess Corporation designates Hess Corporation as operator. NW1/4 of Block 727, Mississippi Canyon.", "source_file": "SerialRegRawData/mv_serreg_remarks.txt", "source_record": 1140, "source_sha256": "2a4da4632ab631034b93f46ab76acf01c89e2dc7530c3dbaa093734887a54f06", "joined_records": null},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": "2024-07-23", "event": "remark", "assignee": null, "company_number": null, "share_pct": null, "aliquot": null, "effective_date": null, "approval_date": null, "end_date": null, "status": null, "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": "Placed on continuous production on 06/20/2024.", "source_file": "SerialRegRawData/mv_serreg_remarks.txt", "source_record": 1141, "source_sha256": "2a4da4632ab631034b93f46ab76acf01c89e2dc7530c3dbaa093734887a54f06", "joined_records": null},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": null, "event": "deepwater_field", "assignee": null, "company_number": null, "share_pct": null, "aliquot": null, "effective_date": null, "approval_date": null, "end_date": null, "status": null, "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": "company Hess Corporation; discovered 10/17/2003; field first production 11/1/2014; lease first production 6/20/2024", "source_file": "DeepQualRawData/mv_deep_water_field_leases.txt", "source_record": 571, "source_sha256": "3e4033c10959df5504888ceeb4ddb36cdd3ba7d17470fa4cce0322ec877dc472", "joined_records": null},
    {"lease_number": "G36780", "area_code": "MC", "block_number": 727, "event_date": null, "event": "status", "assignee": null, "company_number": null, "share_pct": null, "aliquot": null, "effective_date": "2019-11-01", "approval_date": null, "end_date": null, "status": "PROD", "sale_number": null, "sale_date": null, "related_leases": null, "field_name_code": "MC682", "field_nickname": "Tubular Bells", "detail": "Status at retrieval; the source gives no status date", "source_file": "LABRawData/mv_lease_area_block.txt", "source_record": 15971, "source_sha256": "64f35aab4aef81d75c3c585f3ed9f8fc07f64109462f9421794002beab66f064", "joined_records": null}
  ],
  "holder_periods": [{"lease_number": "G36780", "status": "listed", "message": null, "holders": [{"assignee": "Hess Corporation", "company_number": "00059", "share_pct": 100.0, "aliquot": "1", "aliquot_description": null, "start_date": "2019-11-01", "start_basis": "lease effective date", "end_date": null, "end_basis": "present owner at retrieval", "effective_date": "2019-11-01", "approval_date": "2019-11-01", "source_file": "SerialRegRawData/mv_serreg_lease_owner_remarks.txt", "source_record": 232755, "source_sha256": "33d02b0e04cd8803396333b65ec56bd4c43b501b64b2757e93302338c87ca0a3", "joined_records": "SerialRegRawData/mv_serreg_companies.txt:1742"}], "gaps": []}],
  "holders_source": [
    {"source_file": "SerialRegRawData/mv_serreg_lease_owner_remarks.txt", "used_for": "dated owner sets", "address": "https://www.data.boem.gov/Leasing/Files/SerialRegRawData.zip", "retrieved": "2026-12-19"},
    {"source_file": "LeaseOwnerRawData/mv_lease_owners_main.txt", "used_for": "check of the present owners", "address": "https://www.data.boem.gov/Leasing/Files/LeaseOwnerRawData.zip", "retrieved": "2026-12-19"}
  ],
  "interest_check": {"flagged_leases": [], "failures": []},
  "holding_count": 1,
  "units": {"share_pct": "percent", "dates": "YYYY-MM-DD"},
  "source": {"publisher": "Bureau of Ocean Energy Management (BOEM), US Department of the Interior", "dataset": "BOEM lease owner, serial register, lease area block and deepwater qualified field raw files", "licence": "US federal government public data", "terms_urls": ["https://www.boem.gov/about-boem/disclaimer-liability-and-endorsement", "https://www.data.boem.gov/Main/HtmlPage.aspx?page=Disclaimer"], "retrieved_utc": "2026-12-19T22:33:49.352509Z", "archives": {"LeaseOwnerRawData": {"source_url": "https://www.data.boem.gov/Leasing/Files/LeaseOwnerRawData.zip", "sha256": "4d4d7d6490a26d01514eafdc8d1de12365b14d1419aeff9291348cb10d41d51a"}, "SerialRegRawData": {"source_url": "https://www.data.boem.gov/Leasing/Files/SerialRegRawData.zip", "sha256": "0c00dc317237196126b2791184f4e264249224603ee2ca6be41bfe6c0635fec1"}, "LABRawData": {"source_url": "https://www.data.boem.gov/Leasing/Files/LABRawData.zip", "sha256": "082f7a22b5f9887e451e4e97ca3b5ca3df7e77f9cfd18ab2b0fab0885dfa805e"}, "DeepQualRawData": {"source_url": "https://www.data.boem.gov/Other/Files/DeepQualRawData.zip", "sha256": "a6efcf3b341c3366937016ea019a746cbac0abdac768215243b120ff23d92ff8"}}, "coverage": {"rule": "Every lease on a block that has a lease in force, or that is in BOEM's deepwater qualified field list, on the retrieval date", "in_force_status_codes": ["DSO", "OPERNS", "PRIMRY", "PROD", "SOP", "UNIT"], "blocks": 1997, "numbered_blocks": 1987, "leases": 5479, "leases_in_source": 31721}}
}
```
