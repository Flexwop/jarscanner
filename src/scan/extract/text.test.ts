// @vitest-environment node
import { expect, it } from 'vitest';
import { ascii } from '../../test/zipBuilder';
import { decodeText, isText, readableParts } from './text';

const line = 'url = https://pastebin.com/raw/abcd1234\n';
const utf16 = (text: string) => {
  const bytes = new Uint8Array(new Uint16Array([0xfeff, ...ascii(text)]).buffer);
  return bytes;
};
const noise = Uint8Array.from({ length: 2000 }, (_, i) => Math.imul(i + 1, 2654435761) >>> 24);

it.each<[name: string, bytes: Uint8Array, expected: boolean]>([
  ['a text', ascii(line), true],
  ['nothing', new Uint8Array(), false],
  ['a control character at the start', ascii(`\u0001${line}`), true],
  ['a zero in the middle', ascii(`${line}\0${line}`), true],
  ['UTF-16 with its mark', utf16(line), true],
  ['data that looks like chance', noise, false],
  ['a few bytes', Uint8Array.of(0, 1, 2), false],
  ['a text behind many control characters', ascii('\u0001'.repeat(100) + line), false],
])('tells whether a file is a text: %s', (_, bytes, expected) => {
  expect(isText(bytes)).toBe(expected);
});

it('decodes UTF-16', () => {
  expect(decodeText(utf16(line))).toBe(line);
  expect(decodeText(ascii(line))).toBe(line);
});

it('finds what can be read in other data', () => {
  const wide = [...line].map((char) => `${char}\0`).join('');
  expect(readableParts(ascii(`\u0001\u0002short\u0003${line}\u0001${wide}`))).toBe(line + line);
  expect(readableParts(ascii('1234567\u0001'))).toBe('');
  expect(readableParts(new Uint8Array(100))).toBe('');
});
