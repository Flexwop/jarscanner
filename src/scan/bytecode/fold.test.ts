// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { parseClass } from '../classfile/classFile';
import { readClassFacts } from '../extract/classFacts';
import { foldTexts } from './fold';

const text = 'java/lang/String';
const builder = 'java/lang/StringBuilder';
const chars = (value: string) => [...value].map((char) => char.charCodeAt(0));

function fold(body: (code: CodeBuilder) => void, maxSteps = 10_000) {
  const parsed = parseClass(codeClass('A', { 'run()V': body }));
  if (!parsed.ok) throw new Error(parsed.message);
  const code = parsed.classFile.methods[0]?.attributes.find(({ kind }) => kind === 'Code');
  if (code?.kind !== 'Code') throw new Error('no code');
  const { name, pool } = parsed.classFile;
  const context = {
    name,
    pool,
    bootstraps: [],
    decoders: new Map(),
    statics: new Map(),
    ciphers: new Set<string>(),
  };
  return foldTexts(code, context, maxSteps, { steps: 1_000_000 });
}
const texts = (body: (code: CodeBuilder) => void) =>
  fold(body).texts.map((folded) => [folded.text, folded.hiding]);

// `for (int i = 0; i < a.length; i++) a[i] ^= key`, array in variable 1
function xorLoop(code: CodeBuilder, key: number, type: 'byte' | 'char') {
  const [load, convert, store] = type === 'byte' ? [0x33, 0x91, 0x54] : [0x34, 0x92, 0x55];
  code.op(0x4c, 0x03, 0x3d); // astore_1, iconst_0, istore_2
  const start = code.bytes.length;
  code.op(0x1c, 0x2b, 0xbe, 0xa2, 0, 20); // iload_2, aload_1, arraylength, if_icmpge end
  code.op(0x2b, 0x1c, 0x5c, load, 0x10, key, 0x82, convert, store); // a[i] = a[i] ^ key
  code.op(0x84, 2, 1); // iinc
  code.op(0xa7, 0xff, start - code.bytes.length); // goto start
  code.op(0, 0);
}

