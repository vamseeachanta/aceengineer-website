const { createHandler } = require('../../mcp-server/server');

function pingClient(options = {}) {
  const handle = createHandler({ clock: () => 0, callsPerMinute: 1, ...options });
  return clientIp => handle({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
    clientIp,
  }).status;
}

test('IPv6 addresses in the same /64 share their allowance across textual forms', () => {
  const ping = pingClient();
  expect(ping('2001:0db8:0000:0000:1:2:3:4')).toBe(200);
  expect(ping('2001:db8::9')).toBe(429);
  expect(ping('2001:db8:0:1::1')).toBe(200);
  expect(ping('2001:0DB8:0:1:ABCD::')).toBe(429);
});

test('mapped IPv4 shares the native IPv4 allowance for the same address only', () => {
  const ping = pingClient();
  expect(ping('192.0.2.5')).toBe(200);
  expect(ping('::ffff:192.0.2.5')).toBe(429);
  expect(ping('::ffff:c000:206')).toBe(200);
  expect(ping('192.0.2.6')).toBe(429);
});

test('scoped IPv6 sockets are normalized and missing client addresses share one allowance', () => {
  const ping = pingClient();
  expect(ping('fe80::1%eth0')).toBe(200);
  expect(ping('fe80::1')).toBe(429);
  expect(ping()).toBe(200);
  expect(ping('invalid')).toBe(429);
});

test('overflow requests have a bounded allowance without evicting exact counters', () => {
  let now = 0;
  const ping = pingClient({ maxTrackedClients: 1, callsPerMinute: 2, clock: () => now });
  expect(ping('192.0.2.1')).toBe(200);
  expect(ping('192.0.2.2')).toBe(200);
  expect(ping('192.0.2.2')).toBe(200);
  expect(ping('192.0.2.2')).toBe(429);
  expect(ping('192.0.2.1')).toBe(200);
  expect(ping('192.0.2.1')).toBe(429);
  now = 60000;
  expect(ping('192.0.2.1')).toBe(200);
  expect(ping('192.0.2.2')).toBe(200);
});

test('the production counter limit preserves existing budgets and resets at the minute boundary', () => {
  let now = 0;
  const ping = pingClient({ clock: () => now });
  for (let i = 0; i < 4096; i += 1) {
    expect(ping(`2001:db8:${i.toString(16)}::1`)).toBe(200);
  }
  expect(ping('192.0.2.1')).toBe(200);
  expect(ping('192.0.2.1')).toBe(429);
  expect(ping('2001:db8::1')).toBe(429);
  now = 60000;
  expect(ping('192.0.2.1')).toBe(200);
  expect(ping('2001:db8::1')).toBe(200);
});
