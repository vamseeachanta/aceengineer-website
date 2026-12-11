'use strict';

// Stateless MCP server over Streamable HTTP: POST one JSON-RPC message in,
// one application/json reply out. No sessions, no server-sent events, no
// state between requests, no outbound calls.
//
// Two protocol eras are served on the same endpoint:
// - legacy (2025-11-25 and earlier): initialize, notifications/initialized,
//   ping, tools/list, tools/call;
// - 2026-07-28: no handshake; every request carries its version in
//   params._meta; server/discover, tools/list, tools/call.
// A request whose params._meta carries io.modelcontextprotocol/protocolVersion
// is served as 2026-07-28; an initialize request selects legacy behaviour.

const crypto = require('crypto');
const { validate } = require('./validate');
const { RefusedInput } = require('./tools/common');

const TOOLS = [
  require('./tools/sn-fatigue-life'),
  require('./tools/weather-window'),
  require('./tools/anode-design'),
  require('./tools/decline-eur'),
  require('./tools/bsee-lookup'),
];
const TOOL_BY_NAME = new Map(TOOLS.map(tool => [tool.name, tool]));

const SERVER_INFO = {
  name: 'aceengineer',
  title: 'AceEngineer engineering tools',
  version: '1.0.0',
  websiteUrl: 'https://www.aceengineer.com/mcp/',
};
const NOTICE = 'Screening result. Verify with a qualified engineer before use.';
const INSTRUCTIONS = 'Read-only engineering screening tools from AceEngineer: DNV-RP-C203 S-N fatigue, '
  + 'weather windows, DNV-RP-B401 anode design, Arps decline and EUR, and BSEE Gulf production lookup. Ask '
  + 'the user for a missing input; do not guess it. Report the warnings, assumptions and method references '
  + 'with the numbers. For a production lookup give the oil, gas and water totals together, with the source '
  + `file and its retrieval date. Show this notice word for word: "${NOTICE}"`;

const MODERN_VERSIONS = ['2026-07-28'];
const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';

const MAX_BODY_BYTES = 64 * 1024;
const CALLS_PER_MINUTE = 300; // per server instance
const REPO = 'https://github.com/vamseeachanta/aceengineer-website';
const ENDPOINT = 'https://www.aceengineer.com/api/mcp';

const ERR = {
  PARSE: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL: -32603,
  HEADER_MISMATCH: -32020,
  UNSUPPORTED_VERSION: -32022,
};

// ---------------------------------------------------------------------------
// Tool calls
// ---------------------------------------------------------------------------

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function inputHash(tool, args) {
  return crypto.createHash('sha256').update(canonicalJson([tool, args]), 'utf8').digest('hex');
}

function allFinite(value) {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(allFinite);
  if (value && typeof value === 'object') return Object.values(value).every(allFinite);
  return true;
}

function commitSha(env) {
  const sha = env.VERCEL_GIT_COMMIT_SHA;
  return typeof sha === 'string' && /^[0-9a-f]{7,40}$/.test(sha) ? sha : null;
}

function buildEnvelope(tool, args, digest, outcome, env) {
  const commit = commitSha(env);
  return {
    notice: NOTICE,
    tool: tool.name,
    result: outcome.result,
    warnings: outcome.warnings,
    method: { description: outcome.method, references: outcome.references },
    assumptions: outcome.assumptions,
    validity_range: outcome.validity_range,
    inputs: args,
    input_hash: `sha256:${digest}`,
    code: {
      server: `${SERVER_INFO.name} ${SERVER_INFO.version}`,
      commit,
      source: `${REPO}/blob/${commit || 'main'}/${tool.source}`,
      ported_from: tool.portedFrom.length ? { package: 'digitalmodel', functions: tool.portedFrom } : null,
    },
    links: { ...tool.links, server_page: SERVER_INFO.websiteUrl },
  };
}

function textResult(text, isError) {
  return { content: [{ type: 'text', text }], isError };
}

class RateWindow {
  constructor(limit, clock) {
    this.limit = limit;
    this.clock = clock;
    this.events = [];
  }

  allow() {
    const now = this.clock();
    while (this.events.length && now - this.events[0] >= 60000) this.events.shift();
    if (this.events.length >= this.limit) return false;
    this.events.push(now);
    return true;
  }
}

