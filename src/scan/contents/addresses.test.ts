import { describe, expect, it } from 'vitest';
import { collectAddresses } from './addresses';
import type { FoundText } from './textIndex';

const text = (value: string, hiding: FoundText['hiding'] = null): FoundText => ({
  ...{ value, hiding, from: undefined, method: null, offset: null, count: 1 },
  entry: { path: 'A.class' } as FoundText['entry'],
});
const values = (...texts: FoundText[]) => collectAddresses(texts).map(({ value }) => value);

describe('the addresses of the code', () => {
  it('takes them out of longer texts, without the punctuation after them', () => {
    expect(values(text('see (https://b.example/x). Or wss://a.example:1/y,'))).toEqual([
      'wss://a.example:1/y',
      'https://b.example/x',
    ]);
  });

  it('takes a public IP address alone, not a version or a private one', () => {
    expect(values(text('203.0.113.7:8080'), text('1.20.1.3'), text('192.168.0.1'))).toEqual([
      '203.0.113.7:8080',
    ]);
  });

  it('skips a prefix without a host', () => {
    expect(values(text('https://'), text('not an address'))).toEqual([]);
  });

  it('lists each once, hidden ones first, and adds up the places', () => {
    const all = collectAddresses([
      text('https://a.example'),
      text('https://z.example'),
      text('https://z.example', 'base64'),
    ]);
    expect(all.map(({ value, hiding, count }) => [value, hiding, count])).toEqual([
      ['https://z.example', 'base64', 2],
      ['https://a.example', null, 1],
    ]);
  });
});
