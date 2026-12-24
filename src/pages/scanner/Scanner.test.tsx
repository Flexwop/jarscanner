import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { RouterProvider } from '../../router/RouterProvider';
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

const result: ScanResult = {
  hashes: { sha256: 'a'.repeat(64), sha1: 'b'.repeat(40), md5: 'c'.repeat(32) },
  findings: [],
  descriptors: [],
  entries: 12,
  nestedArchives: 0,
  nestedEntries: 0,
  declaredArchives: 0,
  classes: 3,
  previewClasses: 0,
  versions: { oldest: { major: 52, minor: 0 }, newest: { major: 65, minor: 0 } },
  problems: [],
};

const jar = (name = 'mod.jar') => new File(['x'], name);
const input = () => screen.getByLabelText<HTMLInputElement>(/^Drop a jar file here/);
const resultHeading = () => screen.findByRole('heading', { name: /^Result for / });
const openTab = (name: 'Details' | 'Contents') =>
  fireEvent.click(screen.getByRole('tab', { name: new RegExp(`^${name}`) }));
const status = () => screen.getByRole('status').textContent;

function drop(...files: File[]) {
  const dataTransfer = { types: ['Files'], files };
  // jsdom only accepts a real FileList here
  vi.spyOn(input(), 'files', 'set').mockImplementation(() => undefined);
  fireEvent.drop(document.body, { dataTransfer });
}

