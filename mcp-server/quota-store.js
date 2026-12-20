'use strict';

// Both stores return a snapshot. add records one successful call and its reply tokens.
function memoryStore() {
  const counts = new Map();
  return {
    async read(key) {
      return counts.get(key) || { calls: 0, tokens: 0 };
    },
    async add(key, tokens) {
      const previous = counts.get(key);
      const next = { calls: (previous?.calls || 0) + 1, tokens: (previous?.tokens || 0) + tokens };
      counts.set(key, next);
      return next;
    },
  };
}

// GET checks the allowance. EVAL reads the latest totals and writes both
// counts with their expiry in one atomic step so concurrent updates survive.
const ADD = `
local totals = cjson.decode(redis.call('GET', KEYS[1]) or '[0,0]')
totals[1] = totals[1] + 1
totals[2] = totals[2] + tonumber(ARGV[1])
local value = cjson.encode(totals)
redis.call('SET', KEYS[1], value, 'EXAT', ARGV[2])
return value`;

function redisStore(url, token) {
  async function command(args) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(500),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Counter request failed');
    const { result, error } = await response.json();
    if (error) throw new Error('Counter command failed');
    if (result === null && args[0] === 'GET') return { calls: 0, tokens: 0 };
    const pair = JSON.parse(result);
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(n => Number.isSafeInteger(n) && n >= 0)) {
      throw new Error('Invalid counter data');
    }
    return { calls: pair[0], tokens: pair[1] };
  }

  return {
    read: key => command(['GET', key]),
    add: (key, tokens, expires) => command(['EVAL', ADD, 1, key, tokens, expires]),
  };
}

module.exports = { memoryStore, redisStore };
