import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { RouterProvider } from '../../router/RouterProvider';
import type { ChangedClass, CompareResult, Difference } from '../../scan/compare/protocol';
import type { Evidence, Finding } from '../../scan/findings';
import type { ScanResult, WorkerRequest } from '../../scan/messages';

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  requests: WorkerRequest[] = [];
  terminated = false;

  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(request: WorkerRequest) {
    this.requests.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  send(data: unknown) {
    act(() => this.onmessage?.({ data }));
  }
}

const lastWorker = () => FakeWorker.all.at(-1) as FakeWorker;
const jar = (name: string) => new File(['x'], name);
const slot = (index: 0 | 1) => screen.getByTestId<HTMLInputElement>(`compare-file-${index}`);
const status = () => screen.getByRole('status').textContent;
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

const place: Evidence = {
  ...{ path: 'A.class', kind: 'call', found: 'java.lang.ProcessBuilder.start' },
  ...{ method: 'a()V', offset: 3, hiding: null },
};
const finding = (id: string, severity: Finding['severity']): Finding => ({
  ...{ id, severity, count: 1, evidence: [place] },
});
const scanned = (findings: Finding[] | null, hash = 'a'): ScanResult => ({
  ...{ findings, descriptors: [], entries: 2, nestedArchives: 0, nestedEntries: 0 },
  hashes: { sha256: hash.repeat(64), sha1: hash.repeat(40), md5: hash.repeat(32) },
  ...{ declaredArchives: 0, classes: 2, previewClasses: 0, versions: null, problems: [] },
});
const none = { changed: 0, added: 0, removed: 0, moved: 0, unclear: 0 };
const difference: Difference = {
  ...{ findings: [], classes: { ...none, rebuilt: 0 }, files: none },
  ...{ same: { classes: 2, files: 1 }, initialisers: 0, manifest: [], starts: [], texts: 0 },
  addresses: { items: [], total: 0 },
};
const changed: ChangedClass = {
  ...{ change: 'changed', path: 'com/example/Main.class', was: null, entry: 4, entryBefore: 5 },
  ...{ parts: [], moreMembers: 0 },
  members: [
    {
      ...{ change: 'changed', isField: false, name: '<clinit>', descriptor: '()V', was: null },
      ...{ offset: 0, offsetBefore: 7 },
    },
  ],
};

async function chooseBoth() {
  await userEvent.upload(slot(0), jar('old.jar'));
  expect(FakeWorker.all).toHaveLength(0);
  await userEvent.upload(slot(1), jar('new.jar'));
}
async function finish(result: CompareResult) {
  await chooseBoth();
  lastWorker().send({ type: 'compared', result });
  await screen.findByRole('heading', { name: 'What is different' });
}
const finishWith = (
  before: Finding[] | null,
  after: Finding[] | null,
  changes: Partial<Difference> | null = {},
) =>
  finish({
    results: [scanned(before), scanned(after, 'b')],
    isSame: false,
    difference: changes && { ...difference, ...changes },
  });

