import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetKey } from './keyStore';
import type { Reply } from './reply';
import { VirusTotalPanel } from './VirusTotalPanel';

const sha256 = 'ab'.repeat(32);
const key = 'made-up-key-for-this-test';
const server = vi.fn<typeof fetch>();
const show = () => render(<VirusTotalPanel sha256={sha256} />);
const field = () => screen.getByLabelText<HTMLInputElement>('Your VirusTotal API key');
const button = () => screen.getByRole('button', { name: /^Ask/ });
const status = () => screen.getByRole('status').textContent;
const answers = (reply: Reply, code = 200) =>
  server.mockResolvedValue(new Response(JSON.stringify(reply), { status: code }));

beforeEach(() => {
  server.mockReset();
  vi.stubGlobal('fetch', server);
});
afterEach(() => {
  cleanup();
  forgetKey();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function ask(reply: Reply, code?: number) {
  answers(reply, code);
  show();
  await userEvent.type(field(), key);
  await userEvent.click(button());
  await vi.waitFor(() => expect(status()).not.toBe(''));
}

const report: Reply = {
  ...{ status: 'found', malicious: 2, suspicious: 1, engines: 60, date: 1766361600 },
  verdicts: [{ engine: 'One', result: '<img src=x>\u202E' }],
};

describe('asking VirusTotal', () => {
  it('sends nothing before the button is pressed, and says what it sends', async () => {
    show();
    await userEvent.type(field(), key);
    expect(field().type).toBe('password');
    expect(server).not.toHaveBeenCalled();
    const hint = document.getElementById(button().getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toContain('sends the SHA-256 of this file and your key');
    expect(hint?.textContent).toContain('The file is not sent.');
  });

  it('sends the hash and the key as headers to its own server only', async () => {
    await ask(report);
    expect(server).toHaveBeenCalledOnce();
    const [url, init] = server.mock.calls[0] ?? [];
    expect(url).toBe('/api/virustotal');
    expect(init).toMatchObject({
      ...{ method: 'POST', credentials: 'omit', cache: 'no-store' },
      headers: { 'x-file-sha256': sha256, 'x-virustotal-key': key },
    });
    expect(init?.body).toBeUndefined();
  });

  it('gives the answer as that of VirusTotal, and as text', async () => {
    await ask(report);
    expect(status()).toContain('3 of 60 engines on VirusTotal flag this file.');
    expect(status()).toContain('1 of them only call it suspicious.');
    expect(status()).toContain('They last checked it on 22 December 2025.');
    expect(status()).toContain('This is their judgement, not ours.');
    expect(status()).toContain('<img src=x>\\u202E');
    expect(status()).toContain('and 2 more');
    expect(document.querySelector('img')).toBeNull();
  });

  it.each<[name: string, reply: Reply, text: string]>([
    [
      'no flag',
      { ...report, malicious: 0, suspicious: 0, verdicts: [] },
      'This does not show that the file is fine.',
    ],
    ['an unknown file', { status: 'unknown-file' }, 'That says nothing about what it does.'],
    [
      'no engine',
      { ...report, malicious: 0, suspicious: 0, engines: 0, verdicts: [] },
      'no engine there has checked it',
    ],
  ])('never sounds like a clearance: %s', async (_, reply, text) => {
    await ask(reply);
    expect(status()).toContain(text);
    expect(document.body.textContent).not.toMatch(
      /\b(?:safe|safely|clean|secure|trusted|verified|malware|virus|antivirus|threats?|harmless)\b|!/i,
    );
  });

  it.each<[Reply, number, string]>([
    [{ status: 'wrong-key' }, 401, 'VirusTotal does not accept this key.'],
    [{ status: 'too-many' }, 429, '4 per minute and 500 per day'],
    [{ status: 'timeout' }, 504, 'took too long'],
    [{ status: 'nonsense' } as never, 200, 'could not be asked'],
    [null as never, 429, 'Too many requests'],
    [{ ...report, verdicts: [{ engine: 1 }] } as never, 200, 'could not be asked'],
  ])('explains a failure: %j', async (reply, code, text) => {
    await ask(reply, code);
    expect(status()).toMatch(/^Error: /);
    expect(status()).toContain(text);
  });

  it('explains when its own server cannot be reached', async () => {
    server.mockRejectedValue(new TypeError('offline'));
    show();
    await userEvent.type(field(), `${key}{Enter}`);
    expect(await screen.findByText(/^Error: VirusTotal could not be asked/)).toBeTruthy();
  });

  it('refuses something that cannot be a key', async () => {
    show();
    await userEvent.type(field(), 'two words{Enter}');
    expect(screen.getByText(/^Error: Enter your API key/)).toBeTruthy();
    expect(document.activeElement).toBe(field());
    expect(server).not.toHaveBeenCalled();
  });
});

describe('the key', () => {
  const stored = () => JSON.stringify({ ...localStorage });

  it('is kept in memory only, also for the next file', async () => {
    await ask(report);
    expect(stored()).toBe('{}');
    cleanup();
    show();
    expect(field().value).toBe(key);
  });

  it('is remembered on request and can be forgotten', async () => {
    answers(report);
    show();
    await userEvent.type(field(), key);
    expect(screen.getByLabelText<HTMLInputElement>('Remember on this device').checked).toBe(false);
    await userEvent.click(screen.getByLabelText('Remember on this device'));
    await userEvent.click(button());
    await vi.waitFor(() => expect(stored()).toContain(key));
    await userEvent.click(screen.getByRole('button', { name: 'Forget key' }));
    expect(stored()).toBe('{}');
    expect(field().value).toBe('');
    expect(screen.queryByRole('button', { name: 'Forget key' })).toBeNull();
    expect(document.activeElement).toBe(field());
  });

  it('works without storage and says that it cannot remember', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    answers(report);
    show();
    await userEvent.type(field(), key);
    await userEvent.click(screen.getByLabelText('Remember on this device'));
    await userEvent.click(button());
    expect(await screen.findByText(/^Warning: This browser does not let/)).toBeTruthy();
    await vi.waitFor(() => expect(status()).toContain('3 of 60'));
  });
});
