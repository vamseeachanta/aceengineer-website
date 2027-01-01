'use strict';

// Stateless MCP server over Streamable HTTP: POST one JSON-RPC message in,
// one application/json reply out. Only rate counters persist between
// requests. Only the public adapter can delegate read-only tool calls.
//
// Two protocol eras are served on the same endpoint:
// - legacy (2025-11-25 and earlier): initialize, notifications/initialized,
//   ping, tools/list, tools/call;
// - 2026-07-28: no handshake; every request carries its version in
//   params._meta; server/discover, tools/list, tools/call.
// A request whose params._meta carries io.modelcontextprotocol/protocolVersion
// is served as 2026-07-28; an initialize request selects legacy behaviour.

const crypto = require('crypto');
const { isIP } = require('node:net');
const { validate } = require('./validate');
const { readTextValues } = require('./coerce');
const { RefusedInput, editionBasisFor } = require('./tools/common');
const { LIMIT_NOTE } = require('./limits');
const { applyUnitCheck, refusalAdvice, declaredUnit } = require('./unit-check');
const { codeValuesProblem, outcomeWithCodeValues } = require('./code-values');
const access = require('./access');
const trialCounter = require('./trial-counter');
const { sha256Of, provisionalReview } = require('./digest');
const { loadTools } = require('./catalog');
const { sensitivity } = require('./sensitivity');

// The catalog sets tool order. Each module supplies its description and schema.
// Vercel bundles mcp-server/** (vercel.json).
const TOOLS = loadTools();
const TOOL_BY_NAME = new Map(TOOLS.map(tool => [tool.name, tool]));

const SERVER_INFO = {
  name: 'aceengineer',
  title: 'Deckhand',
  description: 'Read-only offshore, pipeline, mooring, fatigue, cost and production screening with sources.',
  // Release archives and replay jobs copy mcp-server/ without the root package.json.
  version: '1.0.0',
  websiteUrl: 'https://www.aceengineer.com/mcp/',
};
const NOTICE = 'Screening result. Verify with a qualified engineer before use.';
const INSTRUCTIONS = `${SERVER_INFO.title} provides read-only engineering screens. See tools/list. Units appear in field titles. `
  + 'Missing inputs: call tool_details or code_values_needed, then ask for all in one question. Never guess. Only stated defaults apply. '
  + 'Report sensitivity, warnings, assumptions, method references and edition basis with results. '
  + 'Give oil, gas and water totals together with the source file and retrieval date. '
  + 'Leave review to a person. Never fill in the review block. '
  + `Show this notice word for word: "${NOTICE}"`;

const MODERN_VERSIONS = ['2026-07-28'];
const LEGACY_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const META_CAPABILITIES = 'io.modelcontextprotocol/clientCapabilities';
const META_SERVER_INFO = 'io.modelcontextprotocol/serverInfo';
const META_TIER = 'com.aceengineer/tier';
// Inputs given as text and read as numbers, true/false, lists or objects (coerce.js), listed by path.
const META_TEXT_READ = 'com.aceengineer/text_read_as_values';

const MAX_BODY_BYTES = 64 * 1024;
// Anonymous POSTs per minute per IPv4 address or IPv6 /64 on this instance
// (MCP_RATE_LIMIT_ANON), and per API key (MCP_RATE_LIMIT_KEY). See access.js.
const MAX_TRACKED_CLIENTS = 4096;
const OVERFLOW_BUCKETS = 1024;
const MAX_JSON_DEPTH = 10;
// The arguments sit two levels down in a request (message, params), so that is the depth left for them.
const TEXT_LIMITS = { maxBytes: MAX_BODY_BYTES, maxDepth: MAX_JSON_DEPTH - 2 };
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
  UNAUTHORIZED: -32001,
  RATE_LIMITED: -32029,
};

// ---------------------------------------------------------------------------
// Tool calls
// ---------------------------------------------------------------------------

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