beforeEach(async () => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  history.replaceState(null, '', '/compare/');
  render(
    <RouterProvider>
      <App />
    </RouterProvider>,
  );
  await screen.findByRole('group', { name: /^First file/ });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('choosing the files', () => {
  it('starts when both are there, first file first', async () => {
    await chooseBoth();
    const [request] = lastWorker().requests;
    expect(request?.type === 'compare' && request.files.map(({ name }) => name)).toEqual([
      ...['old.jar', 'new.jar'],
    ]);
    expect(status()).toBe('Comparison started.');
    lastWorker().send({ type: 'progress', done: 5, total: 10, entry: 'a', step: 1 });
    const bar = screen.getByLabelText<HTMLProgressElement>(/^Reading the second file: 5 of 10/);
    expect(bar.value).toBeCloseTo(0.5);
  });

  it('stops the worker when it is cancelled, swapped, reset or left', async () => {
    await chooseBoth();
    const workers = [lastWorker()];
    click('Cancel');
    expect(workers[0]?.terminated).toBe(true);
    expect(status()).toBe('Comparison cancelled.');
    click('Compare again');
    workers.push(lastWorker());
    click('Swap the files');
    expect(workers[1]?.terminated).toBe(true);
    const [request] = lastWorker().requests;
    expect(request?.type === 'compare' && request.files[0].name).toBe('new.jar');
    workers.push(lastWorker());
    click('Start over');
    expect(workers[2]?.terminated).toBe(true);
    expect(FakeWorker.all).toHaveLength(3);
    expect(document.activeElement?.textContent).toMatch(/^Choose file/);
    await chooseAgainAndLeave();
  });

  async function chooseAgainAndLeave() {
    await userEvent.upload(slot(0), jar('old.jar'));
    await userEvent.upload(slot(1), jar('new.jar'));
    const last = lastWorker();
    expect(last.terminated).toBe(false);
    fireEvent.click(screen.getByRole('link', { name: 'Scanner' }));
    await screen.findByRole('heading', {
      level: 1,
      name: 'See what a Minecraft mod can do before you install it',
    });
    expect(last.terminated).toBe(true);
  }

  it('takes files dropped on a box, next to them, or both at once', () => {
    const drop = (target: Element, ...files: File[]) =>
      fireEvent.drop(target, { dataTransfer: { types: ['Files'], files } });
    drop(screen.getByRole('group', { name: /^Second file/ }), jar('b.jar'));
    expect(screen.getByRole('group', { name: /^Second file/ }).textContent).toContain('b.jar');
    drop(document.body, jar('a.jar'));
    expect(screen.getByRole('group', { name: /^First file/ }).textContent).toContain('a.jar');
    expect(FakeWorker.all).toHaveLength(1);
    drop(document.body, jar('c.jar'));
    expect(status()).toBe('Error: Drop the file on one of the two boxes.');
    drop(document.body, jar('x.jar'), jar('y.jar'));
    expect(FakeWorker.all).toHaveLength(2);
    drop(document.body, jar('1'), jar('2'), jar('3'));
    expect(status()).toBe('Error: Drop one file, or both files at once.');
  });

  it('reports a worker that sends something else', async () => {
    await chooseBoth();
    lastWorker().send({ type: 'compared', result: { results: [], isSame: true } });
    expect(lastWorker().terminated).toBe(true);
    expect(status()).toMatch(/^Error: The scan failed/);
  });
});

describe('the comparison', () => {
  it('shows what only the second file has before the rest', async () => {
    const [start, web, gone] = [
      ...[finding('EXEC-001', 'medium'), finding('NET-001', 'info'), finding('FS-001', 'low')],
    ];
    if (!start || !web || !gone) throw new Error('no findings');
    const change = { places: [], newPlaces: 0, gonePlaces: 0, isComplete: true };
    const other = { ...place, path: 'New.class' };
    await finishWith([web, gone], [start, web], {
      findings: [
        { ...change, id: 'EXEC-001', was: null, places: [place], newPlaces: 1 },
        { ...change, id: 'NET-001', was: 'info', places: [other], newPlaces: 1 },
      ],
    });
    expect(
      screen.getByText('The second file has 1 finding that the first does not have.'),
    ).toBeTruthy();
    const panel = screen.getByRole('tabpanel', { name: /^Findings \(1 new\)/ });
    expect(
      within(panel)
        .getAllByRole('heading')
        .map(({ textContent }) => textContent)
        .map((text) => /[A-Z]+-\d+$/.exec(text)?.[0] ?? text),
    ).toEqual([
      ...['Only in the second file', 'EXEC-001', 'In both files, but at new places', 'NET-001'],
      ...['Only in the first file', 'FS-001'],
    ]);
    expect(panel.textContent).toContain('New.class');
    expect(document.activeElement?.textContent).toBe('What is different');
  });

  it('says when a rule only counts more than before', async () => {
    const change = { places: [], newPlaces: 0, gonePlaces: 0, isComplete: true };
    await finishWith([finding('EXEC-001', 'low')], [finding('EXEC-001', 'medium')], {
      findings: [{ ...change, id: 'EXEC-001', was: 'low' }],
    });
    expect(document.body.textContent).toContain('counted as Low. The places are the same');
  });

  it('opens a changed method in both files, at the first difference', async () => {
    await finishWith([], [], { classes: { ...difference.classes, changed: 1 }, initialisers: 1 });
    fireEvent.click(screen.getByRole('tab', { name: /^Classes \(1\)/ }));
    await vi.waitFor(() => expect(lastWorker().requests).toHaveLength(2));
    expect(lastWorker().requests[1]).toMatchObject({
      question: { type: 'changed-classes', filter: 'main', query: '', from: 0 },
    });
    const page = { items: [changed], from: 0, total: 1 };
    lastWorker().send({ type: 'contents', id: 1, reply: page });
    fireEvent.click(await screen.findByRole('button', { name: '<clinit>()' }));
    const question = { type: 'class', path: changed.path, method: '<clinit>()V' };
    await vi.waitFor(() => expect(lastWorker().requests).toHaveLength(3));
    expect(lastWorker().requests[2]).toMatchObject({ question, side: 1 });
    click(/^Show it in the first file/);
    await vi.waitFor(() => expect(lastWorker().requests).toHaveLength(4));
    expect(lastWorker().requests[3]).toMatchObject({ question, side: 0 });
  });

  it('names metadata, what is started and addresses that are different', async () => {
    const descriptor = (
      version: string,
      ...targets: string[]
    ): ScanResult['descriptors'][number] => ({
      ...{ format: 'fabric', path: 'fabric.mod.json', error: null, shortened: false },
      mods: [
        {
          ...{ id: 'x', name: 'Example', version, description: null, authors: [] },
          entrypoints: targets.map((target) => ({ kind: 'main', target })),
          dependencies: [],
        },
      ],
    });
    await finish({
      results: [
        { ...scanned([]), descriptors: [descriptor('1.0', 'a.Main')] },
        { ...scanned([], 'b'), descriptors: [descriptor('1.1', 'a.Main', 'b.Evil\u202e')] },
      ],
      isSame: false,
      difference: {
        ...difference,
        addresses: { items: [{ address: 'http://203.0.113.7/', path: 'A.class' }], total: 1 },
      },
    });
    const text = document.body.textContent;
    expect(text).toContain('Versionwas 1.0 →, is now 1.1');
    expect(text).toContain('New: entry point main b.Evil\\u202E');
    expect(text).not.toContain('\u202e');
    fireEvent.click(screen.getByRole('tab', { name: /^Texts/ }));
    expect(screen.getByText('http://203.0.113.7/')).toBeTruthy();
  });

  it.each<[string, () => Promise<void>, RegExp]>([
    [
      'no new finding',
      () => finishWith([], [], { files: { ...none, changed: 1 } }),
      /not show that/,
    ],
    ['no difference', () => finishWith([], []), /every entry has the same content.*not show that/],
    ['not read', () => finishWith([], null, null), /The second file could not be read/],
    [
      'the same file',
      () => finish({ results: [scanned([]), scanned([])], isSame: true, difference: null }),
      /the same, byte for byte.*says nothing about what it does/,
    ],
  ])('never sounds like a clearance: %s', async (_, show, expected) => {
    await show();
    const text = document.body.textContent;
    expect(text).toMatch(expected);
    expect(text).not.toMatch(
      /\b(?:safe|safely|clean|secure|trusted|verified|malware|antivirus|harmless|identical)\b|!/i,
    );
  });
});