function log(entry, options) {
  if (options.log) options.log(entry);
}

function callTool(params, ctx) {
  const tool = typeof params.name === 'string' ? TOOL_BY_NAME.get(params.name) : undefined;
  if (!tool) return { error: { code: ERR.INVALID_PARAMS, message: 'Unknown tool: use a name from tools/list' } };
  const args = params.arguments === undefined ? {} : params.arguments;
  const started = Date.now();
  const digest = inputHash(tool.name, args);
  let status = 'error';
  try {
    if (!ctx.rate.allow()) {
      status = 'rate_limited';
      return { result: textResult('The server is at its calls-per-minute limit, which all users share. Try again in a minute.', true) };
    }
    const invalid = validate(tool.inputSchema, args);
    if (invalid) {
      status = 'invalid_input';
      return { result: textResult(invalid, true) };
    }
    const cross = tool.crossCheck(args);
    if (cross) {
      status = 'invalid_input';
      return { result: textResult(`Input refused. ${cross}`, true) };
    }
    const outcome = tool.compute(args);
    const envelope = buildEnvelope(tool, args, digest, outcome, ctx.env);
    if (!allFinite(envelope)) throw new Error('non-finite result');
    status = 'ok';
    return {
      result: {
        content: [{ type: 'text', text: JSON.stringify(envelope) }],
        structuredContent: envelope,
        isError: false,
      },
    };
  } catch (error) {
    if (error instanceof RefusedInput) {
      status = 'refused';
      return { result: textResult(`Input refused. ${error.message}`, true) };
    }
    // The message of an unexpected error may repeat an input value; never return it.
    return { result: textResult('The calculation could not be completed for these inputs.', true) };
  } finally {
    log({ event: 'mcp_tool_call', tool: tool.name, input_hash: digest, duration_ms: Date.now() - started, status }, ctx.options);
  }
}

function toolList() {
  return TOOLS.map(tool => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: {
      title: tool.title,
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  }));
}

// ---------------------------------------------------------------------------
// JSON-RPC dispatch
// ---------------------------------------------------------------------------

function capabilities() {
  return { tools: { listChanged: false } };
}

function legacyDispatch(message, ctx) {
  const params = message.params && typeof message.params === 'object' ? message.params : {};
  switch (message.method) {
    case 'initialize': {
      const requested = params.protocolVersion;
      const version = LEGACY_VERSIONS.includes(requested) ? requested : LEGACY_VERSIONS[0];
      return {
        result: {
          protocolVersion: version,
          capabilities: capabilities(),
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        },
      };
    }
    case 'ping':
      return { result: {} };
    case 'tools/list':
      return { result: { tools: toolList() } };
    case 'tools/call':
      return callTool(params, ctx);
    default:
      return { error: { code: ERR.METHOD_NOT_FOUND, message: 'Method not found' } };
  }
}

function modernDispatch(message, ctx) {
  const params = message.params;
  const serverMeta = { [META_SERVER_INFO]: SERVER_INFO };
  switch (message.method) {
    case 'server/discover':
      return {
        result: {
          resultType: 'complete',
          supportedVersions: [...MODERN_VERSIONS, ...LEGACY_VERSIONS],
          capabilities: capabilities(),
          instructions: INSTRUCTIONS,
          ttlMs: 3600000,
          cacheScope: 'public',
          _meta: serverMeta,
        },
      };
    case 'tools/list':
      return { result: { resultType: 'complete', tools: toolList(), ttlMs: 3600000, cacheScope: 'public', _meta: serverMeta } };
    case 'tools/call': {
      const answer = callTool(params, ctx);
      if (answer.result) answer.result = { resultType: 'complete', ...answer.result };
      return answer;
    }
    case 'ping':
      return { result: { resultType: 'complete' } };
    default:
      return { error: { code: ERR.METHOD_NOT_FOUND, message: 'Method not found' }, status: 404 };
  }
}

