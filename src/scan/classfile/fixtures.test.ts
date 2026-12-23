// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Attribute } from './attributes';
import { parseClass, type ClassFile } from './classFile';
import { taggedClass } from './fixtures/annotated.fixture';
import { pointClass } from './fixtures/java17.fixture';
import { shapeClass } from './fixtures/java21.fixture';
import { helloClass } from './fixtures/java25.fixture';
import { counterClass } from './fixtures/java8.fixture';
import { moduleInfoClass } from './fixtures/module.fixture';

// expected values are from `javap -v -p`, JDK 25.0.5.1

function parse(bytes: Uint8Array): ClassFile {
  const result = parseClass(bytes);
  if (!result.ok) throw new Error(result.message);
  expect(result.classFile.notes).toEqual([]);
  return result.classFile;
}

type Attributed = Pick<ClassFile, 'attributes'>;
type OfKind<K extends string, A extends Attribute = Attribute> = A extends Attribute
  ? K extends A['kind']
    ? A
    : never
  : never;

const kinds = (item: Attributed) => item.attributes.map((a) => a.kind);

function attributeOf<K extends string>(item: Attributed, kind: K) {
  return item.attributes.find((a) => a.kind === kind) as OfKind<K>;
}

const lookup = {
  inner: 'java/lang/invoke/MethodHandles$Lookup',
  outer: 'java/lang/invoke/MethodHandles',
  name: 'Lookup',
  flags: 0x19,
};

