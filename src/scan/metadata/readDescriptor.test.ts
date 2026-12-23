// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ascii } from '../../test/zipBuilder';
import type { DeclaredMod, DescriptorFormat } from './descriptor';
import * as examples from './examples';
import { descriptorFormat, readDescriptor } from './readDescriptor';

const read = (path: string, source: string) =>
  readDescriptor(path, descriptorFormat(path) as DescriptorFormat, ascii(source));

function readOne(path: string, source: string): DeclaredMod {
  const { mods, error } = read(path, source);
  expect(error).toBeNull();
  expect(mods).toHaveLength(1);
  return mods[0] as DeclaredMod;
}

describe('descriptorFormat', () => {
  it('knows the files at the paths where the loaders look for them', () => {
    expect(descriptorFormat('fabric.mod.json')).toBe('fabric');
    expect(descriptorFormat('META-INF/mods.toml')).toBe('forge');
    expect(descriptorFormat('plugin.yml/')).toBe('bukkit');
    for (const path of [
      'a/plugin.yml',
      'mods.toml',
      'Plugin.yml',
      'constructor',
      '__proto__',
      '',
    ]) {
      expect(descriptorFormat(path), path).toBeNull();
    }
  });
});

describe('the examples of the documentation', () => {
  it('fabric.mod.json', () => {
    expect(readOne('fabric.mod.json', examples.fabricExample)).toEqual({
      id: 'example-mod',
      name: 'Example Mod',
      version: '1.0.0',
      description: 'This is an example description! Tell everyone what your mod is about!',
      authors: ['Me!', 'Tiny Potato'],
      entrypoints: [
        { kind: 'main', target: 'net.fabricmc.example.ExampleMod' },
        { kind: 'main', target: 'net.fabricmc.example.ExampleMod::handle' },
      ],
      dependencies: [
        { relation: 'depends', id: 'example-mod', versions: '*' },
        { relation: 'depends', id: 'minecraft', versions: '26.1 or 26.1.1' },
        { relation: 'suggests', id: 'another-mod', versions: '>1.0.0' },
      ],
    });
  });

  it('quilt.mod.json, with its comment', () => {
    expect(readOne('quilt.mod.json', examples.quiltExample)).toEqual({
      id: 'example_mod',
      name: 'Quilt Example Mod',
      version: '1.0.0',
      description: 'An example mod for the Quilt ecosystem.',
      authors: ['Haven King (Developer)'],
      entrypoints: [
        { kind: 'main', target: 'org.quiltmc.examplemod.impl.ExampleMod' },
        { kind: 'main', target: 'org.quiltmc.examplemod.impl.ExampleModNetworking' },
        { kind: 'client', target: 'org.quiltmc.examplemod.impl.client.ExampleModClient' },
      ],
      dependencies: [
        { relation: 'depends', id: 'quilt_networking_api', versions: null },
        { relation: 'depends', id: 'quilt_rendering_api', versions: null },
        { relation: 'depends', id: 'modmenu', versions: null },
        { relation: 'breaks', id: 'sodium', versions: null },
        { relation: 'breaks', id: 'some_random_library', versions: '1.5.3 or 1.2.7 or 1.8.3' },
      ],
    });
  });

  it('mods.toml', () => {
    const mod = readOne('META-INF/mods.toml', examples.forgeExample);
    expect(mod.description).toMatch(/^Lets you craft dirt .* Etc\.$/);
    expect(mod).toMatchObject({
      id: 'examplemod',
      name: 'Example Mod',
      version: '1.0.0.0',
      authors: ['Author'],
      entrypoints: [],
      dependencies: [
        { relation: 'required', id: 'forge', versions: '[52,)' },
        { relation: 'required', id: 'minecraft', versions: '[1.21.1,)' },
      ],
    });
  });

  it('neoforge.mods.toml', () => {
    expect(readOne('META-INF/neoforge.mods.toml', examples.neoForgeExample)).toEqual({
      id: 'examplemod',
      name: 'Example Mod',
      version: '1.0.0',
      description: 'Example mod description.',
      authors: [],
      entrypoints: [],
      dependencies: [
        { relation: 'required', id: 'neoforge', versions: '[21.1.0,)' },
        { relation: 'required', id: 'minecraft', versions: '[1.21.1]' },
      ],
    });
  });

  it('mcmod.info', () => {
    expect(readOne('mcmod.info', examples.mcmodExample)).toMatchObject({
      id: 'examplemod',
      name: 'Example Mod',
      version: '1.0.0.0',
      authors: ['Author'],
    });
  });

  it('plugin.yml', () => {
    expect(readOne('plugin.yml', examples.pluginYmlExample)).toEqual({
      id: null,
      name: 'Example-Plugin',
      version: '1.0.0',
      description: 'An example plugin',
      authors: ['PaperMC'],
      entrypoints: [{ kind: 'main', target: 'com.example.paperplugin.ExamplePlugin' }],
      dependencies: [
        { relation: 'depend', id: 'Vault', versions: null },
        { relation: 'depend', id: 'WorldEdit', versions: null },
        { relation: 'libraries', id: 'com.google.guava:guava:30.1.1-jre', versions: null },
        { relation: 'libraries', id: 'com.google.code.gson:gson:2.8.6', versions: null },
      ],
    });
  });

  it('paper-plugin.yml', () => {
    expect(readOne('paper-plugin.yml', examples.paperPluginExample)).toMatchObject({
      name: 'Example-Plugin',
      version: '1.0',
      entrypoints: [
        { kind: 'main', target: 'com.example.paperplugin.ExamplePlugin' },
        { kind: 'bootstrapper', target: 'com.example.paperplugin.ExamplePluginBootstrap' },
        { kind: 'loader', target: 'com.example.paperplugin.ExamplePluginLoader' },
      ],
      dependencies: [
        { relation: 'bootstrap, required', id: 'RegistryPlugin' },
        { relation: 'server, required', id: 'RequiredPlugin' },
      ],
    });
  });

  it('bungee.yml', () => {
    expect(readOne('bungee.yml', examples.bungeeExample)).toMatchObject({
      name: 'TestPlugin',
      version: '1.0',
      authors: ['username'],
      entrypoints: [{ kind: 'main', target: 'me.username.testplugin.TestPlugin' }],
      dependencies: [
        { relation: 'depends', id: 'Other' },
        { relation: 'softDepends', id: 'Third' },
      ],
    });
  });

  it('velocity-plugin.json', () => {
    expect(readOne('velocity-plugin.json', examples.velocityExample)).toEqual({
      id: 'example-plugin',
      name: 'Velocity Example Plugin',
      version: '1.0.0',
      description: 'An example plugin for showcasing the plugin json file.',
      authors: ['Strokkur24'],
      entrypoints: [{ kind: 'main', target: 'com.example.testplugin.TestPluginMain' }],
      dependencies: [{ relation: 'optional', id: 'luckperms', versions: null }],
    });
  });
});