function buildEnvelope(tool, args, outcome, env) {
  const commit = commitSha(env);
  const envelope = {
    notice: NOTICE,
    tool: tool.name,
    result: outcome.result,
    sensitivity: sensitivity(tool, args),
    warnings: outcome.warnings,
    method: {
      description: outcome.method,
      limit_comparison: LIMIT_NOTE,
      references: outcome.references,
      ...(outcome.citations ? { citations: outcome.citations } : {}),
      ...(tool.editionBasis ? { edition_basis: editionBasisFor(tool, args) } : {}),
    },
    assumptions: outcome.assumptions,
    validity_range: outcome.validity_range,
    inputs: args,
    input_hash: sha256Of([tool.name, args]),
    // A workflow (tool.stepCount) returns each step's own envelope, unchanged.
    ...(outcome.steps ? { steps: outcome.steps } : {}),
    code: {
      server: `${SERVER_INFO.name} ${SERVER_INFO.version}`,
      commit,
      source: `${REPO}/blob/${commit || 'main'}/${tool.source}`,
      ported_from: tool.portedFrom.length ? { package: tool.portedPackage || 'digitalmodel', functions: tool.portedFrom } : null,
    },
    links: { ...tool.links, server_page: SERVER_INFO.websiteUrl },
  };
  if (!allFinite(envelope)) throw new Error('non-finite result');
  return { ...envelope, review: provisionalReview(envelope) };
}

function textResult(text, isError) {
  return { content: [{ type: 'text', text }], isError };
}

function rateKey(ip) {
  const family = isIP(ip);
  if (family === 4) return ip;
  if (family !== 6) return 'unknown';
  // Canonical hexadecimal groups also cover IPv6 with an embedded IPv4 suffix.
  const address = new URL(`http://[${ip.split('%')[0]}]`).hostname.slice(1, -1);
  const [head, tail] = address.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const suffix = tail ? tail.split(':') : [];
    groups.push(...Array(8 - groups.length - suffix.length).fill('0'), ...suffix);
  }
  if (groups.slice(0, 6).join(':') === '0:0:0:0:0:ffff') {
    // Return the native IPv4 key for an IPv4-mapped socket or proxy address.
    const hi = parseInt(groups[6], 16);
    const lo = parseInt(groups[7], 16);
    return [hi >>> 8, hi & 255, lo >>> 8, lo & 255].join('.');
  }
  return groups.slice(0, 4).join(':');
}

class RateWindow {
  constructor(limit, clock, maxClients = MAX_TRACKED_CLIENTS) {
    this.limit = limit;
    this.clock = clock;
    this.maxClients = maxClients;
    this.minute = null;
    this.counts = new Map();
    this.overflow = new Uint32Array(OVERFLOW_BUCKETS);
    this.overflowKey = crypto.randomBytes(16);
  }

  allow(clientIp) {
    return this.allowKey(rateKey(clientIp));
  }

  /** Seconds until the current one-minute window ends (1 to 60). */
  retryAfter() {
    return Math.max(1, Math.ceil((60000 - (this.clock() % 60000)) / 1000));
  }

  allowKey(key) {
    const minute = Math.floor(this.clock() / 60000);
    if (this.minute !== minute) {
      this.minute = minute;
      this.counts.clear();
      this.overflow.fill(0);
    }
    const count = this.counts.get(key) || 0;
    if (!count && this.counts.size >= this.maxClients) {
      // Overflow clients share fixed-size buckets. A per-instance key makes the
      // bucket assignments independent of publicly predictable IP prefixes.
      const digest = crypto.createHmac('sha256', this.overflowKey).update(key).digest();
      const bucket = digest.readUInt32BE() % this.overflow.length;
      if (this.overflow[bucket] >= this.limit) return false;
      this.overflow[bucket] += 1;
      return true;
    }
    if (count >= this.limit) return false;
    this.counts.set(key, count + 1);
    return true;
  }
}

function log(entry, options) {
  if (options.log) options.log(entry);
}

/** The arguments under the documented names. tool.aliases maps an earlier input name, which keeps working, to its name now. */
function documentedNames(tool, given) {
  const isObject = given && typeof given === 'object' && !Array.isArray(given);
  const used = isObject ? Object.keys(tool.aliases || {}).filter(name => Object.hasOwn(given, name)) : [];
  const args = used.length ? { ...given } : given;
  for (const name of used) {
    const now = tool.aliases[name];
    if (Object.hasOwn(given, now)) return { args, problem: `Input refused. ${now}: give it once, not also under its earlier name ${name}` };
    args[now] = given[name];
    delete args[name];
  }
  return { args, problem: null };
}