describe('javac output', () => {
  it('Java 8: Counter', () => {
    const counter = parse(counterClass);
    expect(counter.version).toEqual({ major: 52, minor: 0 });
    expect(counter.flags).toBe(0x21);
    expect(counter.name).toBe('Counter');
    expect(counter.superName).toBe('java/lang/Object');
    expect(counter.interfaces).toEqual(['java/lang/Runnable']);
    expect(counter.pool.size).toBe(66);

    // Long and Double take two indexes, so no 25 and 34
    expect(counter.pool.get(24, 'Long').value).toBe(1099511627776n);
    expect(counter.pool.name(26)).toBe('java/lang/Runnable');
    expect(counter.pool.get(33, 'Double').value).toBe(0.5);
    expect(counter.pool.utf8(35)).toBe('Code');
    expect(() => counter.pool.get(25, 'Long')).toThrow('constant 25 is missing');
    expect(counter.pool.get(47, 'MethodHandle')).toMatchObject({ kind: 7, reference: 48 });
    expect(counter.pool.get(46, 'MethodType').descriptor).toBe(15);
    expect(counter.pool.get(7, 'InvokeDynamic')).toMatchObject({ bootstrap: 0, nameAndType: 8 });

    expect(counter.fields.map((f) => [f.flags, f.name, f.descriptor])).toEqual([
      [0x18, 'START', 'J'],
      [0x18, 'RATE', 'D'],
      [0x02, 'count', 'I'],
    ]);
    expect(counter.fields[0]?.attributes).toEqual([{ kind: 'ConstantValue', constant: 24 }]);
    expect(counter.methods.map((m) => [m.flags, m.name, m.descriptor])).toEqual([
      [0x0001, '<init>', '()V'],
      [0x0001, 'run', '()V'],
      [0x1002, 'lambda$run$0', '()J'],
    ]);

    const [constructor, run] = counter.methods;
    if (!constructor || !run) throw new Error('methods missing');
    // aload_0, invokespecial #1, return
    expect([...attributeOf(constructor, 'Code').code]).toEqual([0x2a, 0xb7, 0, 1, 0xb1]);
    const code = attributeOf(run, 'Code');
    expect([code.maxStack, code.maxLocals, code.code.length]).toEqual([2, 2, 24]);
    expect(code.handlers).toEqual([
      { start: 0, end: 14, handler: 17, catchType: 'java/lang/RuntimeException' },
    ]);
    expect(code.attributes).toMatchObject([
      { kind: 'LineNumberTable', count: 6 },
      { kind: 'other', name: 'StackMapTable' },
    ]);

    expect(kinds(counter)).toEqual([
      'SourceFile',
      'other', // Deprecated
      'RuntimeVisibleAnnotations',
      'BootstrapMethods',
      'InnerClasses',
    ]);
    expect(attributeOf(counter, 'SourceFile').value).toBe('Counter.java');
    expect(attributeOf(counter, 'RuntimeVisibleAnnotations').annotations).toEqual([
      { type: 'Ljava/lang/Deprecated;', elements: [] },
    ]);
    expect(attributeOf(counter, 'BootstrapMethods').methods).toEqual([
      { handle: 50, arguments: [46, 47, 46] },
    ]);
    expect(attributeOf(counter, 'InnerClasses').classes).toEqual([
      { inner: 'Counter$Step', outer: 'Counter', name: 'Step', flags: 0 },
      lookup,
    ]);
  });

  it('Java 17: record Point', () => {
    const point = parse(pointClass);
    expect(point.version).toEqual({ major: 61, minor: 0 });
    expect(point.flags).toBe(0x31);
    expect(point.superName).toBe('java/lang/Record');
    expect(point.methods.map((m) => m.name)).toEqual([
      '<init>',
      'toString',
      'hashCode',
      'equals',
      'x',
      'name',
    ]);
    expect(kinds(point)).toEqual(['SourceFile', 'Record', 'BootstrapMethods', 'InnerClasses']);
    expect(attributeOf(point, 'Record').components).toEqual([
      { name: 'x', descriptor: 'I', attributes: [] },
      { name: 'name', descriptor: 'Ljava/lang/String;', attributes: [] },
    ]);
    expect(attributeOf(point, 'BootstrapMethods').methods).toEqual([
      { handle: 44, arguments: [8, 40, 42, 43] },
    ]);
    const constructor = point.methods[0];
    expect(constructor && attributeOf(constructor, 'MethodParameters').parameters).toEqual([
      { name: 'x', flags: 0 },
      { name: 'name', flags: 0 },
    ]);
  });

  it('Java 21: sealed interface Shape', () => {
    const shape = parse(shapeClass);
    expect(shape.version).toEqual({ major: 65, minor: 0 });
    expect(shape.flags).toBe(0x601);
    expect(attributeOf(shape, 'NestMembers').classes).toEqual(['Shape$Square', 'Shape$Circle']);
    expect(attributeOf(shape, 'PermittedSubclasses').classes).toEqual([
      'Shape$Circle',
      'Shape$Square',
    ]);
    expect(attributeOf(shape, 'InnerClasses').classes).toEqual([
      { inner: 'Shape$Circle', outer: 'Shape', name: 'Circle', flags: 0x19 },
      { inner: 'Shape$Square', outer: 'Shape', name: 'Square', flags: 0x19 },
      lookup,
    ]);
    const area = shape.methods[0];
    if (!area) throw new Error('area missing');
    const code = attributeOf(area, 'Code');
    expect([code.maxStack, code.maxLocals, code.code.length]).toEqual([4, 5, 93]);
  });

  it('Java 25: compact source file Hello', () => {
    const hello = parse(helloClass);
    expect(hello.version).toEqual({ major: 69, minor: 0 });
    expect(hello.flags).toBe(0x30);
    expect(hello.methods.map((m) => [m.flags, m.name])).toEqual([
      [0, '<init>'],
      [0, 'main'],
    ]);
    // NUL as C0 80, the emoji as two surrogates
    expect(hello.pool.utf8(8)).toBe('h\u00e9llo \0 \u{1F600}');
  });

  it('annotation values of each shape: Tagged', () => {
    const tagged = parse(taggedClass);
    const constant = (tag: string, value: unknown) => ({ kind: 'constant', tag, value });
    expect(attributeOf(tagged, 'RuntimeVisibleAnnotations').annotations).toEqual([
      {
        type: 'LTag;',
        elements: [
          { name: 'value', value: constant('s', 'a') },
          {
            name: 'sizes',
            value: { kind: 'array', values: [constant('J', 1n), constant('J', 2n)] },
          },
          {
            name: 'kind',
            value: { kind: 'enum', type: 'Ljava/lang/annotation/ElementType;', name: 'FIELD' },
          },
          { name: 'type', value: { kind: 'class', descriptor: 'Ljava/lang/String;' } },
          {
            name: 'part',
            value: {
              kind: 'annotation',
              annotation: {
                type: 'LPart;',
                elements: [{ name: 'value', value: constant('D', 0.5) }],
              },
            },
          },
          { name: 'on', value: constant('Z', 1) },
        ],
      },
    ]);
  });

  it('module-info', () => {
    const info = parse(moduleInfoClass);
    expect(info.flags).toBe(0x8000);
    expect(info.name).toBe('module-info');
    expect(info.superName).toBeNull();
    expect(attributeOf(info, 'Module')).toEqual({
      kind: 'Module',
      name: 'demo.mod',
      flags: 0,
      version: null,
      requires: [
        { name: 'java.base', flags: 0x8000, version: '17' },
        { name: 'java.logging', flags: 0, version: '17' },
      ],
      exports: [{ package: 'demo/api', flags: 0, to: [] }],
      opens: [],
      uses: ['java/lang/Runnable'],
      provides: [],
    });
  });
});
