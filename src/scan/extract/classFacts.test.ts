// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { attribute, buildClass, member, u1, u2, u4, utf8 } from '../../test/classBuilder';
import { codeClass } from '../../test/codeBuilder';
import { concat } from '../../test/zipBuilder';
import { parseClass } from '../classfile/classFile';
import { helloClass } from '../classfile/fixtures/java25.fixture';
import { hiddenText } from './base64';
import { readClassFacts } from './classFacts';

function facts(bytes: Uint8Array, steps = 1_000_000) {
  const parsed = parseClass(bytes);
  if (!parsed.ok) throw new Error(parsed.message);
  return readClassFacts(parsed.classFile, { steps });
}

describe('readClassFacts', () => {
  it('gives calls and texts of javac output with their places', () => {
    // from `javap -c`
    const hello = facts(helloClass);
    expect(hello.damaged).toEqual([]);
    expect(hello.texts).toEqual([
      { value: 'h\u00e9llo \0 \u{1F600}', hiding: null, method: 'main()V', offset: 0 },
    ]);
    expect(hello.references).toEqual([
      {
        ...{ owner: 'java/lang/Object', name: '<init>', descriptor: '()V' },
        ...{ method: '<init>()V', offset: 1 },
      },
      {
        ...{ owner: 'java/lang/IO', name: 'println', descriptor: '(Ljava/lang/Object;)V' },
        ...{ method: 'main()V', offset: 2 },
      },
    ]);
  });

  it('finds the method behind a method reference', () => {
    const { references } = facts(
      codeClass('A', {
        'a()V': (code) => code.op(0).lambda('java/lang/Runtime', 'exec', '()V').op(0xb1),
      }),
    );
    expect(references).toContainEqual({
      ...{ owner: 'java/lang/Runtime', name: 'exec', descriptor: '()V' },
      ...{ method: 'a()V', offset: 1 },
    });
  });

  it('lists texts that no instruction uses, without a place', () => {
    const bytes = buildClass({ constants: [utf8('constant'), concat(u1(8), u2(5))] });
    expect(facts(bytes).texts).toEqual([
      { value: 'constant', hiding: null, method: null, offset: null },
    ]);
  });

  it('reports methods that cannot be read and reads the others', () => {
    const { damaged, texts } = facts(
      codeClass('A', {
        'bad()V': (code) => code.op(0, 0xfe),
        'missing()V': (code) => code.op(0x13, 0xff, 0xff, 0xb1),
        'good()V': (code) => code.text('still here').op(0xb1),
      }),
    );
    expect(damaged).toEqual([
      { method: 'bad()V', offset: 1 },
      { method: 'missing()V', offset: 0 },
    ]);
    expect(texts.map(({ value }) => value)).toEqual(['still here']);
    const noCode = buildClass({
      constants: [utf8('Code'), utf8('m'), utf8('()V')],
      methods: [member(6, 7, attribute(5, u4(1)))],
    });
    expect(facts(noCode).damaged).toEqual([{ method: 'm()V', offset: null }]);
  });

  it('stops working out hidden texts when the budget of the scan is used up', () => {
    const bytes = codeClass('A', { 'a()V': (code) => code.hiddenText('example').op(0xb1) });
    expect(facts(bytes).texts).toMatchObject([{ value: 'example', hiding: 'characters' }]);
    expect(facts(bytes, 5)).toMatchObject({ texts: [], stopped: [{ method: 'a()V' }] });
  });
});

describe('hiddenText', () => {
  it('decodes up to three layers of both alphabets', () => {
    const plain = 'https://example.com/?a=1';
    expect(hiddenText(btoa(plain))).toBe(plain);
    expect(hiddenText(btoa(btoa(btoa(plain))))).toBe(plain);
    expect(hiddenText(btoa('text>>>???123456').replace(/\+/g, '-').replace(/\//g, '_'))).toBe(
      'text>>>???123456',
    );
  });

  it('leaves names, short and binary texts alone', () => {
    for (const text of ['', 'QUJD', 'java/lang/StringBuilder', 'enchantmentTarget', 'a b']) {
      expect(hiddenText(text)).toBeNull();
    }
    expect(hiddenText(btoa('\x00\xff'.repeat(20)))).toBeNull();
  });
});
