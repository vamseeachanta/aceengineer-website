/**
 * campaign_weather_downtime: tests specific to this tool. Shared checks run in mcp-server.test.js.
 * Expected values are hand counts of the replay, not the tool.
 */
const { server } = require('./mcp-tools/_helpers');

// 48 hourly values from 1 Jan 2026 00:00 UTC: Hs 1 m except 2.5 m at hours 4 and 5.
const twoDays = () => Array.from({ length: 48 }, (_, h) => (h === 4 || h === 5 ? 2.5 : 1.0));

describe('campaign_weather_downtime', () => {
  test('a 6 h continuous job waits 6 h from the first midnight and none from the second', () => {
    const r = server().call('campaign_weather_downtime', {
      first_hour_utc: '2026-01-01T00:00Z',
      hs_m: twoDays(),
      activities: [{ name: 'lift', hours: 6, hs_limit_m: 2 }],
    }).structuredContent.result;
    // Hours 4 and 5 break every window that holds them, so the first full window starts at hour 6.
    const o = r.all_starts;
    expect([o.attempted, o.completed, o.censored]).toEqual([2, 2, 0]);
    // Waits 6 h and 0 h: 0.25 and 0 days. Linear P50 0.125, P80 0.8 x 0.25 = 0.2, P90 0.225 days.
    expect(o.wait_days.mean).toBeCloseTo(0.125, 12);
    expect(o.wait_days.p50).toBeCloseTo(0.125, 12);
    expect(o.wait_days.p80).toBeCloseTo(0.2, 12);
    expect(o.wait_days.p90).toBeCloseTo(0.225, 12);
    // Length adds the 6 h of work, 0.25 days.
    expect(o.length_days.p80).toBeCloseTo(0.45, 12);
    expect(o.cost).toBeNull();
    // The six hours before the end of the blocked run are charged to Hs.
    expect(r.wait_hours_by_activity).toEqual([{ activity: 'lift', wait_hours: 6 }]);
    expect(r.wait_hours_by_limit[0]).toEqual({ limit: 'hs', wait_hours: 6 });
    expect(r.best_months).toEqual([1]);
    expect(r.best_dates).toEqual(['01-02']);
  });

  test('an interruptible job works round the blocked hours and the day rate prices the length', () => {
    const r = server().call('campaign_weather_downtime', {
      first_hour_utc: '2026-01-01T00:00Z',
      hs_m: twoDays(),
      activities: [{ name: 'survey', hours: 6, hs_limit_m: 2, interruptible: true }],
      day_rate: 1000,
    }).structuredContent.result;
    // From hour 0: works hours 0-3, waits 4 and 5, finishes at hour 8. Wait 2 h and 0 h.
    expect(r.wait_hours_by_activity).toEqual([{ activity: 'survey', wait_hours: 2 }]);
    expect(r.all_starts.wait_days.mean).toBeCloseTo(1 / 24, 12);
    // Mean length (2 h + 6 h + 0 h + 6 h) / 2 = 7 h; cost 7 / 24 x 1000.
    expect(r.all_starts.cost.mean).toBeCloseTo(7000 / 24, 9);
  });

  test('a missing reading breaks a window and is charged to missing data', () => {
    const hs = twoDays();
    hs[4] = null;
    hs[5] = 1.0;
    const r = server().call('campaign_weather_downtime', {
      first_hour_utc: '2026-01-01T00:00Z',
      hs_m: hs,
      activities: [{ name: 'lift', hours: 6, hs_limit_m: 2 }],
    }).structuredContent.result;
    // Window from hour 5: wait 5 h, all charged to the missing hour 4.
    expect(r.wait_hours_by_activity).toEqual([{ activity: 'lift', wait_hours: 5 }]);
    expect(r.wait_hours_by_limit[0]).toEqual({ limit: 'missing', wait_hours: 5 });
    expect(r.wait_hours_by_limit.find(x => x.limit === 'hs').wait_hours).toBe(0);
  });

  test('a run the record cuts off is counted as censored, not dropped', () => {
    const r = server().call('campaign_weather_downtime', {
      first_hour_utc: '2026-01-01T00:00Z',
      hs_m: twoDays(),
      activities: [{ name: 'tow', hours: 30, hs_limit_m: 2 }],
    }).structuredContent.result;
    // From hour 0 the first 30 h window is hours 6-35; from hour 24 only 24 h remain.
    expect([r.all_starts.completed, r.all_starts.censored]).toEqual([1, 1]);
    expect(r.wait_hours_by_activity).toEqual([{ activity: 'tow', wait_hours: 6 }]);
  });

  test('a wind limit without a wind record is refused', () => {
    const r = server().call('campaign_weather_downtime', {
      first_hour_utc: '2026-01-01T00:00Z',
      hs_m: twoDays(),
      activities: [{ name: 'lift', hours: 6, hs_limit_m: 2, wind_limit_m_s: 15 }],
    });
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/wind_m_s/);
  });
});
