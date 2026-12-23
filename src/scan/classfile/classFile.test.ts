// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { attribute, buildClass, member, u1, u2, u4, utf8 } from '../../test/classBuilder';
import { concat } from '../../test/zipBuilder';
import { parseClass } from './classFile';
import { decodeModifiedUtf8 } from './modifiedUtf8';

function parse(bytes: Uint8Array) {
  const result = parseClass(bytes);
  if (!result.ok) throw new Error(result.message);
  return result.classFile;
}

function errorOf(bytes: Uint8Array): string {
  const result = parseClass(bytes);
  return result.ok ? 'parsed' : result.message;
}

describe('decodeModifiedUtf8', () => {
  const decode = (...bytes: number[]) => decodeModifiedUtf8(Uint8Array.from(bytes));

  it('decodes one, two and three byte forms, NUL and surrogate pairs', () => {
    expect(decode(0x41, 0xc3, 0xa9, 0xe2, 0x82, 0xac)).toEqual({ text: 'Aé€', valid: true });
    expect(decode(0xc0, 0x80)).toEqual({ text: '\0', valid: true });
    expect(decode(0xed, 0xa0, 0xbd, 0xed, 0xb8, 0x80)).toEqual({ text: '😀', valid: true });
  });

  it('marks bytes the format forbids', () => {
    expect(decode(0x41, 0x00)).toEqual({ text: 'A\uFFFD', valid: false });
    expect(decode(0xf0, 0x9f, 0x98, 0x80).valid).toBe(false);
    expect(decode(0xe2, 0x82)).toEqual({ text: '\uFFFD\uFFFD', valid: false });
    expect(decode(0xc3, 0x41)).toEqual({ text: '\uFFFDA', valid: false });
  });

  it('decodes the longest possible constant', () => {
    expect(decodeModifiedUtf8(new Uint8Array(65535).fill(0x61)).text).toBe('a'.repeat(65535));
  });
});

describe('constant pool', () => {
  it('reads every tag', () => {
    const constants = [
      utf8('x'), // 5
      concat(u1(3), u4(-7)), // 6 Integer
      concat(u1(4), u4(0x3fc00000)), // 7 Float 1.5
      concat(u1(5), u4(-1), u4(-2)), // 8 Long, takes 9 too
      concat(u1(6), u4(0x3ff80000), u4(0)), // 10 Double 1.5, takes 11 too
      concat(u1(8), u2(5)), // 12 String
      concat(u1(12), u2(5), u2(5)), // 13 NameAndType
      concat(u1(9), u2(2), u2(13)), // 14 Fieldref
      concat(u1(10), u2(2), u2(13)), // 15 Methodref
      concat(u1(11), u2(2), u2(13)), // 16 InterfaceMethodref
      concat(u1(15), u1(6), u2(16)), // 17 MethodHandle
      concat(u1(16), u2(5)), // 18 MethodType
      concat(u1(17), u2(0), u2(13)), // 19 Dynamic
      concat(u1(18), u2(0), u2(13)), // 20 InvokeDynamic
      concat(u1(19), u2(5)), // 21 Module
      concat(u1(20), u2(5)), // 22 Package
    ];
    const { pool } = parse(buildClass({ major: 55, constants, poolCount: 23 }));
    expect([...pool.entries()].slice(4)).toEqual([
      [5, { tag: 'Utf8', value: 'x', valid: true }],
      [6, { tag: 'Integer', value: -7 }],
      [7, { tag: 'Float', value: 1.5 }],
      [8, { tag: 'Long', value: -2n }],
      [10, { tag: 'Double', value: 1.5 }],
      [12, { tag: 'String', value: 5 }],
      [13, { tag: 'NameAndType', name: 5, descriptor: 5 }],
      [14, { tag: 'Fieldref', owner: 2, nameAndType: 13 }],
      [15, { tag: 'Methodref', owner: 2, nameAndType: 13 }],
      [16, { tag: 'InterfaceMethodref', owner: 2, nameAndType: 13 }],
      [17, { tag: 'MethodHandle', kind: 6, reference: 16 }],
      [18, { tag: 'MethodType', descriptor: 5 }],
      [19, { tag: 'Dynamic', bootstrap: 0, nameAndType: 13 }],
      [20, { tag: 'InvokeDynamic', bootstrap: 0, nameAndType: 13 }],
      [21, { tag: 'Module', name: 5 }],
      [22, { tag: 'Package', name: 5 }],
    ]);
  });

  it('rejects unknown tags, wrong references and bad handle kinds', () => {
    const withConstant = (constant: Uint8Array) => errorOf(buildClass({ constants: [constant] }));
    expect(withConstant(u1(2))).toBe('unknown constant pool tag 2');
    expect(withConstant(concat(u1(7), u2(5)))).toBe('constant 5 is Class, expected Utf8');
    expect(withConstant(concat(u1(8), u2(99)))).toBe('constant 99 is missing, expected Utf8');
    expect(withConstant(concat(u1(15), u1(0), u2(1)))).toMatch(/kind 0/);
    expect(withConstant(concat(u1(15), u1(1), u2(1)))).toMatch(/expected Fieldref/);
  });

  it('rejects a Long whose second index is outside the pool', () => {
    const constants = [concat(u1(5), u4(0), u4(0))];
    expect(errorOf(buildClass({ constants }))).toMatch(/behind the end/);
    expect(errorOf(buildClass({ constants, poolCount: 7 }))).toBe('parsed');
  });
});

