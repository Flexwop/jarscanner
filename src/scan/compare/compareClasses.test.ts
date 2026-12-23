// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  attribute,
  buildClass,
  flaggedMember,
  member,
  u1,
  u2,
  u4,
  utf8,
} from '../../test/classBuilder';
import { codeClass, type CodeBuilder } from '../../test/codeBuilder';
import { concat } from '../../test/zipBuilder';
import { parseClass, type ClassFile } from '../classfile/classFile';
import { compareClasses, isRebuilt } from './compareClasses';

function parse(bytes: Uint8Array): ClassFile {
  const parsed = parseClass(bytes);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.classFile;
}
const compare = (before: Uint8Array, after: Uint8Array) =>
  compareClasses(parse(before), parse(after));
// `changed run()V at 3, before at 3`
const changes = (before: Uint8Array, after: Uint8Array) =>
  compare(before, after)?.members.map(({ change, name, descriptor, offset, offsetBefore }) =>
    offset === null
      ? `${change} ${name}${descriptor}`
      : `${change} ${name}${descriptor} at ${offset}, before at ${offsetBefore}`,
  );

type Methods = Record<string, (code: CodeBuilder) => void>;
const end = (code: CodeBuilder) => code.op(0xb1);
const say = (text: string) => (code: CodeBuilder) =>
  end(code.text(text).callStatic('A', 'print', '(Ljava/lang/String;)V'));

