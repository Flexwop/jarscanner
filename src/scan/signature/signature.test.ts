// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ascii, signed } from '../../test/zipBuilder';
import { checkSignature } from './checkSignature';
import { readSections } from './sections';

const long = `p/${'a'.repeat(80)}/Größe.class`;
const entries = [
  { name: 'A.class', data: ascii('a') },
  { name: long, data: ascii('b') },
];

async function check(
  change: (files: Map<string, Uint8Array<ArrayBuffer>>) => void = () => undefined,
) {
  const files = new Map((await signed(entries)).map(({ name, data }) => [name, data ?? ascii('')]));
  change(files);
  const read = (name: string) => Promise.resolve(files.get(name) ?? null);
  const signature = { name: 'META-INF/KEY.SF', bytes: files.get('META-INF/KEY.SF') ?? ascii('') };
  const manifest = files.get('META-INF/MANIFEST.MF') ?? ascii('');
  return checkSignature(manifest, [signature], [...files.keys()], read);
}
const edit = (name: string, from: string, to: string) => (files: Map<string, Uint8Array>) => {
  const text = new TextDecoder().decode(files.get(name));
  expect(text).toContain(from);
  files.set(name, ascii(text.replace(from, to)));
};

describe('checkSignature', () => {
  it('finds nothing in what was signed', async () => {
    expect(await check()).toEqual({ signers: ['KEY'], changed: [], added: [] });
  });

  it('finds another content, and a new entry', async () => {
    const result = await check((files) => {
      files.set('A.class', ascii('x'));
      files.set('B.class', ascii('x'));
      files.set('x/', ascii(''));
    });
    expect(result).toMatchObject({ changed: ['A.class'], added: ['B.class'] });
  });

  it('finds a manifest that was changed to fit', async () => {
    // digest matches the new content, but not the section in the .SF file
    const digest = async (text: string) =>
      btoa(
        String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', ascii(text)))),
      );
    const change = edit('META-INF/MANIFEST.MF', await digest('a'), await digest('x'));
    const result = await check((files) => {
      files.set('A.class', ascii('x'));
      change(files);
    });
    expect(result).toMatchObject({ changed: ['A.class'], added: [] });
  });

  it('accepts new main attributes and new sections of the manifest', async () => {
    const result = await check((files) => {
      edit('META-INF/MANIFEST.MF', 'Version: 1.0', 'Version: 1.0\r\nX: y')(files);
      const more = new TextDecoder().decode(files.get('META-INF/MANIFEST.MF')) + 'Name: C\r\n\r\n';
      files.set('META-INF/MANIFEST.MF', ascii(more));
    });
    expect(result).toMatchObject({ changed: [], added: [] });
  });

  it('says nothing about digests of an unknown kind or without a manifest', async () => {
    const unknown = await check(edit('META-INF/MANIFEST.MF', 'SHA-256-Digest', 'SHA9-256-Digest'));
    expect(unknown.changed).toEqual(['A.class']);
    const none = await check((files) => files.set('META-INF/MANIFEST.MF', ascii('')));
    expect(none.added).toEqual(['A.class', long]);
  });
});

describe('readSections', () => {
  const names = (text: string) => readSections(ascii(text)).map(({ name }) => name);

  it('joins lines that are broken, also inside a character', () => {
    const [line = 0] = [ascii('Name: Gr').length];
    const bytes = ascii('Name: Größe\r\n\r\n');
    const broken = [...bytes.slice(0, line + 1), 0x0d, 0x0a, 0x20, ...bytes.slice(line + 1)];
    expect(readSections(Uint8Array.from(broken))[0]?.name).toBe('Größe');
  });

  it('knows every kind of line end, and keeps the empty line with its section', () => {
    for (const end of ['\r\n', '\n', '\r']) {
      const text = `A: b${end}${end}Name: x${end}B: c${end}${end}Name: y${end}${end}`;
      expect(names(text), JSON.stringify(end)).toEqual(['', 'x', 'y']);
      const [, second] = readSections(ascii(text));
      expect(text.slice(second?.start, second?.end)).toBe(`Name: x${end}B: c${end}${end}`);
    }
    expect(names('')).toEqual([]);
    expect(names('Name: x')).toEqual(['x']);
  });

  it('takes linear time for a file made of line ends', () => {
    const start = performance.now();
    readSections(ascii('\r\n'.repeat(500_000)));
    readSections(ascii('\n \r'.repeat(300_000)));
    readSections(ascii('Name: x\n\n'.repeat(100_000)));
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
