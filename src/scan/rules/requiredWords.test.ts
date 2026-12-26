import { expect, it } from 'vitest';
import { requiredWords } from './requiredWords';
import { textRules } from './textRules';

it.each<[RegExp, string[] | null]>([
  [/\bfodhelper(?:\.exe)?\b/i, ['fodhelper']],
  [/\bUser Data[\\/]+(?:Default|Local State)/, ['user data']],
  [/^(?:abc|Defg)$|x{2}long/, ['abc', 'defg', 'long']],
  [/a(?:bcd|efg)?h/, null],
  [/abc(?!d)ef/, ['abcef']],
  [/(?<=x)\.example\b/, ['.example']],
  [/[a-z]{5}|abcdef/, null],
  [/ab+cde/, ['cde']],
  [/(?:abc|\d+)def/, ['def']],
  [/a\$\{jndi:/, ['a${jndi:']],
])('%s', (pattern, words) => {
  expect(requiredWords(pattern)).toEqual(words);
});

it('works for nearly every rule', () => {
  const without = textRules.filter(({ pattern }) => requiredWords(pattern) === null);
  expect(without.length).toBeLessThan(textRules.length / 8);
});
