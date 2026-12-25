'use strict';

// Keep delivery outside the calculation envelope and its review digest.
// Load the renderer and its reference data only for an explicit request.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { copyIdentity, register } = require('./run-register');

const REPORT = 'com.aceengineer/report';
// The hosted function stops at 10 s (vercel.json maxDuration). Forwarding may
// use 2 s (forward.js TIMEOUT_MS) before the local calculation, and loading the
// renderer about 0.3 s. The reruns of a hosted copy (plot sweep, Appendix C and
// the code comparisons) get 5 s; the last one starts inside it, and the rest of
// the page takes under 0.1 s, so the call ends near 7.5 s at most.
const HOSTED_RERUN_MS = 5000;
// ResourceLink content first appears in protocol 2025-06-18; older clients
// validate content against Text, Image, Audio and EmbeddedResource only.
const LINK_SINCE = '2025-06-18';
const takesLinks = version => typeof version === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(version) && version >= LINK_SINCE;
const uriFor = id => `deckhand://reports/${id}.html`;
const checksum = text => createHash('sha256').update(text).digest('hex');
const resource = (uri, text) => ({ uri, mimeType: 'text/html', text });

function createReportRegister(dir, { commit, digest, clock }) {
  // Only links issued in this session are readable. Keep no inputs in memory
  // between calls and never turn a client-supplied URI into a filesystem path.
  const issued = new Map();

  function save(envelope, args) {
    const { report_id: id, text } = register(dir, {
      format: 'aceengineer-mcp-local-result/1',
      tool: envelope.tool,
      arguments: args,
      digest: envelope.review.digest,
      digest_basis: 'sha256 of the canonical JSON of result without its review block (mcp-server/digest.js resultDigest)',
      commit: commit || 'unknown',
      source_digest: digest,
      written_at: clock().toISOString(),
      result: envelope,
    });
    const uri = uriFor(id);
    issued.set(uri, { id, json: checksum(text) });
    return { type: 'resource_link', name: id + '.html', uri, mimeType: 'text/html', description: 'One-page calculation report' };
  }

  function read(uri) {
    const entry = issued.get(uri);
    if (!entry) return null;
    const base = path.join(dir, entry.id);
    const text = fs.readFileSync(base + '.json', 'utf8');
    if (checksum(text) !== entry.json) return null;
    if (entry.html) {
      const html = fs.readFileSync(base + '.html', 'utf8');
      return checksum(html) === entry.html ? resource(uri, html) : null;
    }
    const html = require('../scripts/mcp-report').renderReport(text);
    fs.writeFileSync(base + '.html', html, { flag: 'wx', mode: 0o600 });
    entry.html = checksum(html);
    return resource(uri, html);
  }

  return { save, read };
}

// HTTP and local sessions without --results-dir have no persistent store.
// Name the attachment, and embed the portable copy when requested.
function reportCopy(envelope, requested, clock, now) {
  const written_at = new Date(clock()).toISOString();
  const { report_id: id } = copyIdentity(envelope.tool, envelope.review.digest, written_at.slice(0, 10));
  if (!requested) {
    return { type: 'text', text: `One-page report attachment on request (set params._meta["${REPORT}"] to true) — ${id}.html` };
  }
  const { asLocalResult } = require('../scripts/mcp/report-code');
  const saved = { ...asLocalResult(envelope), written_at, commit: envelope.code.commit || 'unknown' };
  const { withRerunBudget } = require('../scripts/mcp/report-code');
  // Load the renderer before the budget starts, so a cold start does not spend it.
  const { renderReport } = require('../scripts/mcp-report');
  const html = withRerunBudget(HOSTED_RERUN_MS, () => renderReport(JSON.stringify(saved)), now);
  return { type: 'resource', resource: resource(uriFor(id), html) };
}

/**
 * The report item that follows the calculation text. `version` is the protocol
 * the client agreed; a link is sent only from 2025-06-18 on, and otherwise a
 * text item names the same URI. `now` is the clock of the hosted rerun budget.
 */
function reportContent(envelope, params, { reports, clock = Date.now, version, now = Date.now }) {
  // A failed register write must stop the call. Once recorded, the calculation
  // is still useful if the optional HTML cannot be prepared.
  const link = reports?.save(envelope, params.arguments ?? {});
  const requested = params._meta?.[REPORT] === true;
  try {
    if (!link) return reportCopy(envelope, requested, clock, now);
    if (!requested) {
      if (takesLinks(version)) return link;
      return { type: 'text', text: `One-page report ${link.name}: read ${link.uri} with resources/read.` };
    }
    const attachment = reports.read(link.uri);
    if (attachment) return { type: 'resource', resource: attachment };
  } catch {
    // Never return a file path or a renderer error that could contain inputs.
  }
  return { type: 'text', text: 'The one-page report could not be attached. Keep the calculation for review.' };
}

module.exports = { createReportRegister, reportContent, REPORT, HOSTED_RERUN_MS, LINK_SINCE };
