import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyResult, FakeWorker } from '../../../test/fakeWorker';
import type { Severity } from '../../../scan/findings';
import type { ScanResult } from '../../../scan/messages';
import { overviewCsv } from './csv';
import { defaultManyLimits, ManyScan } from './manyScan';

const sized = (name: string, size = 1) =>
  Object.defineProperty(new File([], name), 'size', { value: size });
const pick = (...files: File[]) => files.map((file) => ({ file, folder: '' }));
const limits = { workers: 2, bytesAtOnce: 100, keptLength: 1e6 };

const withFindings = (...found: Severity[]): ScanResult => ({
  ...emptyResult,
  findings: found.map((severity, i) => ({
    ...{ id: `X-${i}`, severity, count: 1 },
    evidence: [{ path: `${i}`, kind: 'file', found: '', method: null, offset: null, hiding: null }],
  })),
});
const finish = (name: string, result = emptyResult) =>
  FakeWorker.scanning(name).send({ type: 'result', result });
const reading = () => FakeWorker.running.map(({ file }) => file);
const order = (scan: ManyScan) => scan.snapshot().files.map(({ file }) => file.name);

beforeEach(() => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ManyScan', () => {
  it('scans a few at a time and ends each worker', () => {
    const scan = new ManyScan(pick(sized('a'), sized('b'), sized('c')), limits);
    expect(FakeWorker.all).toHaveLength(0);
    scan.start();
    expect(reading()).toEqual(['a', 'b']);
    finish('a');
    expect(reading()).toEqual(['b', 'c']);
    finish('b');
    finish('c');
    expect(FakeWorker.running).toHaveLength(0);
    expect(scan.snapshot().isRunning).toBe(false);
  });

  it('scans large files alone', () => {
    const files = pick(sized('a', 60), sized('huge', 500), sized('b', 60), sized('c', 40));
    const scan = new ManyScan(files, limits);
    scan.start();
    expect(reading()).toEqual(['a']);
    finish('a');
    expect(reading()).toEqual(['huge']);
    finish('huge');
    expect(reading()).toEqual(['b', 'c']);
  });

  it('goes on after a file that fails, hangs or sends nonsense', () => {
    vi.useFakeTimers();
    const files = pick(sized('broken'), sized('hangs'), sized('nonsense'), sized('good'));
    const scan = new ManyScan(files, limits);
    scan.start();
    FakeWorker.scanning('broken').send({ type: 'failed', reason: 'unreadable-file' });
    FakeWorker.scanning('nonsense').send({ type: 'result', result: '<b>' });
    finish('good', withFindings('low'));
    vi.advanceTimersByTime(16_000);
    const states = scan.snapshot().files.map(({ file, state }) => [file.name, state.status]);
    // unread files sort before a file with only Low
    expect(states).toEqual([
      ...[
        ['broken', 'failed'],
        ['hangs', 'failed'],
        ['nonsense', 'failed'],
      ],
      ['good', 'done'],
    ]);
    expect(FakeWorker.running).toHaveLength(0);
  });

  it('puts the most serious first, then those with more findings', () => {
    const files = pick(...['none', 'low', 'high', 'low2', 'unread', 'medium'].map((n) => sized(n)));
    const scan = new ManyScan(files, { ...limits, workers: 6 });
    scan.start();
    finish('none');
    finish('low', withFindings('low'));
    finish('low2', withFindings('low', 'low'));
    finish('unread', { ...emptyResult, findings: null });
    finish('medium', withFindings('medium'));
    expect(order(scan)).toEqual(['medium', 'unread', 'low2', 'low', 'none', 'high']);
    finish('high', withFindings('high', 'low'));
    expect(order(scan)[0]).toBe('high');
  });

  it('stops, keeps what is finished, and goes on with the rest', () => {
    const scan = new ManyScan(pick(sized('a'), sized('b'), sized('c')), limits);
    const listener = vi.fn();
    scan.subscribe(listener);
    scan.start();
    finish('a');
    scan.stop();
    expect(FakeWorker.running).toHaveLength(0);
    expect(scan.snapshot().files.map(({ state }) => state.status)).toEqual([
      ...['done', 'waiting', 'waiting'],
    ]);
    const calls = listener.mock.calls.length;
    scan.start();
    expect(reading()).toEqual(['b', 'c']);
    expect(listener.mock.calls.length).toBeGreaterThan(calls);
  });

  it('keeps results only as long as there is room', () => {
    const length = JSON.stringify(emptyResult).length;
    const scan = new ManyScan(pick(sized('a'), sized('b')), { ...limits, keptLength: length });
    scan.start();
    finish('a');
    finish('b');
    const kept = scan.snapshot().files.map(({ state }) => state.status === 'done' && state.result);
    expect(kept).toEqual([emptyResult, null]);
  });

  it('leaves a processor core for the page', () => {
    expect([1, 2, 4, 32].map((cores) => defaultManyLimits(cores).workers)).toEqual([1, 1, 3, 3]);
  });
});

describe('overviewCsv', () => {
  it('writes names so that a spreadsheet does not run or split them', () => {
    const scan = new ManyScan(pick(sized('=cmd|"x",1.jar'), sized('b\u202E.jar', 7)), limits);
    scan.start();
    finish('=cmd|"x",1.jar', withFindings('high', 'low'));
    scan.stop();
    expect(overviewCsv(scan.snapshot().files).split('\r\n')).toEqual([
      'File,Bytes,Highest finding,High,Medium,Low,Info,Read completely,Type,Says it is,SHA-256',
      `"'=cmd|""x"",1.jar",1,High,1,0,1,0,yes,,,${'a'.repeat(64)}`,
      'b\\u202E.jar,7,Not scanned',
      '',
    ]);
  });
});