const OVERFLOW = /numeric range of this screen/;
const OVERFLOW_STEP = 'The inputs give a number too large or too small to represent. Check each input for a unit slip '
  + '(for example millimetres entered as metres, or kN entered as N), correct it and call again.';
// A refusal that already says what to do next; any other gets a general next step.
const NEXT_STEP = /\b(give|enter|add|use|omit|check|ask|divide|insert|increase|lengthen|shorten|split|leave|look|supply|correct|change|make|try|needs? an?|needs? a surface)\b/i;
const plainValue = value => String(Number(value.toPrecision(7)));

/**
 * "Received: name value unit; ..." for the top-level inputs that a refusal names, so that a refusal from a
 * calculation states what it was given. A refusal that names no input, such as an overflow, lists every number.
 * Text inputs and code_values are not repeated.
 */
function receivedLine(tool, args, refusal) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return '';
  const props = (tool.inputSchema && tool.inputSchema.properties) || {};
  const numeric = Object.keys(props).filter(key => key !== 'code_values' && typeof args[key] === 'number');
  const named = numeric.filter(key => new RegExp(`(^|[^\\w.])${key}([^\\w]|$)`).test(refusal));
  const keys = named.length ? named : (OVERFLOW.test(refusal) ? numeric : []);
  if (!keys.length) return '';
  const parts = keys.map(key => {
    const unit = declaredUnit(props[key].description);
    return `${key} ${plainValue(args[key])}${unit ? ` ${unit}` : ''}`;
  });
  return ` Received: ${parts.join('; ')}.`;
}

/** A refusal from a cross-check or a calculation, with the values it concerns and a next step. */
function calculationRefusal(tool, args, message) {
  let text = `Input refused. ${message}`;
  if (!/[.!?]$/.test(text)) text += '.';
  text += receivedLine(tool, args, message);
  if (OVERFLOW.test(message)) text += ` ${OVERFLOW_STEP}`;
  else if (!NEXT_STEP.test(message)) text += ' Correct the inputs named above and call again.';
  return sentence(text, refusalAdvice(tool, args));
}

/** A refusal and the advice that follows it, as sentences: the refusal ends with a full stop when advice follows. */
function sentence(refusal, advice) {
  if (!advice) return refusal;
  return `${/[.!?]$/.test(refusal) ? refusal : `${refusal}.`}${advice}`;
}

function calculate(params, env, statusAllowance) {
  const tool = typeof params.name === 'string' ? TOOL_BY_NAME.get(params.name) : undefined;
  if (!tool) return { error: { code: ERR.INVALID_PARAMS, message: 'Unknown tool: use a name from tools/list' } };
  const named = documentedNames(tool, params.arguments === undefined ? {} : params.arguments);
  const { problem } = named;
  // A number, true/false or list sent as text is read as such where the schema takes only that (coerce.js).
  const { args, read } = problem ? { args: named.args, read: [] } : readTextValues(tool.inputSchema, named.args, TEXT_LIMITS);
  try {
    const invalid = problem || validate(tool.inputSchema, args, tool.example);
    if (invalid) {
      return { state: 'invalid_input', result: textResult(sentence(invalid, refusalAdvice(tool, args)), true) };
    }
    const cross = tool.crossCheck(args) || codeValuesProblem(tool, args);
    if (cross) {
      return { state: 'invalid_input', result: textResult(calculationRefusal(tool, args, cross), true) };
    }
    const outcome = args.code_values ? outcomeWithCodeValues(tool, args) : applyUnitCheck(tool, args, tool.stepCount ? tool.compute(args, env) : tool.compute(args));
    if (statusAllowance) outcome.result.allowance = statusAllowance;
    const envelope = buildEnvelope(tool, args, outcome, env);
    return {
      state: 'ok',
      result: {
        content: [{ type: 'text', text: JSON.stringify(envelope) }],
        structuredContent: envelope,
        isError: false,
        // The envelope and its review digest are those of the same call with real numbers; only _meta says so.
        ...(read.length ? { _meta: { [META_TEXT_READ]: read } } : {}),
      },
    };
  } catch (error) {
    if (error instanceof RefusedInput) {
      return { state: 'refused', result: textResult(calculationRefusal(tool, args, error.message), true) };
    }
    // The message of an unexpected error may repeat an input value; never return it.
    return { state: 'error', result: textResult('The calculation could not be completed for these inputs.', true) };
  }
}