beforeEach(() => {
  FakeWorker.all = [];
  vi.stubGlobal('Worker', FakeWorker);
  history.replaceState(null, '', '/');
  render(
    <RouterProvider>
      <App />
    </RouterProvider>,
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Scanner', () => {
  it('describes the file input and starts without a result', () => {
    const hint = document.getElementById(input().getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toContain('Up to 256 MB');
    expect(screen.queryByRole('heading', { name: /^Result for / })).toBeNull();
    expect(status()).toBe('');
    expect(FakeWorker.all).toHaveLength(0);
  });

  it('scans a chosen file, shows and announces the result and focuses its heading', async () => {
    const file = jar();
    await userEvent.upload(input(), file);
    expect(lastWorker().requests).toEqual([{ type: 'scan', file }]);
    expect(status()).toBe('Analysis started.');

    lastWorker().send({ type: 'progress', done: 4, total: 12, entry: 'a.class' });
    const progress = screen.getByLabelText<HTMLProgressElement>('Reading mod.jar');
    expect([progress.value, progress.max]).toEqual([4, 12]);
    expect(screen.getByText('4 of 12 entries read.')).toBeTruthy();

    lastWorker().send({ type: 'result', result });
    await resultHeading();
    expect(status()).toBe('Analysis finished: 0 findings, 3 classes.');
    // focus is set right after render
    await vi.waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: /^Result for / })),
    );
    openTab('Details');
    const cell = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) });
    expect(cell('File').textContent).toContain('mod.jar');
    expect(cell('Entries').textContent).toContain('12');
    expect(cell('Compiled for').textContent).toContain('Java 8 to Java 21');
    expect(screen.getByText('None. Every entry and class file could be read.')).toBeTruthy();
    expect(lastWorker().terminated).toBe(false);
    const first = lastWorker();
    await userEvent.upload(input(), jar('next.jar'));
    expect(first.terminated).toBe(true);
    expect(lastWorker()).not.toBe(first);
  });

  it('hands the file on to the comparison, as the second one', async () => {
    await userEvent.upload(input(), jar('odd.jar'));
    lastWorker().send({ type: 'result', result });
    await resultHeading();
    fireEvent.click(screen.getByRole('link', { name: 'Compare with another file' }));
    const second = await screen.findByRole('group', { name: /^Second file/ });
    expect(second.textContent).toContain('odd.jar');
    expect(lastWorker().terminated).toBe(true);
    expect(FakeWorker.all).toHaveLength(1);
  });

  it('asks the same worker about the jar and ignores answers that are not one', async () => {
    await userEvent.upload(input(), jar());
    lastWorker().send({ type: 'result', result });
    await resultHeading();
    openTab('Contents');
    await vi.waitFor(() => expect(lastWorker().requests).toHaveLength(2));
    const question = { type: 'entries', query: '', from: 0 };
    expect(lastWorker().requests[1]).toEqual({ type: 'contents', id: 1, question });
    const items = [{ entry: 0, path: 'a.txt', size: 3, isClass: false, isText: false }];
    const reply = { items, from: 0, total: 1 };
    lastWorker().send({ type: 'contents', id: 7, reply });
    lastWorker().send('nonsense');
    expect(screen.getByText('Reading the list.')).toBeTruthy();
    lastWorker().send({ type: 'contents', id: 1, reply });
    expect((await screen.findByText('a.txt')).closest('li')?.textContent).toBe('a.txt, 3 bytes');
  });

  it('says so when the worker does not answer or answers in another shape', async () => {
    await userEvent.upload(input(), jar());
    lastWorker().send({ type: 'result', result });
    await resultHeading();
    openTab('Contents');
    await vi.waitFor(() => expect(lastWorker().requests).toHaveLength(2));
    lastWorker().send({ type: 'contents', id: 1, reply: { items: '<b>' } });
    expect(await screen.findByText('Error: The list could not be read.')).toBeTruthy();
    fireEvent.click(screen.getByText('Texts in the code'));
    await vi.waitFor(() => expect(lastWorker().requests).toHaveLength(3));
    act(() => lastWorker().onerror?.());
    await vi.waitFor(() =>
      expect(screen.getAllByText('Error: The list could not be read.')).toHaveLength(2),
    );
  });

  it('lists problems as text, never as markup', async () => {
    await userEvent.upload(input(), jar('<img src=x>\u202E.jar'));
    const problems = [
      { kind: 'ratio', count: 1, examples: [{ path: '<b>bomb</b>' }] },
      {
        kind: 'duplicate-name',
        count: 50,
        examples: Array.from({ length: 20 }, (_, i) => ({ path: `d${i}` })),
      },
    ];
    lastWorker().send({ type: 'result', result: { ...result, problems } });
    await resultHeading();
    expect(status()).toBe('Analysis finished: 0 findings, 3 classes, 2 problems.');
    expect((await resultHeading()).textContent).toBe('Result for <img src=x>\\u202E.jar');
    openTab('Details');
    expect(screen.getByText('<b>bomb</b>')).toBeTruthy();
    expect(document.querySelector('main img, main b')).toBeNull();
    expect(screen.getByText(/^Error: 1 entry not read to the end/)).toBeTruthy();
    expect(screen.getByText('ZIP-007')).toBeTruthy();
    expect(screen.getByText(/^Warning: 50 entries with a name/)).toBeTruthy();
    expect(screen.getByText('and 30 more')).toBeTruthy();
  });

  it('keeps the explanation closed and below the result', async () => {
    const about = () => screen.getByRole('heading', { name: 'What it does not do', hidden: true });
    expect(about().closest('details')?.open).toBe(false);
    await userEvent.upload(input(), jar());
    lastWorker().send({ type: 'result', result });
    const heading = await resultHeading();
    expect(about().closest('details')?.open).toBe(false);
    expect(heading.compareDocumentPosition(about())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('accepts a file dropped anywhere', () => {
    fireEvent.dragOver(document.body, { dataTransfer: { types: ['Files'] } });
    expect(screen.getByText('Release to scan.')).toBeTruthy();
    drop(jar());
    expect(lastWorker().requests).toHaveLength(1);
  });

  it('leaves dragged text to the browser', () => {
    const notCancelled = fireEvent.dragOver(document.body, { dataTransfer: { types: ['text'] } });
    expect(notCancelled).toBe(true);
    expect(screen.queryByText('Release to scan.')).toBeNull();
  });

  it('cancels a scan and returns to the input', async () => {
    await userEvent.upload(input(), jar());
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(lastWorker().terminated).toBe(true);
    expect(status()).toBe('Analysis cancelled.');
    expect(document.activeElement).toBe(input());
  });

  it('stops the running scan when another file is chosen', async () => {
    await userEvent.upload(input(), jar('a.jar'));
    const first = lastWorker();
    await userEvent.upload(input(), jar('b.jar'));
    expect(first.terminated).toBe(true);
    expect(screen.getByLabelText('Reading b.jar')).toBeTruthy();
  });

  it('shows failures next to the input', async () => {
    await userEvent.upload(input(), jar());
    lastWorker().send({ type: 'failed', reason: 'unreadable-file' });
    expect(input().getAttribute('aria-invalid')).toBe('true');
    expect(input().getAttribute('aria-describedby')).toContain('jar-file-error');
    expect(status()).toMatch(/^Error: The browser could not read this file/);
  });

  it('treats a message of the wrong shape as a failure', async () => {
    await userEvent.upload(input(), jar());
    lastWorker().send({ type: 'result', result: { entries: '<b>' } });
    expect(status()).toMatch(/bug in this page/);
    expect(lastWorker().terminated).toBe(true);
  });

  it('gives up on a worker that stays silent', () => {
    vi.useFakeTimers();
    fireEvent.change(input(), { target: { files: [jar()] } });
    lastWorker().send({ type: 'progress', done: 1, total: 2, entry: 'slow.class' });
    act(() => vi.advanceTimersByTime(14_000));
    expect(lastWorker().terminated).toBe(false);
    act(() => vi.advanceTimersByTime(2_000));
    expect(lastWorker().terminated).toBe(true);
    expect(status()).toContain('stopped responding while reading slow.class');
  });

  it('drops a result that arrives after the scan was cancelled', async () => {
    await userEvent.upload(input(), jar());
    act(() => {
      lastWorker().onmessage?.({ data: { type: 'result', result } });
      screen.getByRole('button', { name: 'Cancel' }).click();
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(status()).toBe('Analysis cancelled.');
    expect(screen.queryByRole('heading', { name: /^Result for / })).toBeNull();
  });

  it('says so when the result view cannot be loaded', async () => {
    vi.resetModules();
    vi.doMock('./Result', () => {
      throw new Error('offline');
    });
    await userEvent.upload(input(), jar());
    lastWorker().send({ type: 'result', result });
    await vi.waitFor(() => expect(status()).toMatch(/^Error: The file was read, but/));
    expect(input().getAttribute('aria-invalid')).toBe('true');
    vi.doUnmock('./Result');
  });
});
