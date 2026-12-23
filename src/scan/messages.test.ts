// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { codeClass } from '../test/codeBuilder';
import { ascii, buildZip } from '../test/zipBuilder';
import { createHandler } from './handleRequest';
import { isWorkerMessage, type WorkerMessage } from './messages';

async function run(file: File, now?: () => number) {
  const messages: WorkerMessage[] = [];
  await createHandler(
    (message) => messages.push(message as WorkerMessage),
    now,
  )({ type: 'scan', file });
  return messages;
}

describe('createHandler', () => {
  it('posts progress at most every 100 ms and one result, all valid messages', async () => {
    const names = Array.from({ length: 30 }, (_, i) => ({ name: `${i}` }));
    let time = 0;
    const file = new File([await buildZip(names)], 'mod.jar');
    const messages = await run(file, () => (time += 10));
    const types = messages.map((m) => m.type);
    expect(types.filter((type) => type !== 'progress')).toEqual(['result']);
    expect(types.at(-1)).toBe('result');
    expect(types.length).toBeGreaterThan(3);
    expect(types.length - 1).toBeLessThanOrEqual(Math.ceil(time / 100));
    expect(messages.at(-1)).toMatchObject({ result: { entries: 30, problems: [] } });
    // as it arrives after postMessage
    for (const message of messages) expect(isWorkerMessage(structuredClone(message))).toBe(true);
  });

  it('sends problems in a valid result', async () => {
    const [message] = await run(new File([ascii('MZ')], 'mod.jar'));
    expect(message).toMatchObject({
      type: 'result',
      result: { problems: [{ kind: 'not-a-zip' }] },
    });
    expect(isWorkerMessage(message)).toBe(true);
  });

  it('sends findings in a valid result', async () => {
    const code = codeClass('A', { 'a()V': (c) => c.hiddenText('http://203.0.113.7/').op(0xb1) });
    const messages = await run(new File([await buildZip([{ name: 'A.class', data: code }])], 'a'));
    const message = messages.at(-1);
    if (message?.type !== 'result') throw new Error('no result');
    expect(message.result.findings?.map(({ id }) => id)).toEqual([
      ...['CHAIN-006', 'NET-006', 'OBF-001', 'META-001'],
    ]);
    expect(isWorkerMessage(structuredClone(message))).toBe(true);
  });

  it('tells an unreadable file from a bug', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failing = (error: Error) => {
      const file = new File(['x'], 'mod.jar');
      file.slice = () => {
        throw error;
      };
      return file;
    };
    expect(await run(failing(new DOMException('gone', 'NotReadableError')))).toEqual([
      { type: 'failed', reason: 'unreadable-file' },
    ]);
    expect(await run(failing(new RangeError('bug')))).toEqual([
      { type: 'failed', reason: 'internal' },
    ]);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });
});

describe('isWorkerMessage', () => {
  it('rejects anything of another shape', () => {
    const hashes = { sha256: 'a'.repeat(64), sha1: 'b'.repeat(40), md5: '0'.repeat(32) };
    const result = {
      findings: null,
      hashes,
      descriptors: [],
      entries: 1,
      nestedArchives: 0,
      nestedEntries: 0,
      declaredArchives: 0,
      classes: 0,
      previewClasses: 0,
      versions: null,
      problems: [],
    };
    expect(isWorkerMessage({ type: 'result', result })).toBe(true);
    const mod = {
      ...{ id: 'a', name: null, version: null, description: null },
      ...{ authors: ['b'], entrypoints: [{ kind: 'main', target: 'C' }] },
      dependencies: [{ relation: 'depends', id: 'd', versions: null }],
    };
    const descriptor = { format: 'fabric', path: 'x', mods: [mod], error: null, shortened: false };
    const described = { ...result, descriptors: [descriptor] };
    expect(isWorkerMessage({ type: 'result', result: described })).toBe(true);
    const place = {
      ...{ path: 'A.class', kind: 'text', found: 'x', method: 'a()V', offset: 3 },
      ...{ hiding: 'base64', from: 'eA==', rule: 'NET-005', way: ['A.a()V', 'B.b()V'] },
    };
    const file = { ...place, kind: 'file', method: null, offset: null, hiding: null };
    const finding = {
      ...{ id: 'NET-001', severity: 'info', count: 1, evidence: [place, file] },
      ...{ unreached: true, link: 'calls' },
    };
    const checked = { ...result, findings: [finding] };
    expect(isWorkerMessage({ type: 'result', result: checked })).toBe(true);
    const badFindings = [
      { ...finding, severity: 'critical' },
      ...[
        { path: 1 },
        { kind: 'html' },
        { found: null },
        { method: 1 },
        { offset: '3' },
        { hiding: 'magic' },
        { rule: {} },
        { from: 1 },
        { way: 'A.a()V' },
        { way: [null] },
      ].map((change) => ({ ...finding, evidence: [{ ...place, ...change }] })),
      { ...finding, id: undefined },
      { ...finding, unreached: 'yes' },
      { ...finding, link: 'magic' },
    ];
    const badDescriptors = [
      { ...descriptor, format: 'other' },
      { ...descriptor, error: 1 },
      { ...descriptor, mods: [{ ...mod, name: {} }] },
      { ...descriptor, mods: [{ ...mod, authors: [null] }] },
      { ...descriptor, mods: [{ ...mod, entrypoints: ['C'] }] },
      { ...descriptor, mods: [{ ...mod, dependencies: [{ id: 'd' }] }] },
    ];
    const bad: unknown[] = [
      null,
      'result',
      {},
      { type: 'other' },
      { type: 'progress', done: 1, total: '2', entry: '' },
      { type: 'failed', reason: '<b>' },
      { type: 'result', result: { ...result, classes: '3' } },
      { type: 'result', result: { ...result, hashes: undefined } },
      { type: 'result', result: { ...result, findings: undefined } },
      ...badFindings.map((f) => ({ type: 'result', result: { ...result, findings: [f] } })),
      ...badDescriptors.map((d) => ({ type: 'result', result: { ...result, descriptors: [d] } })),
      { type: 'result', result: { ...result, hashes: { ...hashes, md5: 'x'.repeat(32) } } },
      { type: 'result', result: { ...result, hashes: { ...hashes, sha256: `${hashes.sha1}` } } },
      { type: 'result', result: { ...result, versions: { oldest: { major: 1, minor: 0 } } } },
      {
        type: 'result',
        result: { ...result, problems: [{ kind: 'nope', count: 1, examples: [] }] },
      },
      {
        type: 'result',
        result: { ...result, problems: [{ kind: 'ratio', count: 1, examples: [{ path: {} }] }] },
      },
    ];
    for (const value of bad) expect(isWorkerMessage(value), JSON.stringify(value)).toBe(false);
  });
});
