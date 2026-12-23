import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterProvider } from '../../../router/RouterProvider';
import type { Descriptor } from '../../../scan/metadata/descriptor';
import { keepForComparison, keptFile } from '../../compare/kept';
import { ModrinthPanel } from './ModrinthPanel';
import type { HashReply, NamesReply, Project } from './reply';

// FIPS 180-2, C.1: "abc"
const sha512 =
  'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a' +
  '2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f';
const bytes = new TextEncoder().encode('abc');
const file = Object.assign(new File([bytes], 'private-name.jar'), {
  arrayBuffer: () => Promise.resolve(bytes.buffer),
});
const descriptor: Descriptor = {
  ...{ format: 'fabric', path: 'fabric.mod.json', error: null, shortened: false },
  mods: [
    {
      ...{ id: 'voicechat', name: 'Simple Voice Chat', version: '1', description: null },
      ...{ authors: [], entrypoints: [], dependencies: [] },
    },
  ],
};
const server = vi.fn<typeof fetch>();
const show = (descriptors: Descriptor[] = [descriptor]) =>
  render(<ModrinthPanel file={file} descriptors={descriptors} />, { wrapper: RouterProvider });
const button = () => screen.getByRole('button', { name: /^Ask/ });
const status = () => screen.getByRole('status').textContent;
const answers = (...replies: unknown[]) => {
  for (const reply of replies) server.mockResolvedValueOnce(new Response(JSON.stringify(reply)));
};
const sent = () => server.mock.calls.map(([, init]) => init?.headers);

beforeEach(() => {
  server.mockReset();
  vi.stubGlobal('fetch', server);
});
afterEach(() => {
  cleanup();
  keepForComparison(null);
  vi.unstubAllGlobals();
});

async function ask(replies: unknown[], descriptors?: Descriptor[]) {
  answers(...replies);
  show(descriptors);
  await userEvent.click(button());
  await vi.waitFor(() => expect(status()).not.toBe(''));
}

const project: Project = {
  slug: 'simple-voice-chat',
  title: 'Simple Voice Chat',
  state: 'approved',
};
const match: HashReply = {
  ...{ status: 'found', project, versionId: 'Q5eO2uNw', version: 'fabric-2.6' },
  ...{ loaders: ['fabric', 'quilt'], gameVersions: ['26.4'], date: Date.UTC(2026, 11, 8) },
};
const unknown: HashReply = { status: 'unknown-file' };
const named: NamesReply = { status: 'named', project };
const row = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) }).textContent;