function header(headers, name) {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function rpcReply(status, id, payload) {
  return { status, body: { jsonrpc: '2.0', id: id === undefined ? null : id, ...payload } };
}

function dispatch(message, headers, ctx) {
  const { id } = message;
  const params = message.params;
  const meta = params && typeof params === 'object' && params._meta && typeof params._meta === 'object' ? params._meta : null;
  const modern = message.method !== 'initialize' && meta !== null && META_VERSION in meta;
  const headerVersion = header(headers, 'mcp-protocol-version');

  if (!modern) {
    if (headerVersion !== undefined && !LEGACY_VERSIONS.includes(headerVersion) && !MODERN_VERSIONS.includes(headerVersion)) {
      return rpcReply(400, id, {
        error: {
          code: ERR.UNSUPPORTED_VERSION,
          message: 'Unsupported protocol version',
          data: { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], requested: String(headerVersion).slice(0, 40) },
        },
      });
    }
    const answer = legacyDispatch(message, ctx);
    return rpcReply(answer.status || 200, id, answer.error ? { error: answer.error } : { result: answer.result });
  }

  const requested = meta[META_VERSION];
  if (!MODERN_VERSIONS.includes(requested)) {
    return rpcReply(400, id, {
      error: {
        code: ERR.UNSUPPORTED_VERSION,
        message: 'Unsupported protocol version',
        data: { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], requested: String(requested).slice(0, 40) },
      },
    });
  }
  if (headerVersion !== undefined && headerVersion !== requested) {
    return rpcReply(400, id, { error: { code: ERR.HEADER_MISMATCH, message: 'Header mismatch: MCP-Protocol-Version does not match the request body' } });
  }
  const headerMethod = header(headers, 'mcp-method');
  if (headerMethod !== undefined && headerMethod !== message.method) {
    return rpcReply(400, id, { error: { code: ERR.HEADER_MISMATCH, message: 'Header mismatch: Mcp-Method does not match the request body' } });
  }
  const headerName = header(headers, 'mcp-name');
  if (headerName !== undefined && message.method === 'tools/call' && headerName !== params.name) {
    return rpcReply(400, id, { error: { code: ERR.HEADER_MISMATCH, message: 'Header mismatch: Mcp-Name does not match the request body' } });
  }
  const caps = meta[META_CAPABILITIES];
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) {
    return rpcReply(400, id, { error: { code: ERR.INVALID_PARAMS, message: `Missing required _meta field ${META_CAPABILITIES}` } });
  }
  const answer = modernDispatch(message, ctx);
  return rpcReply(answer.status || 200, id, answer.error ? { error: answer.error } : { result: answer.result });
}

// ---------------------------------------------------------------------------
// HTTP layer (transport-neutral: plain objects in and out)
// ---------------------------------------------------------------------------

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Max-Age': '86400',
};

function json(status, body, extra = {}) {
  return {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS_HEADERS, ...extra },
    body: body === null ? '' : JSON.stringify(body),
  };
}

/**
 * The server is public, read-only and keeps no credentials or state, so a
 * cross-site page can read nothing through it that it could not read by
 * calling it directly. Origin is still checked (MCP transport rule): a
 * present Origin must be an https origin or a loopback http origin.
 */
