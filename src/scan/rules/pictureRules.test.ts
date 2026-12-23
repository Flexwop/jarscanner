// @vitest-environment node
import { expect, it } from 'vitest';
import { u4 } from '../../test/classBuilder';
import { ascii, concat } from '../../test/zipBuilder';
import { matchPicture } from './pictureRules';

const start = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const chunk = (type: string, data: Uint8Array, length = data.length) =>
  concat(u4(length), ascii(type), data, u4(0));
const zip = concat(Uint8Array.of(0x50, 0x4b, 3, 4), new Uint8Array(2000));

it('names the place of the data', () => {
  const found = (bytes: Uint8Array) => matchPicture('a.png', bytes)[0]?.evidence.found;
  expect(found(concat(start, chunk('hIds', zip)))).toBe('data in a part named "hIds"');
  expect(found(concat(start, chunk('IEND', new Uint8Array(0)), zip))).toBe('data behind the end');
  const zlib = concat(Uint8Array.of(0x78, 0x9c), new Uint8Array(2000));
  expect(found(concat(start, chunk('\u0001"<b', zlib)))).toBe(
    'data in a part named "\\u0001\\"<b"',
  );
});

it('gives an answer in time for lengths that lie and for a million parts', () => {
  const begin = performance.now();
  for (const length of [0xffffffff, 0x7fffffff, 1, 5000]) {
    matchPicture('a.png', concat(start, chunk('hIds', zip, length)));
  }
  for (let cut = 0; cut < 60; cut++) matchPicture('a.png', concat(start, zip).slice(0, cut));
  const many = new Uint8Array(12_000_008);
  many.set(start);
  expect(matchPicture('a.png', many)).toEqual([]);
  expect(performance.now() - begin).toBeLessThan(1000);
});
