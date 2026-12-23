import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../App';
import { RouterProvider } from '../../../router/RouterProvider';
import type { ScanResult } from '../../../scan/messages';
import { emptyResult, FakeWorker } from '../../../test/fakeWorker';
import { keepMany } from './kept';

const high: ScanResult = {
  ...emptyResult,
  findings: [
    {
      ...{ id: 'NET-003', severity: 'high', count: 1 },
      evidence: [
        { path: 'A.class', kind: 'text', found: 'x', method: null, offset: null, hiding: null },
      ],
    },
  ],
};
const jar = (name: string) => new File(['x'], name);
const input = () => screen.getByLabelText<HTMLInputElement>(/^Drop a jar file here/);
const status = () => screen.getAllByRole('status')[0]?.textContent;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const rows = () => [...document.querySelectorAll('ol > li')].map((row) => row.textContent);
const show = () =>
  render(
    <RouterProvider>
      <App />
    </RouterProvider>,
  );

async function scanTwo() {
  await userEvent.upload(input(), [jar('plain.jar'), jar('odd.jar')]);
  await screen.findByRole('heading', { name: '2 files' });
}
function finishBoth() {
  FakeWorker.scanning('plain.jar').send({ type: 'result', result: emptyResult });
  FakeWorker.scanning('odd.jar').send({ type: 'result', result: high });
}

beforeEach(() => {
  FakeWorker.all = [];
  keepMany(null);
  vi.stubGlobal('Worker', FakeWorker);
  history.replaceState(null, '', '/');
  show();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('several files', () => {
  it('lists them by severity, with hashes, and says how it ended', async () => {
    await scanTwo();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '2 files' }));
    expect(status()).toBe('Scan of 2 files started.');
    expect(screen.getByLabelText<HTMLProgressElement>('Files read').max).toBe(2);
    finishBoth();
    expect(rows()[0]).toMatch(/^Highodd\.jar.*a{64}/);
    expect(rows()[1]).toMatch(/^No matchplain\.jar/);
    expect(status()).toMatch(/^Scan finished\. Indicators .* were found in 1 file\./);
    expect(screen.getByText(/It does not show that the file is fine/)).toBeTruthy();
    expect(FakeWorker.all.every(({ requests }) => requests.length === 1)).toBe(true);
  });

  it('opens a file and comes back to it without a new scan', async () => {
    await scanTwo();
    finishBoth();
    const workers = FakeWorker.all.length;
    await userEvent.click(button('odd.jar'));
    expect(document.activeElement?.textContent).toBe('Result for odd.jar');
    expect(screen.queryByRole('button', { name: 'Scan another file' })).toBeNull();
    await userEvent.click(button('Back to all 2 files'));
    expect(document.activeElement).toBe(button('odd.jar'));
    expect(FakeWorker.all).toHaveLength(workers);
  });

  it('reads a file again for its contents only, and ends that worker on the way back', async () => {
    await scanTwo();
    finishBoth();
    await userEvent.click(button('odd.jar'));
    fireEvent.click(screen.getByRole('tab', { name: /^Contents/ }));
    await vi.waitFor(() => expect(FakeWorker.running).toHaveLength(1));
    const worker = FakeWorker.scanning('odd.jar');
    worker.send({ type: 'result', result: high });
    await vi.waitFor(() => expect(worker.requests).toHaveLength(2));
    const items = [{ entry: 0, path: 'a.txt', size: 3, isClass: false, isText: false }];
    worker.send({ type: 'contents', id: 1, reply: { items, from: 0, total: 1 } });
    expect(await screen.findByText('a.txt')).toBeTruthy();
    await userEvent.click(button('Back to all 2 files'));
    expect(worker.terminated).toBe(true);
  });

  it('cancels, goes on with the rest, and starts anew', async () => {
    await scanTwo();
    await userEvent.click(button('Cancel'));
    expect(FakeWorker.running).toHaveLength(0);
    expect(status()).toBe('Scan cancelled.');
    await userEvent.click(button('Scan the rest'));
    expect(FakeWorker.running.length).toBeGreaterThan(0);
    await userEvent.click(button('Scan other files'));
    expect(FakeWorker.running).toHaveLength(0);
    await vi.waitFor(() => expect(document.activeElement).toBe(input()));
    expect(screen.queryByRole('heading', { name: '2 files' })).toBeNull();
  });

  it('is still there after a look at another page', async () => {
    await scanTwo();
    finishBoth();
    cleanup();
    show();
    expect(rows()[0]).toContain('odd.jar');
  });

  it('shows names as text and says when a folder has nothing to scan', async () => {
    await userEvent.upload(input(), [jar('<img src=x>\u202E.jar'), jar('b.jar')]);
    await screen.findByRole('heading', { name: '2 files' });
    expect(document.querySelector('main img')).toBeNull();
    await userEvent.click(button('Scan other files'));
    const readme = Object.defineProperty(jar('readme.txt'), 'webkitRelativePath', {
      value: 'mods/readme.txt',
    });
    fireEvent.change(screen.getByTestId('jar-folder'), { target: { files: [readme] } });
    await vi.waitFor(() => expect(status()).toMatch(/^Error: No \.jar/));
  });
});
