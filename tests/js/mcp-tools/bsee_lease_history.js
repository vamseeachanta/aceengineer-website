'use strict';

// Refused inputs for bsee_lease_history (read by tests/js/mcp-server.test.js). The example is a block.
const lease = (a, value) => { delete a.area; delete a.block; a.lease = value; };

module.exports = {
  badInputs: [
    ['nothing to look up', a => { delete a.area; delete a.block; }, /area: give either lease, or area with block/],
    ['area without a block', a => { delete a.block; }, /block: give either lease, or area with block/],
    ['block without an area', a => { delete a.area; }, /area: give either lease, or area with block/],
    ['lease and block', a => { a.lease = 'G09868'; }, /lease: give either lease, or area with block, not both/],
    ['field code as lease', a => lease(a, 'MC778'), /lease: must match the pattern/],
    ['lease with a path', a => lease(a, '../G09868'), /lease: must match the pattern/],
    ['lease as a number', a => lease(a, 9868), /lease: must be string/],
    ['lease that is too long', a => lease(a, 'OCS-G 1234567'), /lease: must have at most 12 characters/],
    ['lease that is not on file', a => lease(a, 'G99999'), /lease: not in the records on file, received "G99999"\..*does not mean that BOEM has no record\. Check the lease number, or look the lease up by area and block\.$/],
    ['old lease without a letter', a => lease(a, '00026'), /read as a G lease; find an old lease that has no letter by area and block/],
    ['area name', a => { a.area = 'Mississippi Canyon'; }, /area: must have at most 2 characters/],
    ['area with a digit', a => { a.area = 'M1'; }, /area: must match the pattern/],
    ['block that is not on file', a => { a.block = 9999; }, /block: not in the records on file for this area/],
    ['block as text', a => { a.block = 'about 778'; }, /block: must be a/],
    ['part of a block', a => { a.block = 778.5; }, /block: must be a whole number/],
    ['block zero', a => { a.block = 0; }, /block: must be at least 1/],
    ['block above range', a => { a.block = 10000; }, /block: must be at most 9999/],
    ['date in another form', a => { a.as_of = '31/12/2020'; }, /as_of: must match the pattern/],
    ['date that does not exist', a => { a.as_of = '2021-02-29'; }, /as_of: "2021-02-29" is not a calendar date\. Give a date that exists, as YYYY-MM-DD/],
    ['date after the retrieval', a => { a.as_of = '2099-01-01'; }, /as_of must not be after \d{4}-\d\d-\d\d/],
    ['row beyond the last', a => { a.first_row = 5000; }, /first_row must not be greater than the number of rows/],
    ['row zero', a => { a.first_row = 0; }, /first_row: must be at least 1/],
  ],
};