describe('forms beyond the examples', () => {
  it('a BungeeCord plugin that uses plugin.yml', () => {
    const { dependencies } = readOne('plugin.yml', examples.bungeeExample);
    expect(dependencies.map((d) => d.id)).toEqual(['Other', 'Third']);
  });

  it('entry points with an adapter, and a file without schemaVersion', () => {
    const source = `{ "id": "a", "entrypoints": { "main": [{ "adapter": "kotlin", "value": "a.B" }] } }`;
    const { mods, error } = read('fabric.mod.json', source);
    expect(mods[0]?.entrypoints).toEqual([{ kind: 'main', target: 'a.B' }]);
    expect(error).toMatch(/schemaVersion is not 1/);
  });

  it('Quilt version conditions and alternatives', () => {
    const versions = '{ "all": [">=1", "<2", { "any": [] }] }';
    const source = `{ "quilt_loader": { "id": "a", "depends": [[{ "id": "x", "versions": ${versions} }, "y"], { "id": "z", "optional": true }] } }`;
    expect(readOne('quilt.mod.json', source).dependencies).toEqual([
      { relation: 'depends', id: 'x', versions: '>=1 and <2 and …' },
      { relation: 'depends', id: 'y', versions: null },
      { relation: 'depends, optional', id: 'z', versions: null },
    ]);
  });

  it('mcmod.info with modList, and line breaks inside strings', () => {
    const source = '{ "modListVersion": 2, "modList": [{ "modid": "a", "description": "x\ny" }] }';
    expect(readOne('mcmod.info', source)).toMatchObject({ id: 'a', description: 'x\ny' });
  });

  it('several mods in one mods.toml, optional dependencies', () => {
    const source = `[[mods]]\nmodId='a'\n[[mods]]\nmodId='b'\n[[dependencies.b]]\nmodId='a'\nmandatory=false`;
    const { mods } = read('META-INF/mods.toml', source);
    expect(mods.map((mod) => [mod.id, mod.dependencies.length])).toEqual([
      ['a', 0],
      ['b', 1],
    ]);
    expect(mods[1]?.dependencies[0]?.relation).toBe('optional');
  });
});

