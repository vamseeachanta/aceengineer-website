'use strict';

const { redisStore } = require('./quota-store');

function positive(n) {
  return Number.isSafeInteger(n) && n > 0;
}

function createQuota(env, store, log) {
  if (env.MCP_QUOTA_ENABLED !== '1') return null;
  let limits;
  try {
    limits = JSON.parse(env.MCP_QUOTA_LIMITS);
    if (!limits || typeof limits !== 'object' || Array.isArray(limits)) throw new Error();
    if (!store) {
      const url = new URL(env.MCP_QUOTA_REDIS_URL);
      if (url.protocol !== 'https:' || !env.MCP_QUOTA_REDIS_TOKEN?.trim()) throw new Error();
      store = redisStore(url.href, env.MCP_QUOTA_REDIS_TOKEN);
    }
  } catch {
    log({ event: 'mcp_quota_unavailable', operation: 'config' });
    return null;
  }

  return function allowance(who) {
    const keyed = Boolean(who.keyId);
    const limit = keyed ? limits.monthly?.[who.tier] : limits.daily;
    if (!positive(limit?.calls) || !positive(limit.tokens)) return null;
    const date = new Date(who.startedAt);
    const period = date.toISOString().slice(0, keyed ? 7 : 10);
    const renewal = keyed
      ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)
      : Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
    const extra = keyed && limits.extraCalls?.[period]?.[who.keyId];
    const calls = positive(extra) && positive(limit.calls + extra) ? limit.calls + extra : limit.calls;
    const key = `mcp:${who.keyId || who.ipHash}:${period}`;

    return {
      read: () => store.read(key),
      add: text => store.add(key, Math.ceil(text.length / 4), renewal / 1000),
      refusal(used) {
        if (used.calls < calls && used.tokens < limit.tokens) return null;
        const day = new Date(renewal).toISOString().slice(0, 10);
        const callCount = `${calls} ${calls === 1 ? 'call' : 'calls'}`;
        const tokenCount = `${limit.tokens} reply ${limit.tokens === 1 ? 'token' : 'tokens'}`;
        return `You reached the ${keyed ? 'monthly' : 'daily'} allowance of ${callCount} and ${tokenCount}. It renews on ${day} at 00:00 UTC.`;
      },
      remaining(used) {
        return {
          'MCP-Calls-Remaining': String(Math.max(0, calls - used.calls)),
          'MCP-Tokens-Remaining': String(Math.max(0, limit.tokens - used.tokens)),
        };
      },
    };
  };
}

module.exports = { createQuota };
