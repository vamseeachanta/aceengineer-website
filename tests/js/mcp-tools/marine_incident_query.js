'use strict';

// Refused inputs for marine_incident_query (read by tests/js/mcp-server.test.js). The example is MAIB groundings 2021 to 2022.
module.exports = {
  badInputs: [
    ['missing source', a => { delete a.source; }, /source: field required/],
    ['missing start year', a => { delete a.start_year; }, /start_year: field required/],
    ['missing end year', a => { delete a.end_year; }, /end_year: field required/],
    ['an unknown source', a => { a.source = 'emsa'; }, /source: must be one of/],
    ['a source without a real snapshot', a => { a.source = 'ntsb'; }, /source: ntsb is not held in the snapshot \(held: maib\)/],
    ['an unknown incident type', a => { a.incident_type = 'near_miss'; }, /incident_type: must be one of/],
    ['an unknown vessel type', a => { a.vessel_type = 'yacht'; }, /vessel_type: must be one of/],
    ['man overboard for MAIB', a => { a.incident_type = 'man_overboard'; }, /incident_type: maib does not classify man_overboard/],
    ['a sea region for MAIB', a => { a.region = 'north_sea'; }, /region: maib gives a coastal state, not a sea region/],
    ['an end before the start', a => { a.end_year = 2020; }, /end_year: must not be before start_year/],
    ['a start before the snapshot', a => { a.start_year = 2019; }, /start_year: 2019 is outside the maib years held in the snapshot, 2020-2026/],
    ['an end after the snapshot', a => { a.end_year = 2027; }, /end_year: 2027 is outside the maib years held/],
    ['a field the tool does not take', a => { a.rate = true; }, /unknown field/],
  ],
  overflowFields: [],
  uncited: true,
};
