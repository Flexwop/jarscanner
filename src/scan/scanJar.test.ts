// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildClass } from '../test/classBuilder';
import { codeClass } from '../test/codeBuilder';
import { ascii, buildZip, concat, type EntrySpec, type ZipOptions } from '../test/zipBuilder';
import { counterClass } from './classfile/fixtures/java8.fixture';
import { helloClass } from './classfile/fixtures/java25.fixture';
import { defaultLimits, type Limits } from './limits';
import type { Progress } from './messages';
import * as examples from './metadata/examples';
import { scanJar } from './scanJar';

async function scanBytes(bytes: Uint8Array<ArrayBuffer>, limits: Partial<Limits> = {}) {
  return scanJar(new Blob([bytes]), { ...defaultLimits, ...limits }, () => undefined);
}

async function scan(specs: EntrySpec[], limits?: Partial<Limits>, options?: ZipOptions) {
  return scanBytes(await buildZip(specs, options), limits);
}

const kinds = (result: { problems: { kind: string }[] }) => result.problems.map((p) => p.kind);

describe('scanJar', () => {
  it('counts entries and classes and finds the version range', async () => {
    const result = await scan([
      { name: 'META-INF/', raw: new Uint8Array(0) },
      { name: 'META-INF/MANIFEST.MF', data: ascii('Manifest-Version: 1.0\r\n\r\n') },
      { name: 'Counter.class', data: counterClass },
      { name: 'Hello.class', data: helloClass, stored: true },
      { name: 'P.class', data: buildClass({ major: 65, minor: 65535 }) },
    ]);
    expect(result).toEqual({
      hashes: expect.objectContaining({ md5: expect.stringMatching(/^[0-9a-f]{32}$/) }),
      findings: [expect.objectContaining({ id: 'META-001' })],
      descriptors: [],
      entries: 5,
      nestedArchives: 0,
      nestedEntries: 0,
      declaredArchives: 0,
      classes: 3,
      previewClasses: 1,
      versions: { oldest: { major: 52, minor: 0 }, newest: { major: 69, minor: 0 } },
      problems: [],
    });
  });

  it('reads jars inside the jar', async () => {
    const inner = await buildZip([{ name: 'Hello.class', data: helloClass }]);
    const middle = await buildZip([{ name: 'inner.zip', data: inner }, { name: 'bad.class' }]);
    const result = await scan([{ name: 'META-INF/jars/lib.jar', data: middle }]);
    expect(result).toMatchObject({ entries: 1, nestedArchives: 2, nestedEntries: 3, classes: 1 });
    expect(result.problems).toEqual([
      {
        kind: 'malformed-class',
        count: 1,
        examples: [
          {
            path: 'META-INF/jars/lib.jar!/bad.class',
            detail: '4 bytes expected at offset 0, 0 left',
          },
        ],
      },
    ]);
  });

  it('stops descending at the depth limit', async () => {
    let bytes = await buildZip([{ name: 'Hello.class', data: helloClass }]);
    for (let i = 0; i < 10; i++) bytes = await buildZip([{ name: 'n.jar', data: bytes }]);
    const result = await scanBytes(bytes);
    expect(result).toMatchObject({ nestedArchives: 3, classes: 0 });
    expect(result.problems).toMatchObject([
      { kind: 'nested-too-deep', examples: [{ path: 'n.jar!/n.jar!/n.jar!/n.jar' }] },
    ]);
  });

  it('counts entries and nested archives of all levels against the limits', async () => {
    const inner = await buildZip([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
    const specs = [1, 2, 3].map((i) => ({ name: `${i}.jar`, data: inner }));
    const entries = await scan(specs, { entries: 7 });
    expect(entries).toMatchObject({ entries: 3, nestedEntries: 4 });
    expect(kinds(entries)).toEqual(['too-many-entries']);
    const archives = await scan(specs, { nestedArchives: 2 });
    expect(archives.nestedArchives).toBe(2);
    expect(kinds(archives)).toEqual(['too-many-nested']);
  });

  it('reads a class whose name ends with a slash, as Java does', async () => {
    const result = await scan([{ name: 'Hello.class/', data: helloClass }]);
    expect(result.classes).toBe(1);
  });

  it('hashes the file as a whole, also when it is not an archive', async () => {
    const { hashes } = await scanBytes(ascii('abc'));
    expect(hashes?.md5).toBe('900150983cd24fb0d6963f7d28e17f72');
  });

  it('reads the metadata of every platform, but not of nested jars', async () => {
    const files = {
      'fabric.mod.json': examples.fabricExample,
      'quilt.mod.json': examples.quiltExample,
      'META-INF/mods.toml': examples.forgeExample,
      'META-INF/neoforge.mods.toml': examples.neoForgeExample,
      'mcmod.info': examples.mcmodExample,
      'plugin.yml': examples.pluginYmlExample,
      'paper-plugin.yml': examples.paperPluginExample,
      'bungee.yml': examples.bungeeExample,
      'velocity-plugin.json': examples.velocityExample,
    };
    const specs = Object.entries(files).map(([name, source]) => ({ name, data: ascii(source) }));
    const { descriptors } = await scan(specs);
    expect(descriptors.map((d) => [d.format, d.path, d.mods.length, d.error])).toEqual([
      ['fabric', 'fabric.mod.json', 1, null],
      ['quilt', 'quilt.mod.json', 1, null],
      ['forge', 'META-INF/mods.toml', 1, null],
      ['neoforge', 'META-INF/neoforge.mods.toml', 1, null],
      ['legacy-forge', 'mcmod.info', 1, null],
      ['bukkit', 'plugin.yml', 1, null],
      ['paper', 'paper-plugin.yml', 1, null],
      ['bungee', 'bungee.yml', 1, null],
      ['velocity', 'velocity-plugin.json', 1, null],
    ]);
    const outer = await scan([{ name: 'lib.jar', data: await buildZip(specs) }]);
    expect(outer.descriptors).toEqual([]);
  });

  it('takes the version from the manifest where the loader does', async () => {
    const toml = '[[mods]]\nmodId="a"\nversion="${file.jarVersion}"';
    const descriptor = { name: 'META-INF/mods.toml', data: ascii(toml) };
    const version = async (specs: EntrySpec[]) =>
      (await scan(specs)).descriptors[0]?.mods[0]?.version;
    const manifest = ascii('Manifest-Version: 1.0\nImplementation-Version: 2.3\n');
    expect(await version([descriptor, { name: 'META-INF/MANIFEST.MF', data: manifest }])).toBe(
      '2.3',
    );
    expect(await version([descriptor])).toBe('${file.jarVersion}');
  });

  it('names metadata it could not read', async () => {
    const encrypted = { flags: 1 };
    const { descriptors } = await scan(
      [
        { name: 'plugin.yml', data: ascii('name: a'), local: encrypted, central: encrypted },
        { name: 'bungee.yml', data: ascii(`name: ${'b'.repeat(200)}`) },
      ],
      { metadataBytes: 100 },
    );
    expect(descriptors).toMatchObject([
      { format: 'bukkit', mods: [], error: 'It could not be read from the archive.' },
      { format: 'bungee', mods: [], error: 'It is too large to be read.' },
    ]);
  });

  it('does not list a repeated metadata file without end', async () => {
    const specs = Array.from({ length: 100 }, () => ({ name: 'plugin.yml', data: ascii('a') }));
    const result = await scan(specs);
    expect(result.descriptors).toHaveLength(20);
    expect(kinds(result)).toEqual(['duplicate-name']);
  });

  it('reports names that lead out of the archive or hide characters', async () => {
    const tricks = ['../a', 'a/../../b', '/etc/a', 'C:\\a', '\\a', 'a\u202Egnp.exe', 'a\nb'];
    const ordinary = ['a/b..c', 'a/...', '..a', 'assets/x:y.json', 'a\\b'];
    const { problems } = await scan([...tricks, ...ordinary].map((name) => ({ name })));
    expect(problems).toMatchObject([{ kind: 'path-tricks', count: tricks.length }]);
  });

  it('knows that a loader also starts mods in jars inside the jar', async () => {
    const mod = (id: string, main: string) => ({
      name: 'fabric.mod.json',
      data: ascii(JSON.stringify({ schemaVersion: 1, id, entrypoints: { main: [main] } })),
    });
    const code = (name: string) => ({
      name: `${name}.class`,
      data: codeClass(name, {
        'run()V': (c) => c.call('java/lang/ProcessBuilder', 'start').op(0xb1),
      }),
    });
    const library = await buildZip([code('Library')]);
    const inner = await buildZip([mod('inner', 'Inner'), code('Inner')]);
    const { findings, descriptors } = await scan([
      ...[mod('outer', 'Outer'), { name: 'Outer.class', data: codeClass('Outer', {}) }],
      { name: 'META-INF/jars/inner.jar', data: inner },
      { name: 'META-INF/jars/library.jar', data: library },
    ]);
    expect(descriptors).toHaveLength(1);
    const [finding] = findings ?? [];
    expect(finding).toMatchObject({ id: 'EXEC-001', severity: 'low', count: 2 });
    expect(finding?.unreached).toBeUndefined();
    // the one that can run comes first
    expect(finding?.evidence[0]?.path).toBe('META-INF/jars/inner.jar!/Inner.class');
  });

  it('says why a file is not read', async () => {
    expect(kinds(await scanBytes(ascii('MZ')))).toEqual(['not-a-zip']);
    const tooLarge = await scan([{ name: 'a' }], { fileBytes: 10 });
    expect(kinds(tooLarge)).toEqual(['file-too-large']);
    expect(tooLarge.hashes).toBeNull();
    expect(kinds(await scan([{ name: 'fake.jar', data: ascii('MZ') }]))).toEqual([
      'nested-not-a-zip',
    ]);
  });

  it('reports encrypted, unsupported and unreadable entries and reads the rest', async () => {
    const both = (fields: { flags?: number; method?: number }) => ({
      local: fields,
      central: fields,
    });
    const result = await scan([
      { name: 'secret.class', data: helloClass, ...both({ flags: 1 }) },
      { name: 'lzma.class', data: helloClass, ...both({ method: 14 }) },
      { name: 'gone.class', data: helloClass, central: { offset: 0x7fffffff } },
      { name: 'cut.class', data: helloClass, raw: Uint8Array.of(0xff, 0xff) },
      { name: 'Hello.class', data: helloClass },
    ]);
    expect(result.classes).toBe(1);
    expect(result.problems).toMatchObject([
      { kind: 'encrypted', examples: [{ path: 'secret.class' }] },
      { kind: 'unsupported-method', examples: [{ path: 'lzma.class', detail: 'method 14' }] },
      { kind: 'unreadable-entry', count: 2 },
    ]);
  });

  it('reports structure that lets two readers disagree', async () => {
    const result = await scan(
      [
        { name: 'A.class', data: helloClass, local: { name: 'B.class' } },
        { name: 'A.class', data: helloClass },
        { name: 'C.class', data: helloClass, central: { crc32: 1 }, local: { crc32: 1 } },
      ],
      {},
      { prefix: ascii('#!/bin/sh\n') },
    );
    expect(result.classes).toBe(3);
    expect(kinds(result)).toEqual(['extra-data', 'renamed-entry', 'checksum', 'duplicate-name']);
  });

  it('reports overlapping entries', async () => {
    const shared = { data: helloClass, central: { offset: 0, name: 'b' } };
    const result = await scan([
      { name: 'a', data: helloClass },
      { name: 'b', ...shared },
    ]);
    expect(kinds(result)).toEqual(['renamed-entry', 'unlisted-entry', 'overlap']);
  });

  it('stops a bomb and goes on with the next entry', async () => {
    const zeros = new Uint8Array(8 * 1024 * 1024);
    const result = await scan([
      { name: 'bomb.bin', data: zeros },
      { name: 'Hello.class', data: helloClass },
    ]);
    expect(result.classes).toBe(1);
    expect(result.problems).toEqual([
      { kind: 'ratio', count: 1, examples: [{ path: 'bomb.bin' }] },
    ]);
  });

  it('stops for good at the total limit', async () => {
    const data = new Uint8Array(60_000);
    const specs = Array.from({ length: 10 }, (_, i) => ({ name: `${i}`, data, stored: true }));
    const result = await scan(specs, { totalBytes: 100_000 });
    expect(result.problems).toEqual([
      { kind: 'total-too-large', count: 1, examples: [{ path: '1' }] },
    ]);
  });

  it('describes unusual classes', async () => {
    const data = concat(buildClass({ major: 71 }), ascii('x'));
    const { problems } = await scan([{ name: 'T.class', data }]);
    expect(problems).toMatchObject([
      {
        kind: 'unusual-class',
        examples: [
          { detail: 'class file version 71.0 is not a known one, has bytes after its end' },
        ],
      },
    ]);
  });

  it('keeps the list of examples short', async () => {
    const names = Array.from({ length: 50 }, (_, i) => `${i}${'x'.repeat(1000)}.class`);
    const { problems } = await scan(names.map((name) => ({ name })));
    expect(problems[0]).toMatchObject({ kind: 'malformed-class', count: 50 });
    expect(problems[0]?.examples).toHaveLength(20);
    expect(problems[0]?.examples[0]?.path).toHaveLength(301);
  });

  it('reports progress before each entry and while it sums up', async () => {
    const seen: Progress[] = [];
    const bytes = await buildZip([{ name: 'a' }, { name: 'b' }]);
    await scanJar(new Blob([bytes]), defaultLimits, (progress) => seen.push({ ...progress }));
    expect(seen.slice(0, 3)).toEqual([
      { done: 0, total: 2, entry: 'a' },
      { done: 1, total: 2, entry: 'b' },
      { done: 2, total: 2, entry: 'b' },
    ]);
  });
});