/** A forwarded success gets the same _meta note as a local one; the front reads the paths itself. */
function withTextNote(answer, params) {
  if (answer.state !== 'ok') return answer;
  const tool = TOOL_BY_NAME.get(params.name);
  const named = documentedNames(tool, params.arguments === undefined ? {} : params.arguments);
  const { read } = readTextValues(tool.inputSchema, named.args, TEXT_LIMITS);
  return read.length ? { ...answer, result: { ...answer.result, _meta: { ...(answer.result._meta || {}), [META_TEXT_READ]: read } } } : answer;
}

function recordCall(name, status, started, ctx) {
  log({
    event: 'mcp_tool_call',
    tool: name,
    tier: ctx.access.tier,
    ...(ctx.access.keyId ? { key_id: ctx.access.keyId } : {}),
    ok: status === 'ok',
    status,
    duration_ms: Date.now() - started,
    ip_hash: ctx.access.ipHash,
  }, ctx.options);
}

// JSON Schema 2020-12 applies the keywords beside a $ref as well as its target.
// A group of positive numbers, for example, can share type and exclusiveMinimum
// while keeping distinct upper bounds and units. Never split object rules such
// as additionalProperties from the properties they govern.
function shareFieldRules(schema, fields, newAnchor) {
  const keys = ['type', 'minimum', 'exclusiveMinimum', 'maximum', 'minItems', 'maxItems', 'maxLength', 'title'];
  const size = value => JSON.stringify(value).length;
  for (const by of ['exclusiveMinimum', 'minimum', 'minItems', 'maxLength', 'title']) {
    const groups = new Map();
    for (const field of fields) {
      if (field[by] === undefined || !['number', 'integer', 'array', 'string'].includes(field.type)) continue;
      const key = JSON.stringify([field.type, field[by]]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(field);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const common = {};
      for (const key of keys) {
        const value = group[0][key];
        if (value !== undefined && group.every(field => field[key] === value)) common[key] = value;
      }
      // Prefer a field that already has exactly these keywords.
      const target = group.find(field => Object.keys(field).every(k => k === '$anchor' || Object.hasOwn(common, k)));
      const name = target?.$anchor ?? newAnchor();
      const ref = { $ref: '#' + name };
      const saved = size(common) - size(ref);
      if (target) {
        if (!target.$anchor && (group.length - 1) * saved <= size({ $anchor: name }) - 1) continue;
        target.$anchor = name;
      } else {
        const definition = { [name]: { $anchor: name, ...common } };
        // Include the cost of opening $defs the first time this tool needs it.
        const cost = size(schema.$defs ? definition : { $defs: definition }) - 1;
        if (group.length * saved <= cost) continue;
        Object.assign(schema.$defs ??= {}, definition);
      }
      for (const field of group) {
        if (field === target) continue;
        for (const key of Object.keys(common)) delete field[key];
        Object.assign(field, ref);
      }
    }
  }
}

// Field labels are short JSON Schema titles on the wire. Keep the descriptions
// used by validation, refusal messages and input echoes untouched.
function discoverySchema(schema) {
  // Anchor exact duplicates first. Only their first occurrence needs factoring.
  const first = new Map();
  let next = 0;
  const newAnchor = () => 'abcdefghijklmnopqrstuvwxyz'[next++] ?? 'f' + next;
  function visit(node) {
    const { properties, items, description, ...field } = node;
    if (description && !field.title) field.title = description;
    const key = JSON.stringify({ ...field, properties, items });
    const prior = first.get(key);
    if (prior) {
      prior.$anchor ??= newAnchor();
      return { $ref: '#' + prior.$anchor };
    }
    first.set(key, field);
    if (properties) field.properties = Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, visit(v)]));
    if (items) field.items = visit(items);
    return field;
  }
  const result = visit(schema);
  shareFieldRules(result, [...first.values()], newAnchor);
  return result;
}

function listTitle(tool) {
  const label = tool.listTitle || tool.catalog.label.text;
  return label[0].toUpperCase() + label.slice(1);
}

const TOOL_LIST = TOOLS.map(tool => ({
  name: tool.name,
  title: listTitle(tool),
  description: tool.listDescription || tool.description,
  inputSchema: discoverySchema(tool.inputSchema),
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
}));

// ---------------------------------------------------------------------------
// JSON-RPC dispatch
// ---------------------------------------------------------------------------

