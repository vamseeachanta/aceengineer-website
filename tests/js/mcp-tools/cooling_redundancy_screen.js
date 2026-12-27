'use strict';

// Refused inputs and overflow fields for cooling_redundancy_screen (read by tests/js/mcp-server.test.js).

module.exports = {
  badInputs: [
    ['MTBF without MTTR', a => { delete a.subsystems[0].mttr_h; }, /subsystems\.0: give both mtbf_h and mttr_h, or neither/],
    ['k_of_n without n_units', a => { a.subsystems[0].configuration = 'k_of_n'; }, /subsystems\.0\.n_units: field required/],
    ['k above n', a => { Object.assign(a.subsystems[0], { configuration: 'k_of_n', n_units: 3, k_units: 4 }); },
      /subsystems\.0\.k_units: must be at most n_units/],
    ['k too few for the load', a => { Object.assign(a.subsystems[0], { configuration: 'k_of_n', n_units: 3, k_units: 1 }); },
      /cannot carry the load; at least 2 needed/],
    ['n_units on a labelled configuration', a => { a.subsystems[0].n_units = 4; }, /apply to configuration k_of_n only/],
    ['more units than the exact binomial bound', a => { a.subsystems[0].unit_capacity_kw = 10; }, /above 50; use a larger unit/],
    ['an unknown configuration', a => { a.subsystems[0].configuration = '3N'; }, /configuration: must be one of/],
    ['an unknown header', a => { a.header = 'ring'; }, /header: must be one of/],
    ['header MTBF without MTTR', a => { a.header_mtbf_h = 1e5; }, /give both header_mtbf_h and header_mttr_h/],
    ['no subsystems', a => { a.subsystems = []; }, /subsystems: must have at least 1 items/],
    ['a zero MTTR', a => { a.subsystems[0].mttr_h = 0; }, /mttr_h: must be greater than 0/],
  ],
  overflowFields: ['it_load_kw'],
};
