import { expect, it } from 'vitest';
import type { DeclaredMod, Descriptor } from '../../../scan/metadata/descriptor';
import { declaredNames } from './declaredNames';

const mod = (id: string | null, name: string | null): DeclaredMod => ({
  ...{ id, name, version: null, description: null },
  ...{ authors: [], entrypoints: [], dependencies: [] },
});
const file = (...mods: DeclaredMod[]): Descriptor => ({
  ...{ format: 'fabric', path: 'fabric.mod.json', mods, error: null, shortened: false },
});

it.each<[string | null, string | null, string[]]>([
  ['sodium', 'Sodium', ['sodium']],
  ['voicechat', 'Simple Voice Chat', ['voicechat', 'simple-voice-chat']],
  ['xaerominimap', "Xaero's Minimap", ['xaerominimap', 'xaeros-minimap']],
  ['cloth_config', null, ['cloth_config', 'cloth-config']],
  [null, 'LuckPerms', ['luckperms']],
  [null, null, []],
  ['ab', '  ', []],
  // "create" alone would be another mod
  [null, '机械 Create', []],
  [null, 'a'.repeat(65), []],
  ['../user', '"],x', ['user']],
])('%j and %j', (id, name, expected) => {
  expect(declaredNames([file(mod(id, name))])).toEqual(expected);
});

it('takes each name once and no more than three', () => {
  const same = file(mod('one', 'One'));
  expect(declaredNames([same, same])).toEqual(['one']);
  const many = file(mod('one', 'Two'), mod('three', 'Four'));
  expect(declaredNames([many])).toEqual(['one', 'two', 'three']);
  expect(declaredNames([])).toEqual([]);
});
