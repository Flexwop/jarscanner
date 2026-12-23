// @vitest-environment node
import { expect, it } from 'vitest';
import { matchPack } from './packRules';

const index = (files: unknown) => JSON.stringify({ formatVersion: 1, name: 'P', files });

it('stands files of any shape', () => {
  const odd = [null, 1, 'x', [], {}, { path: 1 }, { path: {}, downloads: {} }, { downloads: 'a' }];
  expect(matchPack('modrinth.index.json', index(odd)).map(({ id }) => id)).toEqual(['PACK-001']);
  for (const source of ['', '{', 'null', index(null), index({ length: 1e9 }), '[]']) {
    expect(matchPack('modrinth.index.json', source)).toEqual([]);
  }
  expect(matchPack('instance.cfg', '=\n==\n\0=x\n[General')).toEqual([]);
});

it('cuts long texts and stays fast', () => {
  const start = performance.now();
  const long = 'x'.repeat(2_000_000);
  const [first] = matchPack('modrinth.index.json', index([{ path: 'a', downloads: [long] }]));
  expect(first?.evidence.found.length).toBeLessThan(400);
  const [command] = matchPack('instance.cfg', `OverrideCommands=true\nPreLaunchCommand=${long}`);
  expect(command?.evidence.found.length).toBeLessThan(400);
  matchPack('instance.cfg', '=\n'.repeat(1_000_000));
  expect(performance.now() - start).toBeLessThan(2000);
});
