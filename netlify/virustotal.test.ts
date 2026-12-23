// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import lookUp, { config } from './functions/virustotal.mts';
import { lookupPath } from '../src/pages/scanner/virustotal/reply';

const hash = 'ab'.repeat(32);
const key = 'made-up-key-for-this-test';
const site = 'https://scanner.example';
const upstream = vi.fn<typeof fetch>();
const logs = ['log', 'info', 'warn', 'error', 'debug'] as const;

beforeEach(() => {
  upstream.mockReset();
  vi.stubGlobal('fetch', upstream);
  for (const name of logs) vi.spyOn(console, name);
});
afterEach(() => {
  for (const name of logs) expect(console[name]).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const ask = (headers: Record<string, string> = {}, method = 'POST') =>
  lookUp(
    new Request(site + lookupPath, {
      method,
      headers: { 'x-file-sha256': hash, 'x-virustotal-key': key, origin: site, ...headers },
    }),
  );
const answer = (body: unknown, status = 200) =>
  upstream.mockResolvedValue(new Response(JSON.stringify(body), { status }));
const file = (attributes: object) => ({ data: { id: hash, type: 'file', attributes } });

it('asks for the hash with the key, and passes on only what the page shows', async () => {
  const engine = (category: string, result: string | null) => ({
    ...{ category, result, engine_name: 'x', method: 'blacklist' },
  });
  answer(
    file({
      last_analysis_date: 1766361600,
      last_analysis_stats: {
        ...{ malicious: 2, suspicious: 1, undetected: 57, harmless: 0 },
        ...{ timeout: 3, failure: 1, 'type-unsupported': 9, 'confirmed-timeout': 0 },
      },
      last_analysis_results: {
        One: engine('malicious', 'Trojan.Java'),
        Two: engine('undetected', null),
        Three: engine('suspicious', 'x'.repeat(500)),
      },
      names: ['private-name.jar'],
    }),
  );
  const response = await ask();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    ...{ status: 'found', malicious: 2, suspicious: 1, engines: 60, date: 1766361600 },
    verdicts: [
      { engine: 'One', result: 'Trojan.Java' },
      { engine: 'Three', result: 'x'.repeat(100) },
    ],
  });
  expect(upstream).toHaveBeenCalledOnce();
  const [url, init] = upstream.mock.calls[0] ?? [];
  expect(url).toBe(`https://www.virustotal.com/api/v3/files/${hash}`);
  expect(init).toMatchObject({ headers: { 'x-apikey': key }, redirect: 'error' });
  expect(init?.signal).toBeInstanceOf(AbortSignal);
});

it('may not be cached or read by other sites', async () => {
  answer(file({ last_analysis_stats: {} }));
  const { headers } = await ask();
  expect(headers.get('cache-control')).toBe('no-store');
  expect([...headers.keys()].filter((name) => name.startsWith('access-control'))).toEqual([]);
});

it.each<[name: string, headers: Record<string, string>, method: string, status: string]>([
  ['a short hash', { 'x-file-sha256': 'abc' }, 'POST', 'bad-request'],
  ['a path', { 'x-file-sha256': `../users/${hash}` }, 'POST', 'bad-request'],
  ['a hash with more behind it', { 'x-file-sha256': `${hash}/comments` }, 'POST', 'bad-request'],
  ['capital letters', { 'x-file-sha256': hash.toUpperCase() }, 'POST', 'bad-request'],
  ['no key', { 'x-virustotal-key': '' }, 'POST', 'wrong-key'],
  ['a key with spaces', { 'x-virustotal-key': 'made up key for this test' }, 'POST', 'wrong-key'],
  ['another site', { origin: 'https://other.example' }, 'POST', 'bad-request'],
  ['another method', {}, 'GET', 'bad-request'],
])('refuses %s without asking VirusTotal', async (_, headers, method, status) => {
  const response = await ask(headers, method);
  expect(await response.json()).toEqual({ status });
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(upstream).not.toHaveBeenCalled();
});

it.each([
  [401, 401, 'wrong-key'],
  [403, 403, 'not-allowed'],
  [404, 200, 'unknown-file'],
  [429, 429, 'too-many'],
  [400, 502, 'unavailable'],
  [503, 502, 'unavailable'],
  [504, 504, 'timeout'],
])('turns the status %i of VirusTotal into %i %s', async (theirs, ours, status) => {
  answer({ error: { code: 'x', message: `about ${key}` } }, theirs);
  const response = await ask();
  expect(response.status).toBe(ours);
  expect(await response.json()).toEqual({ status });
});

it('says so when VirusTotal is too slow or cannot be reached', async () => {
  upstream.mockRejectedValue(new DOMException('late', 'TimeoutError'));
  expect(await (await ask()).json()).toEqual({ status: 'timeout' });
  upstream.mockRejectedValue(new TypeError(`failed for ${key}`));
  expect(await (await ask()).json()).toEqual({ status: 'unavailable' });
});

it('does not take an answer of another shape for a report', async () => {
  for (const body of [null, [], {}, file({}), { data: null }, 'x']) {
    answer(body);
    expect(await (await ask()).json()).toEqual({ status: 'unavailable' });
  }
  upstream.mockResolvedValue(new Response('<html>'));
  expect(await (await ask()).json()).toEqual({ status: 'unavailable' });
  answer(
    file({ last_analysis_stats: { malicious: '9', undetected: -1 }, last_analysis_date: 'x' }),
  );
  expect(await (await ask()).json()).toEqual({
    ...{ status: 'found', malicious: 0, suspicious: 0, engines: 0, verdicts: [], date: null },
  });
});

it('is reached at the address the page asks', () => {
  expect(config.path).toBe(lookupPath);
});
