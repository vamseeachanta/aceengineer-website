'use strict';

const { timingSafeEqual } = require('node:crypto');
const { createServer } = require('node:http');
const { calculate, readRawBody, withinDepth, MAX_JSON_DEPTH } = require('./server');
const { sha256Of } = require('./digest');
const { SECRET_HEADER, validSecret, validCommit } = require('./forward');

function workerHandler(env) {
  const { MCP_SHARED_SECRET: secret, VERCEL_GIT_COMMIT_SHA: revision } = env;
  if (!validSecret(secret) || !validCommit(revision)) throw new Error('Missing or invalid worker configuration');

  return async (req, res) => {
    function reply(status, body) {
      if (!req.readableEnded) res.setHeader('Connection', 'close');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json');
      res.statusCode = status;
      res.end(JSON.stringify(body));
    }

    const supplied = req.headers[SECRET_HEADER];
    if (!validSecret(supplied) || !timingSafeEqual(Buffer.from(supplied), Buffer.from(secret))) return reply(401);
    if (req.method === 'GET' && req.url === '/healthz') return reply(200, { revision });
    if (req.method !== 'POST' || req.url !== '/calculate') return reply(404);
    if (req.headers['content-type'] !== 'application/json') return reply(415);
    try {
      const raw = await readRawBody(req);
      if (!raw) return reply(413);
      const params = JSON.parse(raw);
      if (typeof params?.name !== 'string' || !withinDepth(params, MAX_JSON_DEPTH)) return reply(400);
      const answer = calculate(params, { VERCEL_GIT_COMMIT_SHA: revision });
      if (answer.error) return reply(400);
      if (answer.state === 'error') return reply(500);
      return reply(200, { revision, request: sha256Of(params), ...answer });
    } catch {
      return reply(400);
    }
  };
}

if (require.main === module) {
  const port = Number(process.env.MCP_WORKER_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid MCP_WORKER_PORT');
  createServer(workerHandler(process.env)).listen(port, '127.0.0.1');
}

module.exports = { workerHandler };