describe('foldTexts', () => {
  it('works out arrays of bytes and characters', () => {
    expect(texts((code) => code.hiddenText('http://example.com/').op(0xb1))).toEqual([
      ['http://example.com/', 'characters'],
    ]);
    expect(
      texts((code) =>
        code
          .array(chars('Größe'), 'char')
          .callStatic(text, 'valueOf', '([C)Ljava/lang/String;')
          .op(0xb1),
      ),
    ).toEqual([['Größe', 'characters']]);
  });

  it('sees texts that are calculated and appended one character at a time', () => {
    const append = (code: CodeBuilder, type: string) =>
      code.call(builder, 'append', `(${type})Ljava/lang/StringBuilder;`);
    // `(char) (21396 ^ 21498)` or `(char) (37262 - 37161)`, with useless longs between
    const spell = (code: CodeBuilder, value: string) => {
      code.create(builder).construct(builder, '()V');
      for (const [i, char] of chars(value).entries()) {
        const key = 21396 + i * 1000;
        if (i % 2)
          code
            .int(key)
            .int(key ^ char)
            .op(0x82, 0x92);
        else
          code
            .int(key)
            .int(key - char)
            .op(0x64, 0x92);
        append(code, 'C').op(0x09, 0x0a, 0x61, 0x58); // lconst_0, lconst_1, ladd, pop2
      }
      return code.call(builder, 'toString', '()Ljava/lang/String;').op(0xb1);
    };
    expect(texts((code) => spell(code, 'eth_call')).at(-1)).toEqual(['eth_call', 'characters']);
    // known without a calculation, so not hidden
    const plain = (code: CodeBuilder) => {
      code.create(builder).construct(builder, '()V');
      for (const char of chars('a-b-c-d')) append(code.int(char), 'C');
      code.call(builder, 'toString', '()Ljava/lang/String;').op(0xb1);
    };
    expect(texts(plain).at(-1)).toEqual(['a-b-c-d', 'pieces']);
  });

  it('repeats a loop whose end is known', () => {
    const key = 0x2a;
    const hidden = chars('example.invalid').map((char) => char ^ key);
    const found = texts((code) => {
      xorLoop(code.array(hidden), key, 'byte');
      code.create(text).op(0x2b).construct(text, '([B)V').op(0xb1);
    });
    expect(found).toEqual([['example.invalid', 'characters']]);
    const fromText = texts((code) => {
      code.text(String.fromCharCode(...hidden)).call(text, 'toCharArray', '()[C');
      xorLoop(code, key, 'char');
      code.create(text).op(0x2b).construct(text, '([C)V').op(0xb1);
    });
    expect(fromText).toEqual([['example.invalid', 'characters']]);
  });

  it('decodes Base64 and turns text around', () => {
    const found = texts((code) =>
      code
        .callStatic('java/util/Base64', 'getDecoder', '()Ljava/util/Base64$Decoder;')
        .text('ZXhhbXBsZQ==')
        .call('java/util/Base64$Decoder', 'decode', '(Ljava/lang/String;)[B')
        .op(0x4c)
        .create(text)
        .op(0x2b)
        .construct(text, '([B)V')
        .create(builder)
        .text('moc.elpmaxe')
        .construct(builder, '(Ljava/lang/String;)V')
        .call(builder, 'reverse', '()Ljava/lang/StringBuilder;')
        .call(builder, 'toString', '()Ljava/lang/String;')
        .op(0xb1),
    );
    expect(found).toContainEqual(['example', 'base64']);
    expect(found).toContainEqual(['example.com', 'pieces']);
  });

  it('puts pieces together', () => {
    const append = '(Ljava/lang/String;)Ljava/lang/StringBuilder;';
    const found = texts((code) =>
      code
        .create(builder)
        .construct(builder, '()V')
        .text('https://exa')
        .call(builder, 'append', append)
        .int(7)
        .call(builder, 'append', '(I)Ljava/lang/StringBuilder;')
        .hiddenText('.com')
        .call(builder, 'append', append)
        .call(builder, 'toString', '()Ljava/lang/String;')
        .op(0xb1),
    );
    expect(found).toContainEqual(['https://exa7.com', 'characters']);
  });

  it('follows both ways of a condition it does not know', () => {
    const found = texts((code) => {
      code.op(0x1a, 0x99); // iload_0, ifeq
      const jump = code.bytes.length;
      code.op(0, 0).hiddenText('first').op(0xb1);
      const target = code.bytes.length - jump + 1;
      code.bytes[jump] = target >> 8;
      code.bytes[jump + 1] = target & 0xff;
      code.hiddenText('second').op(0xb1);
    });
    expect(found.map(([value]) => value)).toEqual(['first', 'second']);
  });

  it('does not guess when a value is not known or may have changed', () => {
    const unknownItem = (code: CodeBuilder) =>
      code
        .create(text)
        .array(chars('abcd'))
        .op(0x59, 0x05, 0x1a, 0x54) // a[2] = argument
        .construct(text, '([B)V')
        .op(0xb1);
    expect(texts(unknownItem)).toEqual([]);
    const passedOn = (code: CodeBuilder) =>
      code
        .array(chars('abcd'))
        .op(0x4c, 0x2b)
        .callStatic('Other', 'change', '([B)V')
        .create(text)
        .op(0x2b)
        .construct(text, '([B)V')
        .op(0xb1);
    expect(texts(passedOn)).toEqual([]);
  });

  it('ends at the step limit and says so', () => {
    const endless = (code: CodeBuilder) => code.op(0x03, 0x3b, 0x84, 0, 1, 0xa7, 0xff, 0xfd);
    expect(fold(endless)).toMatchObject({ texts: [], stopped: true });
    // doubling arrays: the work has to be counted too, not only the instructions
    const growing = (code: CodeBuilder) => {
      code.create(builder).text('xxxxxxxx').construct(builder, '(Ljava/lang/String;)V').op(0x4b);
      const start = code.bytes.length;
      code.op(0x2a, 0x2a).call(builder, 'toString', '()Ljava/lang/String;');
      code.call(builder, 'append', '(Ljava/lang/String;)Ljava/lang/StringBuilder;').op(0x57);
      code.op(0xa7, 0xff, start - code.bytes.length);
    };
    const before = performance.now();
    expect(fold(growing).stopped).toBe(true);
    const arrays = (code: CodeBuilder) => code.int(65_535).op(0xbc, 10, 0x57, 0xa7, 0xff, 0xfa);
    expect(fold(arrays, 1_000_000).stopped).toBe(true);
    expect(performance.now() - before).toBeLessThan(1000);
  });
});

function decode(methods: Parameters<typeof codeClass>[1], constants?: Record<string, string>) {
  const parsed = parseClass(codeClass('A', methods, constants && { constants }));
  if (!parsed.ok) throw new Error(parsed.message);
  return readClassFacts(parsed.classFile, { steps: 1_000_000 });
}
const hiddenTexts = (...args: Parameters<typeof decode>) =>
  decode(...args)
    .texts.filter(({ hiding }) => hiding !== null)
    .map(({ value, hiding, from }) => [value, hiding, from]);

