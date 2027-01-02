'use strict';

const { resultDigest, sha256Of } = require('./digest');

// Reserve most of the function budget for reading the request and local fallback.
const TIMEOUT_MS = 2000;
// The largest reference reply exceeds 168 KiB (text plus structured content).
const MAX_REPLY_BYTES = 256 * 1024;
const SECRET_HEADER = 'x-mcp-secret';
const validSecret = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const validCommit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);

async function readReply(response) {
  if (response.status !== 200 || response.headers.get('content-type') !== 'application/json') {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_REPLY_BYTES) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

// The text a tool gives for its envelope: the envelope as JSON, or the tool's own replyText (write_report gives its
// Markdown). Loaded on call: the server loads this module.
function expectedText(data) {
  const tool = require('./server').TOOLS.find(t => t.name === data.tool);
  return tool && tool.replyText ? tool.replyText(data) : JSON.stringify(data);
}

function checkedResult(reply, params, revision) {
  if (reply?.revision !== revision || reply.request !== sha256Of(params)) return null;
  const { state, result } = reply;
  const item = result?.content?.[0];
  if (item?.type !== 'text' || typeof item.text !== 'string') return null;
  if (state === 'invalid_input' || state === 'refused') {
    if (result.isError !== true) return null;
    return { state, result: { isError: true, content: [{ type: 'text', text: item.text }] } };
  }
  const data = result.structuredContent;
  if (state !== 'ok' || result.isError !== false || data?.tool !== params.name ||
      data.code?.commit !== revision || data.review?.digest !== resultDigest(data) ||
      item.text !== expectedText(data)) return null;
  return { state, result: { isError: false, structuredContent: data, content: [{ type: 'text', text: item.text }] } };
}

function createForwarder(env, send = globalThis.fetch) {
  if (env.MCP_BACKEND !== 'self') return null;
  const { MCP_SELF_ORIGIN: origin, MCP_SHARED_SECRET: secret, VERCEL_GIT_COMMIT_SHA: revision } = env;
  return async params => {
    let timer;
    try {
      if (!validSecret(secret) || !validCommit(revision)) return null;
      const url = new URL(origin);
      if (url.protocol !== 'https:' || url.origin !== origin) return null;
      const controller = new AbortController();
      const timeout = new Promise(resolve => {
        timer = setTimeout(() => {
          controller.abort();
          resolve(null);
        }, TIMEOUT_MS);
      });
      const request = send(new URL('/calculate', url), {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { 'content-type': 'application/json', [SECRET_HEADER]: secret },
        body: JSON.stringify(params),
      }).then(readReply);
      return checkedResult(await Promise.race([request, timeout]), params, revision);
    } catch {
      // Never log a URL, header, input or exception from the private route.
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = { createForwarder, SECRET_HEADER, validSecret, validCommit };
