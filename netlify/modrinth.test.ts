// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import lookUp, { config } from './functions/modrinth.mts';
import { isHashReply, isNamesReply } from '../src/pages/scanner/modrinth/checkReply';
import { lookupPath } from '../src/pages/scanner/modrinth/reply';

// answers copied from Modrinth for Sodium (23 Dec 2026) and cut down
const hash = 'ab'.repeat(64);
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

const ask = async (headers: Record<string, string>, method = 'POST') => {
  const request = new Request(site + lookupPath, { method, headers: { origin: site, ...headers } });
  const response = await lookUp(request);
  return { code: response.status, headers: response.headers, reply: await response.json() };
};
const askHash = () => ask({ 'x-file-sha512': hash });
const askNames = (names: string) => ask({ 'x-declared-names': names });
const answers = (...bodies: unknown[]) => {
  for (const body of bodies) upstream.mockResolvedValueOnce(new Response(JSON.stringify(body)));
};
const urls = () => upstream.mock.calls.map(([url]) => url);

const version = {
  ...{ id: 'Q5eO2uNw', project_id: 'AANobbMI', author_id: 'TEZXhE2U', name: 'Sodium 0.9.4' },
  ...{ version_number: 'mc26.4-0.9.4-fabric', changelog: 'private', downloads: 1238416 },
  ...{ loaders: ['fabric'], game_versions: ['26.4', '26.4.1'] },
  date_published: '2026-12-08T17:00:48.347208Z',
  files: [{ hashes: { sha512: hash, sha1: 'cd'.repeat(20) }, filename: 'sodium.jar' }],
};
const project = {
  ...{ id: 'AANobbMI', slug: 'sodium', title: 'Sodium', status: 'approved', project_type: 'mod' },
  body: 'long text',
};
const sodium = { slug: 'sodium', title: 'Sodium', state: 'approved' };

it('asks for the hash and passes on only what the page shows', async () => {
  answers(version, project);
  const { code, headers, reply } = await askHash();
  expect(code).toBe(200);
  expect(reply).toEqual({
    ...{ status: 'found', project: sodium, versionId: 'Q5eO2uNw', version: 'mc26.4-0.9.4-fabric' },
    ...{ loaders: ['fabric'], gameVersions: ['26.4', '26.4.1'] },
    date: Date.UTC(2026, 11, 8, 17, 0, 48, 347),
  });
  expect(isHashReply(reply)).toBe(true);
  expect(urls()).toEqual([
    `https://api.modrinth.com/v2/version_file/${hash}?algorithm=sha512`,
    'https://api.modrinth.com/v2/project/AANobbMI',
  ]);
  for (const [, init] of upstream.mock.calls) {
    const agent = 'flexwop-jar-scanner (+https://scanner.flexwop.studio)';
    expect(init).toMatchObject({ headers: { 'user-agent': agent }, redirect: 'error' });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  }
  expect(headers.get('cache-control')).toBe('no-store');
  expect([...headers.keys()].filter((name) => name.startsWith('access-control'))).toEqual([]);
});

it('says when no file matches', async () => {
  upstream.mockResolvedValue(new Response(null, { status: 404 }));
  expect(await askHash()).toMatchObject({ code: 200, reply: { status: 'unknown-file' } });
  expect(upstream).toHaveBeenCalledOnce();
});

it('takes the first name that is the address of a project', async () => {
  const other = { ...project, id: 'BBBBBBBB', slug: 'Sodium-Extra', title: 'Sodium Extra' };
  answers([project, other]);
  const { reply } = await askNames('sodium-extra,sodium');
  expect(reply).toEqual({
    status: 'named',
    project: { slug: 'Sodium-Extra', title: 'Sodium Extra', state: 'approved' },
  });
  expect(isNamesReply(reply)).toBe(true);
  expect(urls()).toEqual([
    'https://api.modrinth.com/v2/projects?ids=%5B%22sodium-extra%22%2C%22sodium%22%5D',
  ]);
});

it('does not take a name for the id of a project', async () => {
  answers([project]);
  expect((await askNames('aanobbmi')).reply).toEqual({ status: 'no-project' });
  answers([]);
  expect((await askNames('nothing')).reply).toEqual({ status: 'no-project' });
});

