/**
 * interconnection_queue_screen: tests specific to this tool. Shared checks run in mcp-server.test.js.
 *
 * Comparators are written by hand from the invented records of the #8068 engine test in digitalmodel. No expected
 * value is read from the tool.
 */
const { server, TOOLS } = require('./mcp-tools/_helpers');

describe('interconnection_queue_screen', () => {
  const tool = TOOLS.find(t => t.name === 'interconnection_queue_screen');
  const { call, post } = server();
  const ok = args => call('interconnection_queue_screen', args).structuredContent;

  test('the tool is listed under its share of the list limit and ports the digitalmodel screen', () => {
    expect(tool).toBeDefined();
    expect(tool.portedFrom).toEqual(['digitalmodel.economics.interconnection_queue_screen.interconnection_queue_screen']);
    const listed = post({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).json.result.tools
      .find(t => t.name === 'interconnection_queue_screen');
    expect(JSON.stringify(listed).length + 1).toBeLessThan(1300);
  });

  test('hand check: 366 and 730 days to agreement give a median of 548; one of two exited entries withdrew', () => {
    const r = ok(tool.example).result;
    expect(r.nearby_entries_any_type).toBe(5);
    expect(r.matched_entries).toBe(4);
    expect(r.study_durations_days).toEqual([366, 730]);
    expect(r.median_study_duration_days).toBe((366 + 730) / 2);
    expect(r.withdrawal_share_of_exited).toBe(1 / 2);
    expect(r.withdrawal_share_of_matched).toBe(1 / 4);
    expect(r.active_mw).toBe(200 + 150);
    expect(r.remaining_headroom_mw).toBe(500 - 350);
    expect(r.headroom_flag).toBe('within headroom');
  });

  test('a county match with the type filter off takes the storage record too', () => {
    const r = ok({ ...tool.example, state_or_county: 'ALPHA', same_resource_type_only: false }).result;
    // Alpha county: operational, withdrawn and active solar, withdrawn storage.
    expect(r.matched_entries).toBe(4);
    expect(r.withdrawal_share_of_exited).toBe(2 / 3);
    expect(r.study_durations_days).toEqual([366]);
  });

  test('without headroom or a source the gaps read not established', () => {
    const { headroom_mw, ...rest } = tool.example;
    const out = ok(rest);
    expect(out.result.headroom_flag).toBe('not established: no headroom_mw given');
    expect(out.result.remaining_headroom_mw).toBeNull();
    expect(out.result.queue_basis).toBe('not established');
    expect(out.result.retrieval_date).toBe('not established');
    expect(out.warnings).toContain('queue_basis not given: the queue source is not established; cite the file and its retrieval date');
  });
});
