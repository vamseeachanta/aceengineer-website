'use strict';

// Refused inputs and overflow fields for weight_budget (read by tests/js/mcp-server.test.js).
const { SENTINEL } = require('./_sentinel');

module.exports = {
  badInputs: [
    ['the same id twice', a => { a.items[1].id = a.items[0].id; }, /items\.1: the id pontoons and columns appears twice/],
    ['SWBS code in an SFI budget', a => { a.items[0].group = '164'; a.scheme = 'SWBS'; a.items[1].group = '2'; }, /items\.1\.group: SWBS code 2 must have three digits/],
    ['SFI group 9', a => { a.items[2].group = '91'; }, /items\.2\.group: SFI code 91 is outside groups 1, 2, 3, 4, 5, 6, 7, 8/],
    ['letters in a code', a => { a.items[0].group = 'H21'; }, /items\.0\.group: group code H21 must start with a digit/],
    ['growth as a percentage', a => { a.growth.estimated.weight_fraction = 10; }, /growth\.estimated\.weight_fraction: must be less than 1/],
    ['a status without growth', a => { delete a.growth.weighed; }, /growth\.weighed: field required/],
    ['a zero mass', a => { a.items[0].item_mass_t = 0; }, /items\.0\.item_mass_t: must be greater than 0/],
    ['an unknown status', a => { a.items[0].status = 'guessed'; }, /items\.0\.status: must be one of/],
    ['no items', a => { a.items = []; }, /items: must have at least 1 item/],
    ['mass above range', a => { a.items[0].item_mass_t = SENTINEL * 3; }, /items\.0\.item_mass_t: must be at most 200000/],
    ['text mass', a => { a.items[0].item_mass_t = 'about 8000'; }, /items\.0\.item_mass_t: must be a number/],
  ],
  overflowFields: ['displacement_t'],
};