describe('asking Modrinth', () => {
  it('sends nothing before the button is pressed, and says what it sends and where', () => {
    show();
    expect(server).not.toHaveBeenCalled();
    const hint = document.getElementById(button().getAttribute('aria-describedby') ?? '');
    expect(hint?.textContent).toContain(
      'sends the SHA-512 of this file to the server of this site',
    );
    expect(hint?.textContent).toContain('api.modrinth.com');
    expect(hint?.textContent).toContain('these names go the same way');
    expect(hint?.textContent).toContain('voicechat, simple-voice-chat.');
    expect(hint?.textContent).toContain('The file is not sent.');
  });

  it('shows a match and sends no name then', async () => {
    await ask([match]);
    expect(sent()).toEqual([{ 'x-file-sha512': sha512 }]);
    const [url, init] = server.mock.calls[0] ?? [];
    expect(url).toBe('/api/modrinth');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store' });
    expect(init?.body).toBeUndefined();
    expect(status()).toContain('Modrinth has exactly this file.');
    expect(status()).toContain('That does not show that the file is fine');
    expect(row('Project')).toBe('ProjectSimple Voice Chat');
    expect(row('Version')).toBe('Versionfabric-2.6');
    expect(row('Loaders')).toBe('Loadersfabric, quilt');
    expect(row('Minecraft')).toBe('Minecraft26.4');
    expect(row('Published')).toBe('Published8 December 2026');
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: /on Modrinth/ });
    expect(link.href).toBe('https://modrinth.com/project/simple-voice-chat/version/Q5eO2uNw');
    expect(link.rel).toBe('noopener noreferrer');
  });

  it('names a project with the declared name, without saying whose the file is', async () => {
    await ask([unknown, named]);
    expect(sent()).toEqual([
      { 'x-file-sha512': sha512 },
      { 'x-declared-names': 'voicechat,simple-voice-chat' },
    ]);
    expect(status()).toContain('That does not mean that somebody changed it.');
    expect(status()).toContain('The author of a file can choose any id and name');
    expect(status()).toContain('It may have nothing to do with this file');
    expect(status()).not.toMatch(/imperson|pretend|fake|imitat|claims/i);
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: /on Modrinth/ });
    expect(link.href).toBe('https://modrinth.com/project/simple-voice-chat');
  });

  it('carries the file to the comparison', async () => {
    await ask([unknown, named]);
    fireEvent.click(screen.getByRole('link', { name: 'compare it with this file' }));
    expect(location.pathname).toBe('/compare/');
    expect(keptFile()).toBe(file);
    history.replaceState(null, '', '/');
  });

  it.each<[name: string, replies: unknown[], descriptors: Descriptor[] | undefined, text: string]>([
    ['no project', [unknown, { status: 'no-project' }], undefined, 'There is no project under'],
    ['no declared name', [unknown], [], 'The file declares no id or name'],
    [
      'the second question fails',
      [unknown, { status: 'too-many' }],
      undefined,
      'Error: The declared id and name were not looked up. Too many requests',
    ],
  ])('keeps the first answer: %s', async (_, replies, descriptors, text) => {
    await ask(replies, descriptors);
    expect(server).toHaveBeenCalledTimes(replies.length);
    expect(status()).toContain('Modrinth does not have exactly this file.');
    expect(status()).toContain(text);
  });

  it('says when a project is not listed as approved', async () => {
    await ask([{ ...match, project: { ...project, state: 'withheld' } }]);
    expect(status()).toContain('status of this project as “withheld”');
  });

  it.each([[[match]], [[unknown, named]], [[unknown, { status: 'no-project' }]]])(
    'never sounds like a clearance: %j',
    async (replies) => {
      await ask(replies);
      expect(document.body.textContent).not.toMatch(
        /\b(?:safe|safely|clean|secure|trusted|verified|genuine|malware|virus|antivirus|threats?|harmless)\b|!/i,
      );
    },
  );

  it('draws the answer as text and links only to Modrinth', async () => {
    const attack = '<img src=x>\u202E';
    const slug = 'a"b\'+c';
    await ask([
      {
        ...{ ...match, version: attack, loaders: [attack], gameVersions: [attack], date: 1e99 },
        project: { slug, title: attack, state: 'approved' },
      },
    ]);
    expect(document.querySelector('img')).toBeNull();
    expect(row('Project')).toBe('Project<img src=x>\\u202E');
    expect(row('Version')).toBe('Version<img src=x>\\u202E');
    expect(row('Published')).toBe('Publishedan unknown day');
    const link = screen.getByRole<HTMLAnchorElement>('link', { name: /on Modrinth/ });
    expect(link.origin).toBe('https://modrinth.com');
    expect(link.pathname).toBe("/project/a%22b'%2Bc/version/Q5eO2uNw");
  });

  it.each<[unknown, number, string]>([
    [{ status: 'too-many' }, 429, 'Too many requests'],
    [null, 429, 'Too many requests'],
    [{ status: 'timeout' }, 504, 'took too long'],
    [{ status: 'bad-request' }, 400, 'a bug in this page'],
    [null, 404, 'could not be asked'],
    [{ status: 'nonsense' }, 200, 'could not be asked'],
    [{ ...match, versionId: '../x' }, 200, 'could not be asked'],
    [{ ...match, loaders: [1] }, 200, 'could not be asked'],
    [{ ...match, project: { ...project, slug: '//evil.example' } }, 200, 'could not be asked'],
    [{ ...match, project: null }, 200, 'could not be asked'],
  ])('explains a failure: %j', async (reply, code, text) => {
    server.mockResolvedValue(new Response(JSON.stringify(reply), { status: code }));
    show();
    await userEvent.click(button());
    await vi.waitFor(() => expect(status()).toMatch(/^Error: /));
    expect(status()).toContain(text);
    expect(server).toHaveBeenCalledOnce();
  });

  it('explains when its server cannot be reached or the file cannot be read', async () => {
    server.mockRejectedValue(new TypeError('offline'));
    show();
    await userEvent.click(button());
    expect(await screen.findByText(/^Error: Modrinth could not be asked/)).toBeTruthy();
    cleanup();
    server.mockClear();
    const gone = Object.assign(new File([], 'gone.jar'), {
      arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')),
    });
    render(<ModrinthPanel file={gone} descriptors={[]} />, { wrapper: RouterProvider });
    await userEvent.click(button());
    expect(await screen.findByText(/^Error: The browser could not read the file/)).toBeTruthy();
    expect(server).not.toHaveBeenCalled();
  });

  it('asks once while it waits', async () => {
    server.mockReturnValue(new Promise(() => undefined));
    show();
    await userEvent.click(button());
    await userEvent.click(button());
    await vi.waitFor(() => expect(server).toHaveBeenCalledOnce());
    expect(button().getAttribute('aria-disabled')).toBe('true');
  });
});