function capabilities() {
  return { tools: { listChanged: false }, prompts: { listChanged: false } };
}

// MCP prompts: a tool that exports `prompt` (name, title, description, arguments, text(args)) offers one.
const PROMPTS = TOOLS.filter(tool => tool.prompt).map(tool => tool.prompt);
const PROMPT_LIST = PROMPTS.map(({ text, ...listed }) => listed);

function getPrompt(params) {
  const prompt = PROMPTS.find(p => p.name === params.name);
  if (!prompt) return { error: { code: ERR.INVALID_PARAMS, message: 'Unknown prompt: use a name from prompts/list' } };
  // The optional argument object accepts only the prompt's declared text fields.
  const given = params.arguments === undefined ? {} : params.arguments;
  const problem = validate({
    type: 'object', additionalProperties: false,
    properties: Object.fromEntries(prompt.arguments.map(arg => [arg.name, { type: 'string', maxLength: 500 }])),
  }, given);
  if (problem) return { error: { code: ERR.INVALID_PARAMS, message: problem } };
  return {
    result: {
      description: prompt.description,
      messages: [{ role: 'user', content: { type: 'text', text: prompt.text(given) } }],
    },
  };
}

function legacyDispatch(message) {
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
      return { result: { tools: TOOL_LIST } };
    case 'prompts/list':
      return { result: { prompts: PROMPT_LIST } };
    case 'prompts/get':
      return getPrompt(params);
    default:
      return { error: { code: ERR.METHOD_NOT_FOUND, message: 'Method not found' } };
  }
}

