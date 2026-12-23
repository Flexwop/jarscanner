// @vitest-environment node
import { expect, it } from 'vitest';
import { declaredJars, listsJars } from './nestedJars';

it.each([
  ['fabric.mod.json', '{"jars":[{"file":"a.jar"},{"file":7},{}]}', ['a.jar', '7']],
  ['quilt.mod.json', '{"quilt_loader":{"jars":["/a.jar"]}}', ['a.jar']],
  ['META-INF/jarjar/metadata.json', '{"jars":[{"path":"b.jar"}]}', ['b.jar']],
  // other loader's key, wrong shape, damaged
  ['fabric.mod.json', '{"jars":[{"path":"a.jar"}]}', []],
  ['fabric.mod.json', '{"jars":"a.jar"}', []],
  ['fabric.mod.json', '{', []],
  ['constructor', '{"jars":[{"file":"a.jar"}]}', []],
])('%s: %s', (name, source, expected) => {
  expect(declaredJars(name, source)).toEqual(expected);
});

it('knows its files by their whole name', () => {
  expect(['fabric.mod.json', 'a/fabric.mod.json', 'toString'].map(listsJars)).toEqual([
    ...[true, false, false],
  ]);
});