it.each<[name: string, headers: Record<string, string>, method?: string]>([
  ['nothing', {}],
  ['a short hash', { 'x-file-sha512': 'abc' }],
  ['a hash with more behind it', { 'x-file-sha512': `${hash}/x` }],
  ['capital letters', { 'x-file-sha512': hash.toUpperCase() }],
  ['both questions at once', { 'x-file-sha512': hash, 'x-declared-names': 'sodium' }],
  ['no name', { 'x-declared-names': '' }],
  ['a path', { 'x-declared-names': '../user' }],
  ['quotation marks', { 'x-declared-names': 'a"]&x=' }],
  ['four names', { 'x-declared-names': 'aaa,bbb,ccc,ddd' }],
  ['a long name', { 'x-declared-names': 'a'.repeat(65) }],
  ['another site', { 'x-file-sha512': hash, origin: 'https://other.example' }],
  ['another method', { 'x-file-sha512': hash }, 'GET'],
])('refuses %s without asking Modrinth', async (_, headers, method) => {
  expect(await ask(headers, method)).toMatchObject({
    ...{ code: 400, reply: { status: 'bad-request' } },
  });
  expect(upstream).not.toHaveBeenCalled();
});

it.each([
  [429, 429, 'too-many'],
  [400, 502, 'unavailable'],
  [410, 502, 'unavailable'],
  [503, 502, 'unavailable'],
  [504, 504, 'timeout'],
])('turns the status %i of Modrinth into %i %s', async (theirs, code, status) => {
  upstream.mockImplementation(() => Promise.resolve(new Response('{}', { status: theirs })));
  expect(await askHash()).toMatchObject({ code, reply: { status } });
  expect(await askNames('sodium')).toMatchObject({ code, reply: { status } });
  upstream.mockResolvedValueOnce(new Response(JSON.stringify(version)));
  expect(await askHash()).toMatchObject({ code, reply: { status } });
});

it('says so when Modrinth is too slow or cannot be reached', async () => {
  upstream.mockRejectedValue(new DOMException('late', 'TimeoutError'));
  expect(await askHash()).toMatchObject({ code: 504, reply: { status: 'timeout' } });
  upstream.mockRejectedValue(new TypeError('failed'));
  expect(await askNames('sodium')).toMatchObject({ code: 502, reply: { status: 'unavailable' } });
});

it('does not take an answer of another shape, or about another file, for a match', async () => {
  const wrong: unknown[] = [null, [], {}, 'x', { ...version, project_id: '../user/x' }];
  wrong.push({ ...version, files: [] }, { ...version, files: [{ hashes: { sha512: 'x' } }] });
  for (const body of wrong) {
    answers(body);
    expect((await askHash()).reply).toEqual({ status: 'unavailable' });
  }
  answers({ ...version, id: 'a/../b' }, project);
  expect((await askHash()).reply).toEqual({ status: 'unavailable' });
  answers(version, { ...project, id: '<b>', slug: '../x' });
  expect((await askHash()).reply).toEqual({ status: 'unavailable' });
  answers({ slug: 'sodium' });
  expect((await askNames('sodium')).reply).toEqual({ status: 'unavailable' });
  upstream.mockResolvedValueOnce(new Response('<html>'));
  expect((await askHash()).reply).toEqual({ status: 'unavailable' });
});

it('cuts long values and leaves out what is not text', async () => {
  const long = 'x'.repeat(5000);
  answers(
    {
      ...version,
      ...{ version_number: long, date_published: 'soon', loaders: [1, long, null] },
      game_versions: Array.from({ length: 5000 }, () => '1.0'),
    },
    { ...project, slug: 'https://evil.example/', title: long, status: '<b>' },
  );
  const { reply } = await askHash();
  expect(reply).toMatchObject({
    project: { slug: 'AANobbMI', title: 'x'.repeat(100), state: 'unknown' },
    ...{ version: 'x'.repeat(100), loaders: ['x'.repeat(100)], date: null },
  });
  expect(isHashReply(reply) && reply.status === 'found' && reply.gameVersions).toHaveLength(200);
});

it('stops reading an answer that does not end', async () => {
  const chunk = new Uint8Array(1024 * 1024).fill(32);
  const cancel = vi.fn();
  const body = new ReadableStream({ pull: (stream) => stream.enqueue(chunk), cancel });
  upstream.mockResolvedValue(new Response(body));
  expect((await askHash()).reply).toEqual({ status: 'unavailable' });
  expect(cancel).toHaveBeenCalledOnce();
});

it('is reached at the address the page asks', () => {
  expect(config.path).toBe(lookupPath);
});