describe('comparing two classes', () => {
  it('sees no difference when only the order of methods and constants changed', () => {
    const methods: Methods = { 'a()V': say('one'), 'b()V': say('two'), '<clinit>()V': end };
    const turned = Object.fromEntries(Object.entries(methods).reverse());
    const [before, after] = [codeClass('A', methods), codeClass('A', turned)];
    expect(before).not.toEqual(after);
    expect(compare(before, after)).toEqual({ parts: [], members: [] });
  });

  it('takes ldc and ldc_w for the same, and jumps over them too', () => {
    const constants = [
      ...[utf8('m'), utf8('()V'), utf8('Code'), utf8('text'), concat(u1(8), u2(8))],
    ];
    const build = (...code: number[]) => {
      const body = concat(u2(9), u2(9), u4(code.length), Uint8Array.from(code), u2(0), u2(0));
      return buildClass({ constants, methods: [member(5, 6, attribute(7, body))] });
    };
    // iconst_0, ifeq to the return, ldc or ldc_w, pop, return
    const short = build(0x03, 0x99, 0, 6, 0x12, 9, 0x57, 0xb1);
    const wide = build(0x03, 0x99, 0, 7, 0x13, 0, 9, 0x57, 0xb1);
    expect(changes(short, wide)).toEqual([]);
    const elsewhere = build(0x03, 0x99, 0, 6, 0x13, 0, 9, 0x57, 0xb1);
    expect(changes(short, elsewhere)).toEqual(['changed m()V at 1, before at 1']);
  });

  it('finds a method that is added and called in the static initialiser', () => {
    const before = codeClass('A', { 'static <clinit>()V': say('hello'), 'a()V': end });
    const after = codeClass('A', {
      'static <clinit>()V': (code) => say('hello')(code.callStatic('A', 'load')),
      'a()V': end,
      'static load()V': say('http://203.0.113.7/'),
    });
    expect(changes(before, after)).toEqual([
      'changed <clinit>()V at 0, before at 0',
      'added load()V',
    ]);
    expect(changes(after, before)).toEqual([
      'changed <clinit>()V at 0, before at 0',
      'removed load()V',
    ]);
  });

  it('tells apart texts, called methods and numbers', () => {
    const call = (name: string) => (code: CodeBuilder) => end(code.callStatic('B', name));
    const number = (value: number) => (code: CodeBuilder) => end(code.int(value).op(0x57));
    const pairs: [Methods, Methods][] = [
      [{ 'a()V': say('one') }, { 'a()V': say('two') }],
      [{ 'a()V': call('x') }, { 'a()V': call('y') }],
      [{ 'a()V': number(70_000) }, { 'a()V': number(70_001) }],
      [{ 'a()V': (code) => end(code.literal('B')) }, { 'a()V': (code) => end(code.literal('C')) }],
      [
        { 'a()V': (code) => end(code.concat('a\u0001', '(I)V')) },
        { 'a()V': (code) => end(code.concat('b\u0001', '(I)V')) },
      ],
    ];
    for (const [before, after] of pairs) {
      expect(changes(codeClass('A', before), codeClass('A', after))).toEqual([
        'changed a()V at 0, before at 0',
      ]);
    }
  });

  describe('with lambdas, which the compiler numbers', () => {
    const lambda = (number: number) => (code: CodeBuilder) =>
      end(code.lambda('A', `lambda$a$${number}`, '()V').op(0x57));

    it('only names the one that is new when all others got another number', () => {
      const before = codeClass('A', {
        'a()V': lambda(0),
        'b()V': lambda(1),
        'static lambda$a$0()V': say('one'),
        'static lambda$a$1()V': say('two'),
      });
      const after = codeClass('A', {
        'a()V': lambda(1),
        'b()V': lambda(2),
        'static lambda$a$0()V': say('new'),
        'static lambda$a$1()V': say('one'),
        'static lambda$a$2()V': say('two'),
      });
      expect(changes(before, after)).toEqual(['added lambda$a$0()V']);
    });

    it('sees that two methods have exchanged their lambdas', () => {
      const lambdas = { 'static lambda$a$0()V': say('one'), 'static lambda$a$1()V': say('two') };
      const before = codeClass('A', { 'a()V': lambda(0), 'b()V': lambda(1), ...lambdas });
      const after = codeClass('A', { 'a()V': lambda(1), 'b()V': lambda(0), ...lambdas });
      expect(changes(before, after)).toHaveLength(2);
    });

    it('says which one changed', () => {
      const before = codeClass('A', { 'a()V': lambda(0), 'static lambda$a$0()V': say('one') });
      const after = codeClass('A', { 'a()V': lambda(0), 'static lambda$a$0()V': say('two') });
      expect(changes(before, after)).toEqual(['changed lambda$a$0()V at 0, before at 0']);
    });
  });

  it('names what is declared differently', () => {
    const plain = codeClass('A', { 'a()V': end }, { constants: { x: 'I' } });
    expect(
      changes(plain, codeClass('A', { 'private a()V': end }, { constants: { x: 'I' } })),
    ).toEqual(['declared a()V']);
    expect(changes(plain, codeClass('A', { 'a()V': end }, { constants: { y: 'I' } }))).toEqual([
      'added yI',
      'removed xI',
    ]);
    const other = codeClass(
      'A',
      { 'a()V': end },
      { parent: 'B', interfaces: ['C'], annotation: 'LD;' },
    );
    expect(compare(codeClass('A', { 'a()V': end }), other)?.parts).toEqual([
      ...['parent', 'interfaces', 'annotations'],
    ]);
  });

  it('counts another version of Java as built again', () => {
    const difference = compare(buildClass({ major: 52 }), buildClass({ major: 65 }));
    expect(difference).toEqual({ parts: ['version'], members: [] });
    expect(difference && isRebuilt(difference)).toBe(true);
  });

  it('does not claim that classes are the same if a part does not parse', () => {
    const odd = (text: number) =>
      buildClass({ constants: [utf8('SourceFile')], attributes: [attribute(5, u1(text))] });
    expect(compare(odd(1), odd(2))).toBeNull();
  });

  it('gives up on constants that contain themselves', () => {
    // a dynamic constant that refers to itself
    const constants = [
      ...[utf8('m'), utf8('()V'), utf8('Code'), utf8('BootstrapMethods')],
      ...[concat(u1(12), u2(5), u2(6)), concat(u1(10), u2(2), u2(9))],
      ...[concat(u1(15), u1(6), u2(10)), concat(u1(17), u2(0), u2(9))],
    ];
    const build = (flags: number) => {
      const code = Uint8Array.of(0x12, 12, 0x57, 0xb1);
      const body = concat(u2(9), u2(9), u4(code.length), code, u2(0), u2(0));
      return buildClass({
        constants,
        methods: [flaggedMember(flags, 5, 6, attribute(7, body))],
        attributes: [attribute(8, concat(u2(1), u2(11), u2(1), u2(12)))],
      });
    };
    expect(compare(build(0), build(1))).toBeNull();
  });
});