describe('string concatenation with invokedynamic', () => {
  const types = '(Ljava/lang/String;I)Ljava/lang/String;';

  it('fills in arguments and constants', () => {
    const found = hiddenTexts({
      'a()V': (code) =>
        code
          .hiddenText('example')
          .int(7)
          .concat('https://\u0001.com/\u0002?\u0001', types, 'raw')
          .op(0xb1),
    });
    expect(found).toContainEqual(['https://example.com/raw?7', 'characters', undefined]);
  });

  it('gives no text when a part is not known', () => {
    const found = hiddenTexts({
      'a()V': (code) => code.op(0x2a).int(7).concat('https://\u0001/\u0001', types).op(0xb1),
    });
    expect(found).toEqual([]);
  });
});

describe('decoders', () => {
  const key = 0x2a;
  const plain = 'http://example.invalid/';
  const hidden = String.fromCharCode(...chars(plain).map((char) => char ^ key));
  const signature = '(Ljava/lang/String;)Ljava/lang/String;';
  // `char[] c = s.toCharArray(); for (...) c[i] ^= key; return new String(c);`
  const xor = (code: CodeBuilder) => {
    code.op(0x2a).call(text, 'toCharArray', '()[C');
    xorLoop(code, key, 'char');
    code.create(text).op(0x2b).construct(text, '([C)V').op(0xb0);
  };
  const caller = (code: CodeBuilder) => code.text(hidden).callStatic('A', 'd', signature).op(0xb1);

  it('follows a static method that calculates with characters', () => {
    const { texts: found } = decode({ 'a()V': caller, [`static d${signature}`]: xor });
    expect(found.find(({ hiding }) => hiding === 'method')).toEqual({
      ...{ value: plain, hiding: 'method', from: `"${hidden}"` },
      ...{ method: 'a()V', offset: 3 },
    });
  });

  it('uses the constants that the static initialiser sets', () => {
    const one = (code: CodeBuilder) => {
      code.op(0x2a, 0x03).call(text, 'charAt', '(I)C');
      code.getStatic('A', 'KEY', '[B').op(0x03, 0x33, 0x82, 0x92, 0x3c);
      code.op(0x1b).callStatic(text, 'valueOf', '(C)Ljava/lang/String;').op(0xb0);
    };
    const methods = {
      '<clinit>()V': (code: CodeBuilder) => code.array([key]).putStatic('A', 'KEY', '[B').op(0xb1),
      'a()V': (code: CodeBuilder) =>
        code
          .text(String.fromCharCode(0x71 ^ key))
          .callStatic('A', 'd', signature)
          .op(0xb1),
      [`static d${signature}`]: one,
    };
    expect(hiddenTexts(methods, { KEY: '[B' })).toContainEqual([
      ...['q', 'method', `"${String.fromCharCode(0x71 ^ key)}"`],
    ]);
    // a non-final field could be changed anywhere
    expect(hiddenTexts(methods)).toEqual([]);
  });

  it('gives nothing when the result depends on something unknown', () => {
    const asksSystem = (code: CodeBuilder) => {
      code.callStatic('java/lang/System', 'nanoTime', '()J').op(0x88, 0x99, 0, 4, 0); // ifeq
      xor(code);
    };
    const { texts: found } = decode({ 'a()V': caller, [`static d${signature}`]: asksSystem });
    expect(found.every(({ hiding }) => hiding === null)).toBe(true);
  });

  it('does not run ordinary methods from text to text', () => {
    const id = (code: CodeBuilder) => code.op(0x2a).concat('example:\u0001', signature).op(0xb0);
    const found = hiddenTexts({
      'a()V': (code) => code.text('stone').callStatic('A', 'd', signature).op(0xb1),
      [`static d${signature}`]: id,
    });
    expect(found).toEqual([]);
  });

  it('stops decoders that call each other or never end', () => {
    const again = (code: CodeBuilder) =>
      code.op(0x2a, 0x04, 0x05, 0x82, 0x92, 0x57).callStatic('A', 'd', signature).op(0xb0);
    const endless = (code: CodeBuilder) => code.op(0x04, 0x05, 0x82, 0x92, 0x57, 0xa7, 0xff, 0xfb);
    for (const body of [again, endless]) {
      const start = performance.now();
      const facts = decode({
        'a()V': (code) => {
          for (let i = 0; i < 500; i++) code.text(hidden).callStatic('A', 'd', signature).op(0x57);
          code.op(0xb1);
        },
        [`static d${signature}`]: body,
      });
      expect(facts.texts.some(({ hiding }) => hiding === 'method')).toBe(false);
      expect(performance.now() - start).toBeLessThan(1000);
    }
  });
});