describe('parseClass', () => {
  it('rejects other files and wrong class indexes', () => {
    expect(errorOf(new Uint8Array(0))).toBe('4 bytes expected at offset 0, 0 left');
    expect(errorOf(Uint8Array.of(0x50, 0x4b, 3, 4))).toBe('does not start with CAFEBABE');
    expect(errorOf(buildClass({ thisIndex: 1 }))).toBe('constant 1 is Utf8, expected Class');
  });

  it('notes versions outside 45 to 70 and unusual minor versions', () => {
    const notes = (major: number, minor = 0) => parse(buildClass({ major, minor })).notes;
    for (const major of [45, 52, 70]) expect(notes(major)).toEqual([]);
    expect(notes(45, 3)).toEqual([]);
    expect(notes(70, 65535)).toEqual([]);
    for (const major of [0, 44, 71]) expect(notes(major)).toEqual(['unknown-version']);
    expect(notes(65, 1)).toEqual(['unknown-version']);
  });

  it('notes invalid text and trailing bytes but still parses', () => {
    const constants = [utf8(Uint8Array.of(0xff))];
    expect(parse(buildClass({ constants })).notes).toEqual(['invalid-utf8']);
    expect(parse(concat(buildClass(), u1(0))).notes).toEqual(['trailing-bytes']);
  });

  it('keeps unknown attributes by name and length', () => {
    const constants = [utf8('Unheard')];
    const attributes = [attribute(5, new Uint8Array(3))];
    expect(parse(buildClass({ constants, attributes })).attributes).toEqual([
      { kind: 'other', name: 'Unheard', length: 3 },
    ]);
  });

  it('does not read an attribute in a place where the JVM ignores it', () => {
    const constants = [utf8('Code')];
    const attributes = [attribute(5, u2(1))];
    const parsed = parse(buildClass({ constants, attributes }));
    expect(parsed.attributes).toEqual([{ kind: 'other', name: 'Code', length: 2 }]);
    expect(parsed.notes).toEqual([]);
  });

  it('contains a bad attribute and reads what follows it', () => {
    const constants = [utf8('SourceFile'), utf8('T.java')];
    const attributes = [attribute(5, u2(99)), attribute(5, u2(6)), attribute(5, u4(6))];
    const parsed = parse(buildClass({ constants, attributes }));
    expect(parsed.attributes.map((a) => a.kind)).toEqual(['malformed', 'SourceFile', 'malformed']);
    expect(parsed.notes).toEqual(['bad-attribute']);
  });

  it('rejects an attribute longer than the file', () => {
    const constants = [utf8('X')];
    const attributes = [concat(u2(5), u4(0xffffffff))];
    expect(errorOf(buildClass({ constants, attributes }))).toMatch(/4294967295 bytes expected/);
  });

  it('checks the code length', () => {
    const constants = [utf8('Code'), utf8('()V')];
    const code = (length: number, bytes: number) =>
      attribute(5, concat(u2(1), u2(1), u4(length), new Uint8Array(bytes), u2(0), u2(0)));
    const kindOf = (body: Uint8Array) =>
      parse(buildClass({ constants, methods: [member(6, 6, body)] })).methods[0]?.attributes[0]
        ?.kind;
    expect(kindOf(code(1, 1))).toBe('Code');
    expect(kindOf(code(0, 0))).toBe('malformed');
    expect(kindOf(code(65536, 65536))).toBe('malformed');
    expect(kindOf(code(500, 1))).toBe('malformed');
  });
});

describe('hostile tables', () => {
  it('rejects a count that cannot fit before allocating for it', () => {
    const constants = [utf8('NestMembers')];
    const attributes = [attribute(5, u2(0xffff))];
    expect(parse(buildClass({ constants, attributes })).attributes[0]).toMatchObject({
      kind: 'malformed',
      message: expect.stringContaining('a table of 65535 items'),
    });
  });

  it('limits how deep annotation arrays may nest', () => {
    const constants = [utf8('RuntimeVisibleAnnotations'), utf8('LX;')];
    const nested = (depth: number) => {
      const arrays = Array.from({ length: depth }, () => concat(u1(0x5b), u2(1)));
      const value = concat(...arrays, u1(0x5b), u2(0));
      const body = concat(u2(1), u2(6), u2(1), u2(6), value);
      return parse(buildClass({ constants, attributes: [attribute(5, body)] })).attributes[0]?.kind;
    };
    expect(nested(20)).toBe('RuntimeVisibleAnnotations');
    expect(nested(20_000)).toBe('malformed');
  });

  it('limits the table items of one class', () => {
    const constants = [utf8('NestMembers')];
    const names = concat(u2(0xffff), ...Array.from({ length: 0xffff }, () => u2(2)));
    const one = attribute(5, names);
    const attributes = Array.from({ length: 20 }, () => one);
    const parsed = parse(buildClass({ constants, attributes }));
    expect(parsed.attributes.filter((a) => a.kind === 'NestMembers')).toHaveLength(15);
    expect(parsed.notes).toEqual(['bad-attribute']);
  });
});