function modernDispatch(message) {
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
      return { result: { resultType: 'complete', tools: TOOL_LIST, ttlMs: 3600000, cacheScope: 'public', _meta: serverMeta } };
    case 'prompts/list':
      return { result: { resultType: 'complete', prompts: PROMPT_LIST, ttlMs: 3600000, cacheScope: 'public', _meta: serverMeta } };
    case 'prompts/get': {
      const answer = getPrompt(message.params && typeof message.params === 'object' ? message.params : {});
      return answer.error ? answer : { result: { resultType: 'complete', ...answer.result } };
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

function checkProtocol(message, headers) {
  const { id } = message;
  const params = message.params;
  const meta = params && typeof params === 'object' && params._meta && typeof params._meta === 'object' ? params._meta : null;
  const modern = message.method !== 'initialize' && meta !== null && META_VERSION in meta;
  const headerVersion = header(headers, 'mcp-protocol-version');

  if (!modern) {
    if (MODERN_VERSIONS.includes(headerVersion)) {
      return rpcReply(400, id, { error: { code: ERR.HEADER_MISMATCH, message: 'Header mismatch: the modern protocol requires a matching version in params._meta' } });
    }
    if (headerVersion !== undefined && !LEGACY_VERSIONS.includes(headerVersion)) {
      return rpcReply(400, id, {
        error: {
          code: ERR.UNSUPPORTED_VERSION,
          message: 'Unsupported protocol version',
          data: { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], requested: String(headerVersion).slice(0, 40) },
        },
      });
    }
    return { modern: false };
  }

  const requested = meta[META_VERSION];
  if (!MODERN_VERSIONS.includes(requested)) {
    return rpcReply(400, id, {
      error: {
        code: ERR.UNSUPPORTED_VERSION,
        message: 'Unsupported protocol version',
        data: { supported: [...MODERN_VERSIONS, ...LEGACY_VERSIONS], requested: typeof requested === 'string' ? requested.slice(0, 40) : null },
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
  // Local stdio requests have no HTTP mirrors. A modern HTTP mirror must carry the matching name.
  if (message.method === 'tools/call' || message.method === 'prompts/get') {
    const names = Object.entries(headers).filter(([key]) => key.toLowerCase() === 'mcp-name')
      .flatMap(([, value]) => value);
    const missing = (headerMethod !== undefined || headerVersion !== undefined) && !names.length;
    const name = params.name;
    // Match canonical UTF-8 Base64 as well as plain text. Buffer decoding alone accepts malformed text.
    const encoded = typeof name === 'string' && `=?base64?${Buffer.from(name).toString('base64')}?=`;
    if (missing || names.some(value => typeof name !== 'string' || (value !== name && value !== encoded))) {
      return rpcReply(400, id, { error: { code: ERR.HEADER_MISMATCH, message: 'Header mismatch: Mcp-Name does not match the request body' } });
    }
  }
  const caps = meta[META_CAPABILITIES];
  if (!caps || typeof caps !== 'object' || Array.isArray(caps)) {
    return rpcReply(400, id, { error: { code: ERR.INVALID_PARAMS, message: `Missing required _meta field ${META_CAPABILITIES}` } });
  }
  return { modern: true };
}

// ---------------------------------------------------------------------------
// HTTP layer (transport-neutral: plain objects in and out)
// ---------------------------------------------------------------------------

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'Allow, Retry-After, WWW-Authenticate',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Authorization, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Max-Age': '86400',
};

function json(status, body, extra = {}) {
  let encoded = body === null ? '' : JSON.stringify(body);
  if (body?.result?.tools === TOOL_LIST) {
    // Keep the discovery reserve without cutting units or guidance. Only shorten
    // whole schema maxima such as "maximum":1000000 to the same JSON number 1e6.
    encoded = encoded.replace(/"maximum":([1-9])(0{3,})(?=[,}])/g,
      (_, digit, zeros) => `"maximum":${digit}e${zeros.length}`);
  }
  return {
    status,
    headers: {
      ...(body === null ? {} : { 'Content-Type': 'application/json; charset=utf-8' }),
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
      ...extra,
    },
    body: encoded,
  };
}

/**
 * The server is public, read-only and keeps no credentials or sessions, so a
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
    description: SERVER_INFO.description,
    endpoint: ENDPOINT,
    transport: 'MCP Streamable HTTP, stateless: POST one JSON-RPC message, application/json reply',
    protocol_versions: [...MODERN_VERSIONS, ...LEGACY_VERSIONS],
    tools: TOOLS.map(tool => tool.name),
    read_only: true,
    documentation: SERVER_INFO.websiteUrl,
    terms: `${SERVER_INFO.websiteUrl}terms/`,
    support: 'support@aceengineer.com',
  };
}

function withinDepth(value, remaining) {
  if (value === null || typeof value !== 'object') return true;
  if (remaining === 0) return false;
  return Object.values(value).every(child => withinDepth(child, remaining - 1));
}

function bodyTooLarge() {
  return json(413, rpcReply(413, null, { error: { code: ERR.INVALID_REQUEST, message: `Request body over ${MAX_BODY_BYTES} bytes` } }).body);
}

function createEndpoint(options) {
  const env = options.env || process.env;
  const clock = options.clock || Date.now;
  const limits = access.limitsFrom(options, env);
  const keyList = access.parseKeyList(env.MCP_API_KEYS);
  const hashIp = access.ipHasher(env, clock);
  const ctx = {
    options,
    env,
    limits,
    rate: new RateWindow(limits.anon, clock, options.maxTrackedClients),
    keyRate: new RateWindow(limits.key, clock, options.maxTrackedClients),
    // Free-trial counter (#544): off unless MCP_TRIAL_COUNTER=on. MCP_TRIAL_STORE names the count file on a worker host.
    trial: trialCounter.createTrialCounter({
      env,
      store: options.trialStore || (env.MCP_TRIAL_COUNTER === 'on' && env.MCP_TRIAL_STORE
        ? new trialCounter.FileStore(env.MCP_TRIAL_STORE) : new trialCounter.MemoryStore()),
    }),
  };
  if (keyList.malformed) log({ event: 'mcp_config', malformed_key_entries: keyList.malformed }, options);

  function rateLimited(who, window, limit) {
    const seconds = window.retryAfter();
    log({ event: 'mcp_rate_limited', tier: who.tier, ...(who.keyId ? { key_id: who.keyId } : {}), ip_hash: who.ipHash }, options);
    return json(429, rpcReply(429, null, {
      error: {
        code: ERR.RATE_LIMITED,
        message: `Too many requests: the ${who.tier} tier allows ${limit} requests per minute. Try again in ${seconds} s.`,
        data: { tier: who.tier, limit_per_minute: limit, retry_after_s: seconds },
      },
    }).body, { 'Retry-After': String(seconds) });
  }

  // Returns { reply } to answer at once, or { access } to go on and read the body.
  function preflight(request) {
    const headers = request.headers || {};
    const method = (request.method || 'GET').toUpperCase();
    let who = { tier: access.FREE_TIER, keyId: null };
    if (method === 'POST') {
      const clientKey = rateKey(request.clientIp || 'unknown');
      const decided = access.resolveAccess(header(headers, 'authorization'), keyList);
      const ipHash = hashIp(clientKey);
      if (decided.refused) {
        // A refused key still spends the address's anonymous allowance.
        const anon = { tier: access.FREE_TIER, keyId: null, ipHash };
        if (!ctx.rate.allowKey(clientKey)) return { reply: rateLimited(anon, ctx.rate, limits.anon) };
        log({ event: 'mcp_auth_failed', reason: decided.refused, ip_hash: ipHash }, options);
        const message = decided.refused === 'scheme'
          ? 'Unauthorized: send the API key as "Authorization: Bearer <key>", or omit the header for the free tier'
          : 'Unauthorized: the API key is not recognised. Check it, or omit the header for the free tier';
        return {
          reply: json(401, rpcReply(401, null, { error: { code: ERR.UNAUTHORIZED, message } }).body, {
            'WWW-Authenticate': 'Bearer realm="aceengineer-mcp", error="invalid_token"',
          }),
        };
      }
      who = { tier: decided.tier, keyId: decided.keyId, ipHash, rateKey: clientKey };
      const allowed = who.keyId ? ctx.keyRate.allowKey(`key:${who.keyId}`) : ctx.rate.allowKey(clientKey);
      if (!allowed) {
        return who.keyId
          ? { reply: rateLimited(who, ctx.keyRate, limits.key) }
          : { reply: rateLimited(who, ctx.rate, limits.anon) };
      }
    }
    const reject = reply => ({ reply });
    if (!originAllowed(header(headers, 'origin'))) {
      return reject(json(403, rpcReply(403, null, { error: { code: ERR.INVALID_REQUEST, message: 'Origin not allowed' } }).body));
    }
    if (method === 'OPTIONS') return reject(json(204, null));
    if (method !== 'POST') {
      return reject(json(405, { error: 'Method not allowed. Send MCP JSON-RPC messages with POST.', ...info() }, { Allow: 'POST, OPTIONS' }));
    }
    const contentType = String(header(headers, 'content-type') || '').split(';', 1)[0].trim().toLowerCase();
    if (contentType !== 'application/json') {
      return reject(json(415, rpcReply(415, null, { error: { code: ERR.INVALID_REQUEST, message: 'Content-Type must be application/json' } }).body));
    }
    if (Number(header(headers, 'content-length')) > MAX_BODY_BYTES) return reject(bodyTooLarge());
    return { access: who };
  }

  function processBody(raw, headers, who = { tier: access.FREE_TIER, keyId: null }) {
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return bodyTooLarge();
    let message;
    try {
      message = JSON.parse(String(raw));
    } catch {
      return json(400, rpcReply(400, null, { error: { code: ERR.PARSE, message: 'Parse error: the body is not valid JSON' } }).body);
    }
    if (!withinDepth(message, MAX_JSON_DEPTH)) {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: `Maximum JSON nesting depth is ${MAX_JSON_DEPTH}` } }).body);
    }
    if (Array.isArray(message)) {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: 'Batches are not supported: send one JSON-RPC message per request' } }).body);
    }
    if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0') {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: 'Invalid request: not a JSON-RPC 2.0 message' } }).body);
    }
    const hasId = Object.prototype.hasOwnProperty.call(message, 'id');
    const validId = typeof message.id === 'string' || Number.isFinite(message.id);
    if (typeof message.method !== 'string') {
      // A response from the client, or a malformed request.
      if (hasId && (validId || message.id === null) && ('result' in message || 'error' in message)) return json(202, null);
      return json(400, rpcReply(400, validId ? message.id : null, { error: { code: ERR.INVALID_REQUEST, message: 'Invalid request: method missing' } }).body);
    }
    if (!hasId) return json(202, null); // notification
    if (!validId) {
      return json(400, rpcReply(400, null, { error: { code: ERR.INVALID_REQUEST, message: 'Invalid request: id must be a string or finite number' } }).body);
    }
    if (message.params !== undefined && (message.params === null || typeof message.params !== 'object' || Array.isArray(message.params))) {
      return json(400, rpcReply(400, message.id, { error: { code: ERR.INVALID_PARAMS, message: 'params must be an object' } }).body);
    }
    try {
      const route = checkProtocol(message, headers);
      if (route.status) return json(route.status, route.body);
      const isCall = message.method === 'tools/call';
      function finish(answer) {
        let result = answer.result;
        if (result && isCall && route.modern) result = { resultType: 'complete', ...result };
        if (who.keyId && result) {
          result._meta = { ...(result._meta || {}), [META_TIER]: who.tier };
        }
        const payload = answer.error ? { error: answer.error } : { result };
        const reply = rpcReply(answer.status || 200, message.id, payload);
        return json(reply.status, reply.body);
      }
      if (!isCall) return finish(route.modern ? modernDispatch(message) : legacyDispatch(message));

      const params = message.params || {};
      const tool = TOOL_BY_NAME.get(params.name);
      if (tool && ctx.trial.exhausted(who)) return finish({ result: ctx.trial.noticeResult(who) });
      // A workflow spends one rate-limit count per step. Preflight spent the first.
      if (tool && tool.stepCount > 1 && who.rateKey) {
        for (let step = 1; step < tool.stepCount; step += 1) {
          const allowed = who.keyId ? ctx.keyRate.allowKey(`key:${who.keyId}`) : ctx.rate.allowKey(who.rateKey);
          if (!allowed) return who.keyId ? rateLimited(who, ctx.keyRate, limits.key) : rateLimited(who, ctx.rate, limits.anon);
        }
      }
      // A multi-step workflow admitted above is counted as a single call.
      const allowance = tool && ctx.trial.enabled && ctx.trial.record(who);
      const started = Date.now();
      function complete(answer) {
        if (answer.state) recordCall(params.name, answer.state, started, { ...ctx, access: who });
        return finish(answer);
      }
      // Only this endpoint knows the trial balance. Include it before computing the review digest.
      if (params.name === 'deckhand_status' && allowance?.counted) {
        return complete(calculate(params, env, allowance));
      }
      if (!options.forward || !tool || !allFinite(params.arguments)) {
        return complete(calculate(params, env));
      }
      const request = { name: params.name, arguments: params.arguments === undefined ? {} : params.arguments };
      return options.forward(request).then(remote => {
        log({ event: 'mcp_route', backend: remote ? 'self' : 'fallback' }, options);
        return complete(remote ? withTextNote(remote, params) : calculate(params, env));
      });
    } catch {
      return json(500, rpcReply(500, message.id, { error: { code: ERR.INTERNAL, message: 'Internal error' } }).body);
    }
  }

  return { preflight, processBody, trial: ctx.trial };
}

function createHandler(options = {}) {
  const endpoint = createEndpoint(options);
  return function handle(request) {
    const checked = endpoint.preflight(request);
    if (checked.reply) return checked.reply;
    if (request.bodyTooLarge) return bodyTooLarge();
    return endpoint.processBody(request.body ?? '', request.headers || {}, checked.access);
  };
}

// ---------------------------------------------------------------------------
// Node / Vercel adapter
// ---------------------------------------------------------------------------

async function readRawBody(req) {
  const chunks = [];
  let size = 0;
  // Preserve the socket long enough to send 413 when the stream crosses the limit.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += Buffer.byteLength(chunk);
    if (size > MAX_BODY_BYTES) return null;
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks, size);
}

function nodeHandler(options = {}) {
  const env = options.env || process.env;
  const endpoint = createEndpoint({ log: entry => console.log(JSON.stringify(entry)), ...options, env });
  return async function mcp(req, res) {
    let reply;
    try {
      const method = (req.method || 'GET').toUpperCase();
      const headers = req.headers || {};
      const forwarded = header(headers, 'x-vercel-forwarded-for');
      const clientIp = env.VERCEL === '1' && isIP(forwarded) ? forwarded : req.socket?.remoteAddress;
      const checked = endpoint.preflight({ method, headers, clientIp });
      reply = checked.reply;
      if (!reply) {
        const body = await readRawBody(req);
        reply = body === null ? bodyTooLarge() : await endpoint.processBody(body, headers, checked.access);
      }
      // A rejected POST may still be uploading. Close after sending the reply.
      if (method === 'POST' && !req.readableEnded) res.setHeader('Connection', 'close');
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
  calculate,
  readRawBody,
  withinDepth,
  MAX_JSON_DEPTH,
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