function originAllowed(origin) {
  if (origin === undefined) return true;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return false;
  if (url.protocol === 'https:') return true;
  return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

function info() {
  return {
    name: SERVER_INFO.title,
    endpoint: ENDPOINT,
    transport: 'MCP Streamable HTTP, stateless: POST one JSON-RPC message, application/json reply',
    protocol_versions: [...MODERN_VERSIONS, ...LEGACY_VERSIONS],
    tools: TOOLS.map(tool => tool.name),
    read_only: true,
    documentation: SERVER_INFO.websiteUrl,
  };
}

function createHandler(options = {}) {
  const ctx = {
    options,
    env: options.env || process.env,
    rate: new RateWindow(options.callsPerMinute || CALLS_PER_MINUTE, options.clock || Date.now),
  };

  /**
   * request: { method, headers (lower-case keys), body (string, Buffer or undefined), bodyTooLarge }
   * returns: { status, headers, body (string) }
   */
  return function handle(request) {
    const headers = request.headers || {};
    const method = (request.method || 'GET').toUpperCase();
    if (method === 'OPTIONS') return json(204, null);
    if (method !== 'POST') {
      return json(405, { error: 'Method not allowed. Send MCP JSON-RPC messages with POST.', ...info() }, { Allow: 'POST, OPTIONS' });
    }
    if (!originAllowed(header(headers, 'origin'))) {
      return json(403, rpcReply(403, null, { error: { code: ERR.INVALID_REQUEST, message: 'Origin not allowed' } }).body);
    }
    const contentType = String(header(headers, 'content-type') || '').toLowerCase();
    if (!contentType.startsWith('application/json')) {
      return json(415, rpcReply(415, null, { error: { code: ERR.INVALID_REQUEST, message: 'Content-Type must be application/json' } }).body);
    }
    const raw = request.body === undefined || request.body === null ? '' : request.body;
    if (request.bodyTooLarge || Buffer.byteLength(raw) > MAX_BODY_BYTES) {
      return json(413, rpcReply(413, null, { error: { code: ERR.INVALID_REQUEST, message: `Request body over ${MAX_BODY_BYTES} bytes` } }).body);
    }
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return json(400, rpcReply(400, null, { error: { code: ERR.PARSE, message: 'Parse error: the body is not valid JSON' } }).body);
    }
    if (Array.isArray(message)) {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: 'Batches are not supported: send one JSON-RPC message per request' } }).body);
    }
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: 'Invalid request: not a JSON-RPC 2.0 message' } }).body);
    }
    const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
    if (typeof message.method !== 'string') {
      // A response from the client, or a malformed request.
      if (hasId && ('result' in message || 'error' in message)) return json(202, null);
      return json(400, rpcReply(400, hasId ? message.id : null, { error: { code: ERR.INVALID_REQUEST, message: 'Invalid request: method missing' } }).body);
    }
    if (!hasId) return json(202, null); // notification
    const idType = typeof message.id;
    if (message.id === null || !(idType === 'string' || idType === 'number')) {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: 'Invalid request: id must be a string or number' } }).body);
    }
    if (message.params !== undefined && (message.params === null || typeof message.params !== 'object' || Array.isArray(message.params))) {
      return json(400, rpcReply(400, message.id, { error: { code: ERR.INVALID_PARAMS, message: 'params must be an object' } }).body);
    }
    try {
      const reply = dispatch(message, headers, ctx);
      return json(reply.status, reply.body);
    } catch {
      return json(500, rpcReply(500, message.id, { error: { code: ERR.INTERNAL, message: 'Internal error' } }).body);
    }
  };
}

// ---------------------------------------------------------------------------
// Node / Vercel adapter
// ---------------------------------------------------------------------------

function readRawBody(req) {
  // On Vercel the platform may already have buffered the body behind a lazy
  // req.body getter; reading that getter parses it, so a parse failure there
  // is reported as a JSON parse error.
  if ('body' in req) {
    let body;
    try {
      body = req.body;
    } catch {
      return Promise.resolve({ body: '{' });
    }
    if (body === undefined || body === null) return Promise.resolve({ body: '' });
    if (Buffer.isBuffer(body) || typeof body === 'string') return Promise.resolve({ body });
    return Promise.resolve({ body: JSON.stringify(body) });
  }
  if (req.readableEnded) return Promise.resolve({ body: '' });
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) tooLarge = true;
      else chunks.push(chunk);
    });
    req.on('end', () => resolve({ body: Buffer.concat(chunks), bodyTooLarge: tooLarge }));
    req.on('error', reject);
  });
}

function nodeHandler(options = {}) {
  const handle = createHandler({ log: entry => console.log(JSON.stringify(entry)), ...options });
  return async function mcp(req, res) {
    let reply;
    try {
      const method = (req.method || 'GET').toUpperCase();
      const { body, bodyTooLarge } = method === 'POST' ? await readRawBody(req) : { body: '' };
      reply = handle({ method, headers: req.headers || {}, body, bodyTooLarge });
    } catch {
      reply = json(500, rpcReply(500, null, { error: { code: ERR.INTERNAL, message: 'Internal error' } }).body);
    }
    res.statusCode = reply.status;
    for (const [name, value] of Object.entries(reply.headers)) res.setHeader(name, value);
    res.end(reply.body);
  };
}

module.exports = {
  createHandler,
  nodeHandler,
  TOOLS,
  SERVER_INFO,
  NOTICE,
  INSTRUCTIONS,
  MODERN_VERSIONS,
  LEGACY_VERSIONS,
  MAX_BODY_BYTES,
  ENDPOINT,
};
