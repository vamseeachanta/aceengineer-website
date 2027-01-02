/**
 * The review block of every tool result (mcp-server/digest.js) and the command
 * that records and checks a decision on it (scripts/mcp-review.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { createHandler, TOOLS } = require('../../mcp-server/server');
const { resultDigest, recordDigest, provisionalReview } = require('../../mcp-server/digest');
const { main } = require('../../scripts/mcp-review');
const golden = require('./fixtures/mcp-golden');

const { version } = require('../../package.json');
const SCRIPT = path.join(__dirname, '..', '..', 'scripts', 'mcp-review.js');
const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const clone = value => JSON.parse(JSON.stringify(value));

function reply(name, args, env = { VERCEL_GIT_COMMIT_SHA: COMMIT }) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  return JSON.parse(createHandler({ env })({ method: 'POST', headers: { 'content-type': 'application/json' }, body }).body);
}
const burst = TOOLS.find(t => t.name === 'pipe_burst');
const envelopeOf = () => reply(burst.name, burst.example).result.structuredContent;

describe('the review block', () => {
  test('every golden result is provisional, empty and matches its digest after JSON', () => {
    const cases = golden.cases.filter(c => c.outcome);
    expect(new Set(cases.map(c => c.tool)).size).toBe(TOOLS.length);
    for (const c of cases) {
      const { result } = reply(c.tool, c.arguments);
      const envelope = result.structuredContent;
      expect(envelope.review).toEqual({
        status: 'provisional', digest: resultDigest(envelope), tool_version: version + '+0123456',
        reviewer: null, date: null, decision: null, change: null,
      });
      expect(envelope.review.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(Object.keys(envelope).pop()).toBe('review');
      const tool = TOOLS.find(t => t.name === c.tool);
      if (tool.replyText) expect(result.content[0].text).toBe(tool.replyText(envelope));
      else expect(JSON.parse(result.content[0].text)).toEqual(envelope);
    }
  });

  test('adds no more than 240 bytes to a result', () => {
    const envelope = envelopeOf();
    const { review, ...rest } = envelope;
    expect(JSON.stringify(envelope).length - JSON.stringify(rest).length).toBeLessThanOrEqual(240);
  });

  test('the digest is repeatable, ignores key order and follows every field', () => {
    const envelope = envelopeOf();
    expect(envelopeOf().review.digest).toBe(envelope.review.digest);
    expect(resultDigest(Object.fromEntries(Object.entries(envelope).reverse()))).toBe(envelope.review.digest);
    for (const key of Object.keys(envelope).filter(k => k !== 'review')) {
      const altered = clone(envelope);
      altered[key] = 'altered';
      expect([key, resultDigest(altered) === envelope.review.digest]).toEqual([key, false]);
    }
  });

  test('without a commit the tool version is the server version', () => {
    expect(reply(burst.name, burst.example, {}).result.structuredContent.review.tool_version).toBe(version);
  });

  test('a refused call has no review block, and a caller cannot supply one', () => {
    const { result } = reply(burst.name, { ...burst.example, review: { status: 'accepted' } });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain('accepted');
  });
});

describe('the command', () => {
  let dir;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-review-')); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const save = (value, name = 'result.json') => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
    return file;
  };
  const read = (name = 'result.reviewed.json') => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  async function run(args, { typed = '', isTerminal = true } = {}) {
    const out = [];
    const asked = [];
    const code = await main(args, {
      print: t => out.push(t),
      error: t => out.push(t),
      ask: async q => { asked.push(q); return typed; },
      now: () => new Date(2026, 11, 19, 12),
      isTerminal,
    });
    return { code, text: out.join('\n'), asked };
  }
  const recordArgs = (file, decision, ...more) => ['record', file, '--reviewer', 'A. Reviewer', '--decision', decision, ...more];
  const changeArgs = file => recordArgs(file, 'changed', '--change', 'result.burst_pressure_mpa=40', '--reason', 'Measured wall');

  test('accepted: recorded, shown to the reviewer first, and verified', async () => {
    const envelope = envelopeOf();
    const done = await run(recordArgs(save(envelope), 'accepted'), { typed: 'accepted' });
    expect(done.code).toBe(0);
    for (const part of ['inputs', 'result', 'warnings', 'assumptions', 'method']) expect(done.text).toContain(`${part}: `);
    const { review, ...rest } = read();
    const { review: before, ...original } = envelope;
    expect(rest).toEqual(original);
    expect(review).toEqual({
      ...before, status: 'accepted', decision: 'accepted', reviewer: 'A. Reviewer', date: '2026-12-19', reason: null, record_digest: recordDigest(read()),
    });
    expect(done.text).toContain(review.record_digest);
    const checked = await run(['verify', path.join(dir, 'result.reviewed.json'), '--expect', review.record_digest]);
    expect(checked).toMatchObject({ code: 0, text: 'PASS  accepted by A. Reviewer on 2026-12-19, unaltered since.' });
  });

  test('changed: the old and new values are in the record and the server number stays', async () => {
    const envelope = envelopeOf();
    expect((await run(changeArgs(save(envelope)), { typed: 'changed' })).code).toBe(0);
    const record = read();
    expect(record.result).toEqual(envelope.result);
    expect(record.review).toMatchObject({
      status: 'changed', reason: 'Measured wall', change: [{ field: 'result.burst_pressure_mpa', from: envelope.result.burst_pressure_mpa, to: 40 }],
    });
    expect((await run(['verify', path.join(dir, 'result.reviewed.json')])).code).toBe(0);
  });

  test('changed: an assumption can be changed', async () => {
    const args = recordArgs(save(envelopeOf()), 'changed', '--change', 'assumptions.0=Another = assumption', '--reason', 'r');
    expect((await run(args, { typed: 'changed' })).code).toBe(0);
    expect(read().review.change[0].to).toBe('Another = assumption');
  });

  test('rejected: recorded with its reason and verified', async () => {
    expect((await run(recordArgs(save(envelopeOf()), 'rejected', '--reason', 'Other edition'), { typed: 'rejected' })).code).toBe(0);
    expect(read().review).toMatchObject({ status: 'rejected', change: null, reason: 'Other edition' });
    expect((await run(['verify', path.join(dir, 'result.reviewed.json')])).code).toBe(0);
  });

  test('accepts the tools/call result, its text alone and the whole reply', async () => {
    const whole = reply(burst.name, burst.example);
    const forms = [whole, whole.result, { content: whole.result.content }, whole.result.content[0].text];
    for (const [i, form] of forms.entries()) {
      expect((await run(recordArgs(save(form, `f${i}.json`), 'accepted'), { typed: 'accepted' })).code).toBe(0);
      expect(read(`f${i}.reviewed.json`).result).toEqual(whole.result.structuredContent.result);
    }
  });

  test('a write_report reply, whose text copy is Markdown, is read whole; its text alone is refused by name', async () => {
    const sn = TOOLS.find(t => t.name === 'sn_fatigue_life');
    const whole = reply('write_report', { results: [reply(sn.name, sn.example).result.structuredContent] });
    const envelope = whole.result.structuredContent;
    expect(whole.result.content[0].text.startsWith(envelope.result.markdown)).toBe(true);
    const local = { format: 'aceengineer-mcp-local-result/1', result: envelope };
    for (const [i, form] of [whole, whole.result, local, envelope].entries()) {
      expect((await run(recordArgs(save(form, `w${i}.json`), 'accepted'), { typed: 'accepted' })).code).toBe(0);
      expect(read(`w${i}.reviewed.json`).result).toEqual(envelope.result);
      expect((await run(['verify', path.join(dir, `w${i}.reviewed.json`)])).code).toBe(0);
    }
    for (const form of [{ content: whole.result.content }, whole.result.content[0].text]) {
      const checked = await run(['verify', save(form, 'text.json')]);
      expect(checked.code).toBe(1);
      expect(checked.text).toContain('only the Markdown text of a write_report reply');
    }
    const edited = clone(whole);
    edited.result.content[0].text = edited.result.content[0].text.replace('passed', 'failed');
    expect((await run(['verify', save(edited, 'edited.json')])).text).toContain('text and structured copies of the tool result differ');
  });

  test('an edited verdict below unchanged report Markdown is refused before review', async () => {
    const tank = TOOLS.find(t => t.name === 'slack_tank_free_surface');
    const whole = reply('write_report', { results: [reply(tank.name, tank.example).result.structuredContent], include_html: true });
    const text = whole.result.content[0].text;
    whole.result.content[0].text = text.replace(/\nverdict: [^;]+;/, '\nverdict: not met;');
    const checked = await run(recordArgs(save(whole), 'accepted'), { typed: 'accepted' });
    expect(checked.text).toContain('text and structured copies of the tool result differ');
    expect(checked.asked).toEqual([]);
  });

  test('nothing is recorded without a terminal or without the typed decision', async () => {
    const file = save(envelopeOf());
    const piped = await run(recordArgs(file, 'accepted'), { typed: 'accepted', isTerminal: false });
    expect(piped).toMatchObject({ code: 2, asked: [] });
    for (const typed of ['', 'yes', 'rejected']) expect((await run(recordArgs(file, 'accepted'), { typed })).code).toBe(1);
    expect(fs.readdirSync(dir)).toEqual(['result.json']);
  });

  test('the real command refuses a piped answer', () => {
    const file = save(envelopeOf());
    const child = spawnSync(process.execPath, [SCRIPT, ...recordArgs(file, 'accepted')], { input: 'accepted\n', encoding: 'utf8' });
    expect(child.status).toBe(2);
    expect(child.stderr).toContain('Only a person can record a decision');
    expect(fs.readdirSync(dir)).toEqual(['result.json']);
  });

  test.each([
    ['no reviewer', f => ['record', f, '--decision', 'accepted']],
    ['blank reviewer', f => ['record', f, '--reviewer', ' ', '--decision', 'accepted']],
    ['unknown decision', f => recordArgs(f, 'approved')],
    ['rejected without a reason', f => recordArgs(f, 'rejected')],
    ['changed without a reason', f => recordArgs(f, 'changed', '--change', 'result.burst_pressure_mpa=40')],
    ['changed without a change', f => recordArgs(f, 'changed', '--reason', 'r')],
    ['accepted with a change', f => recordArgs(f, 'accepted', '--change', 'result.burst_pressure_mpa=40')],
    ['change to an input', f => recordArgs(f, 'changed', '--reason', 'r', '--change', 'inputs.smys_mpa=1')],
    ['change to an unknown field', f => recordArgs(f, 'changed', '--reason', 'r', '--change', 'result.nothing=1')],
    ['change to a list length', f => recordArgs(f, 'changed', '--reason', 'r', '--change', 'assumptions.length=1')],
    ['change to a whole block', f => recordArgs(f, 'changed', '--reason', 'r', '--change', 'result=1')],
    ['text for a number', f => recordArgs(f, 'changed', '--reason', 'r', '--change', 'result.burst_pressure_mpa=high')],
    ['number too large', f => recordArgs(f, 'changed', '--reason', 'r', '--change', 'result.burst_pressure_mpa=1e999')],
    ['one field twice', f => [...changeArgs(f), '--change', 'result.burst_pressure_mpa=41']],
    ['impossible date', f => recordArgs(f, 'accepted', '--date', '2026-02-30')],
    ['future date', f => recordArgs(f, 'accepted', '--date', '2026-12-20')],
    ['unknown option', f => recordArgs(f, 'accepted', '--force', 'x')],
    ['missing file', f => recordArgs(`${f}.none`, 'accepted')],
    ['no command', () => []],
  ])('wrong use, exit 2: %s', async (label, args) => {
    const done = await run(args(save(envelopeOf())), { typed: 'accepted' });
    expect(done).toMatchObject({ code: 2, asked: [] });
    expect(done.text).toContain('Usage:');
    expect(fs.readdirSync(dir)).toEqual(['result.json']);
  });

  test.each([
    ['a changed number', e => { e.result.burst_pressure_mpa += 1e-9; }],
    ['a changed input', e => { e.inputs.smys_mpa += 1; }],
    ['a removed warning or assumption', e => { e.assumptions.pop(); }],
    ['a forged tool version', e => { e.review.tool_version = '9.9.9'; }],
    ['a status filled in by somebody else', e => { e.review.status = 'accepted'; }],
    ['a reviewer filled in by somebody else', e => { e.review.reviewer = 'X'; }],
    ['no review block', e => { delete e.review; }],
  ])('an unreviewed result cannot be recorded with %s', async (label, alter) => {
    const envelope = envelopeOf();
    alter(envelope);
    expect(await run(recordArgs(save(envelope), 'accepted'), { typed: 'accepted' })).toMatchObject({ code: 1, asked: [] });
    expect(fs.readdirSync(dir)).toEqual(['result.json']);
  });

  test('a decided record is not decided again and an existing file is not overwritten', async () => {
    const file = save(envelopeOf());
    expect((await run(recordArgs(file, 'accepted'), { typed: 'accepted' })).code).toBe(0);
    expect((await run(recordArgs(file, 'rejected', '--reason', 'r'), { typed: 'rejected' })).code).toBe(2);
    expect((await run(recordArgs(path.join(dir, 'result.reviewed.json'), 'rejected', '--reason', 'r'), { typed: 'rejected' })).code).toBe(1);
    expect(read().review.status).toBe('accepted');
  });

  test.each([
    ['input', r => { r.inputs.smys_mpa += 1; }],
    ['result', r => { r.result.burst_pressure_mpa += 1; }],
    ['assumption', r => { r.assumptions[0] += ' altered'; }],
    ['warnings', r => { r.warnings.push('x'); }],
    ['new field', r => { r.extra = 1; }],
    ['status', r => { r.review.status = 'accepted'; }],
    ['status and decision', r => { r.review.status = 'accepted'; r.review.decision = 'accepted'; }],
    ['reviewer', r => { r.review.reviewer = 'Somebody else'; }],
    ['date', r => { r.review.date = '2026-12-18'; }],
    ['reason', r => { r.review.reason = 'Other'; }],
    ['change', r => { r.review.change[0].to = 41; }],
    ['result with a new result digest', r => { r.result.burst_pressure_mpa += 1; r.review.digest = resultDigest(r); }],
    ['record digest removed', r => { delete r.review.record_digest; }],
  ])('verify fails after the decision when altered: %s', async (label, alter) => {
    await run(changeArgs(save(envelopeOf())), { typed: 'changed' });
    const record = read();
    alter(record);
    const checked = await run(['verify', save(record, 'altered.json')]);
    expect(checked.code).toBe(1);
    expect(checked.text).toMatch(/^FAIL  /);
  });

  test('--expect finds a record that was altered and hashed again', async () => {
    await run(recordArgs(save(envelopeOf()), 'accepted'), { typed: 'accepted' });
    const record = read();
    const noted = record.review.record_digest;
    record.result.burst_pressure_mpa += 1;
    record.review.digest = resultDigest(record);
    record.review.record_digest = recordDigest(record);
    const file = save(record, 'forged.json');
    expect((await run(['verify', file])).text).toContain('altered and hashed again is not detected');
    expect((await run(['verify', file, '--expect', noted])).code).toBe(1);
  });

  test('verify fails on an unreviewed result, an accepted result with no person and a bad file', async () => {
    const provisional = await run(['verify', save(envelopeOf())]);
    expect(provisional.code).toBe(1);
    expect(provisional.text).toContain('still provisional');
    const nobody = envelopeOf();
    Object.assign(nobody.review, { status: 'accepted', decision: 'accepted' });
    nobody.review.record_digest = recordDigest(nobody);
    expect((await run(['verify', save(nobody)])).text).toContain('No reviewer is named');
    expect((await run(['verify', save('not json')])).code).toBe(1);
    expect((await run(['verify', save('null')])).code).toBe(1);
  });

  test('control characters from a saved file do not reach the terminal', async () => {
    const envelope = envelopeOf();
    envelope.tool = 'x\u001b[2J\u009b';
    envelope.review = provisionalReview(envelope);
    expect((await run(recordArgs(save(envelope), 'accepted'), { typed: 'no' })).text).not.toMatch(/[\u001b\u009b]/);
  });
});

test('docs/mcp/REVIEW.md shows the block the server returns', () => {
  const doc = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'mcp', 'REVIEW.md'), 'utf8');
  const shown = JSON.parse(/```json\n([\s\S]*?)```/.exec(doc)[1]);
  const { review } = envelopeOf();
  expect(Object.keys(shown)).toEqual(Object.keys(review));
  expect({ ...shown, digest: '' }).toEqual({ ...review, digest: '' });
});
