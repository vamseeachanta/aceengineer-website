'use strict';

// Property spec for interconnection_queue_screen; the format is in _helpers.js.
const { uniform, notBelow, notAbove, close } = require('./_helpers');

const STATUS = ['active', 'withdrawn', 'operational'];
const day = n => new Date(Date.UTC(2015, 0, 1) + n * 86400000).toISOString().slice(0, 10);

module.exports = {
  // Invented queues: 1 to 40 records over two ISOs, two states and two resource types.
  cases: r => {
    const n = 1 + Math.floor(r() * 40);
    const queue_entries = Array.from({ length: n }, () => {
      const start = Math.floor(r() * 3000);
      const e = {
        iso: r() < 0.7 ? 'ISO-A' : 'ISO-B', state: r() < 0.7 ? 'TX' : 'OK',
        resource_type: r() < 0.6 ? 'solar' : 'storage', mw: uniform(r, 1, 500),
        status: STATUS[Math.floor(r() * 3)], queue_date: day(start),
      };
      if (r() < 0.5) e.agreement_date = day(start + Math.floor(r() * 1500));
      return e;
    });
    return {
      iso: 'ISO-A', state_or_county: 'TX', mw_requested: uniform(r, 1, 500), resource_type: 'solar',
      queue_entries, headroom_mw: uniform(r, 0, 5000),
    };
  },
  paths: [
    // A larger request cannot change the remaining headroom, and can only move the flag from within to exceeds.
    args => ({
      args: { ...args, mw_requested: args.mw_requested * 2 },
      check: (a, b) => close(b.remaining_headroom_mw, a.remaining_headroom_mw, 1e-9)
        && (a.headroom_flag === 'exceeds headroom' ? b.headroom_flag === 'exceeds headroom' : true),
    }),
    // Dropping the resource-type filter cannot select fewer entries, and the shares stay between 0 and 1.
    args => ({
      args: { ...args, same_resource_type_only: false },
      check: (a, b) => notBelow(b.matched_entries, a.matched_entries)
        && (b.withdrawal_share_of_exited === null || notAbove(b.withdrawal_share_of_exited, 1)),
    }),
    // More headroom cannot lower the remaining headroom.
    args => ({
      args: { ...args, headroom_mw: args.headroom_mw + 100 },
      check: (a, b) => notBelow(b.remaining_headroom_mw, a.remaining_headroom_mw),
    }),
  ],
};