describe('hostile files', () => {
  it('keys that name parts of every JavaScript object are plain data', () => {
    const source = `{ "schemaVersion": 1, "id": "a", "__proto__": { "name": "polluted" },
      "constructor": { "prototype": { "polluted": 1 } },
      "depends": { "__proto__": "1", "constructor": "2", "toString": "3" } }`;
    const mod = readOne('fabric.mod.json', source);
    expect(mod.name).toBeNull();
    expect(mod.dependencies.map((d) => d.id)).toEqual(['__proto__', 'constructor', 'toString']);

    const toml = `[[mods]]\nmodId="__proto__"\n[[dependencies.__proto__]]\nmodId="x"\n[__proto__]\npolluted=1\n[constructor.prototype]\npolluted=1`;
    expect(readOne('META-INF/mods.toml', toml).dependencies).toHaveLength(1);

    const yaml = `name: a\n__proto__:\n  polluted: 1\ndependencies:\n  __proto__:\n    __proto__:\n      polluted: 1\n`;
    expect(readOne('paper-plugin.yml', yaml).dependencies).toMatchObject([{ id: '__proto__' }]);

    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(read('mcmod.info', '[{}]').error).toMatch(/does not describe/);
  });

  it('a repeated key counts as the loaders count it', () => {
    expect(readOne('velocity-plugin.json', '{ "id": "a", "id": "b" }').id).toBe('b');
    expect(readOne('plugin.yml', 'name: a\nname: b\n').name).toBe('b');
    // duplicate tables are invalid TOML, keep what came before
    const { mods, error } = read('META-INF/mods.toml', '[[mods]]\nmodId="a"\nmodId="b"\n');
    expect(mods[0]?.id).toBe('a');
    expect(error).toBe('Line 3: "modId" appears twice.');
  });

  it('invalid UTF-8 and a byte order mark', () => {
    const bytes = Uint8Array.of(0xef, 0xbb, 0xbf, ...ascii('name: a'), 0xff, 0xc3, 0x28);
    expect(readDescriptor('plugin.yml', 'bukkit', bytes).mods[0]?.name).toBe('a\ufffd\ufffd(');
  });

  it('values of the wrong type are left out', () => {
    const source = `{ "schemaVersion": 1, "id": "a", "name": {}, "version": [], "authors": 5,
      "entrypoints": ["x"], "depends": "y", "breaks": { "b": { "c": [] } } }`;
    expect(readOne('fabric.mod.json', source)).toMatchObject({
      name: null,
      version: null,
      authors: ['5'],
      entrypoints: [],
      dependencies: [{ relation: 'breaks', id: 'b', versions: null }],
    });
    for (const source of ['[]', '"x"', 'null', '7', '{"id":[]}', '']) {
      expect(read('fabric.mod.json', source).mods, source).toEqual([]);
      expect(read('fabric.mod.json', source).error, source).not.toBeNull();
    }
  });

  it('long texts and lists are cut, and the result says so', () => {
    const depends = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`m${i}`, '*']));
    const source = JSON.stringify({ schemaVersion: 1, id: 'a', name: 'n'.repeat(1e5), depends });
    const { mods, shortened } = read('fabric.mod.json', source);
    expect(shortened).toBe(true);
    expect(mods[0]?.name).toHaveLength(301);
    expect(mods[0]?.dependencies).toHaveLength(100);
  });

  const half = 500_000;
  it.each([
    ['json', 'fabric.mod.json', '['.repeat(2 * half)],
    ['json objects', 'quilt.mod.json', '{"a":'.repeat(half / 2)],
    ['json escaped quotes', 'fabric.mod.json', `"${'\\"'.repeat(half)}`],
    ['json comments', 'fabric.mod.json', '/*'.repeat(half)],
    ['json quotes', 'mcmod.info', `x${'"'.repeat(2 * half)}`],
    ['toml arrays', 'META-INF/mods.toml', `a=${'['.repeat(2 * half)}`],
    ['toml tables', 'META-INF/mods.toml', `a=${'{a='.repeat(half / 2)}`],
    ['toml key', 'META-INF/mods.toml', `[${'a.'.repeat(half)}a]`],
    ['toml escapes', 'META-INF/mods.toml', `a="""${'\\ '.repeat(half)}"""`],
    ['toml spaces', 'META-INF/mods.toml', `a="""${'\\          '.repeat(half / 6)}"""`],
    [
      'toml equal ids',
      'META-INF/mods.toml',
      '[[mods]]\nmodId="a"\n[[dependencies.a]]\nmodId="b"\n'.repeat(half / 25),
    ],
    ['yaml quotes', 'plugin.yml', `name: ${'x"'.repeat(half)}`],
    ['yaml open quotes', 'plugin.yml', `name: ${'"a, '.repeat(half / 2)}`],
    ['yaml colons', 'plugin.yml', `name${': '.repeat(half)}\u2028`],
    ['yaml list', 'plugin.yml', `depend: [${'a,'.repeat(half)}`],
    ['yaml quoted list', 'plugin.yml', `depend: [${'"a",'.repeat(half / 2)}]`],
    ['yaml lines', 'plugin.yml', `name: "${'\n a'.repeat(half / 2)}`],
    ['yaml blank lines', 'plugin.yml', `name: |${'\n'.repeat(half)}`],
    [
      'yaml depth',
      'paper-plugin.yml',
      `dependencies:\n${Array.from({ length: 1300 }, (_, i) => `${' '.repeat(i + 1)}a:`).join('\n')}`,
    ],
  ])('a megabyte of %s takes well under a second', (_, path, source) => {
    const start = performance.now();
    read(path, source);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

it('reads what a modpack for Modrinth says about itself', () => {
  const index = {
    ...{ formatVersion: 1, game: 'minecraft', versionId: '1.2', name: 'Pack', files: [] },
    dependencies: { minecraft: '1.21.1', 'fabric-loader': '0.16.0' },
  };
  expect(readOne('modrinth.index.json', JSON.stringify(index))).toMatchObject({
    ...{ name: 'Pack', version: '1.2', id: null },
    dependencies: [
      { relation: 'needs', id: 'minecraft', versions: '1.21.1' },
      { relation: 'needs', id: 'fabric-loader', versions: '0.16.0' },
    ],
  });
});
