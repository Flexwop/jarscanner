import { readAnnotations, type Annotation } from './annotations';
import { MalformedClass, type ByteReader } from './byteReader';
import type { ConstantPool } from './constantPool';
import { readModule, type ModuleInfo } from './moduleInfo';

export interface Code {
  maxStack: number;
  maxLocals: number;
  // view into the class file
  code: Uint8Array;
  // null catches everything (`finally`)
  handlers: { start: number; end: number; handler: number; catchType: string | null }[];
  attributes: Attribute[];
}

export interface RecordComponent {
  name: string;
  descriptor: string;
  attributes: Attribute[];
}

export type Attribute =
  | ({ kind: 'Code' } & Code)
  | { kind: 'BootstrapMethods'; methods: { handle: number; arguments: number[] }[] }
  | {
      kind: 'RuntimeVisibleAnnotations' | 'RuntimeInvisibleAnnotations';
      annotations: Annotation[];
    }
  | {
      kind: 'InnerClasses';
      classes: { inner: string; outer: string | null; name: string | null; flags: number }[];
    }
  | { kind: 'EnclosingMethod'; owner: string; nameAndType: number }
  | { kind: 'SourceFile' | 'Signature'; value: string }
  | { kind: 'NestHost'; host: string }
  | { kind: 'NestMembers' | 'PermittedSubclasses' | 'Exceptions'; classes: string[] }
  | { kind: 'Record'; components: RecordComponent[] }
  | ({ kind: 'Module' } & ModuleInfo)
  | { kind: 'MethodParameters'; parameters: { name: string | null; flags: number }[] }
  | { kind: 'ConstantValue'; constant: number }
  | { kind: 'LineNumberTable' | 'LocalVariableTable'; count: number }
  // unknown, not needed, or ignored by the JVM in this place
  | { kind: 'other'; name: string; length: number }
  | { kind: 'malformed'; name: string; length: number; message: string };

// JVMS table 4.7-C
type Location = 'class' | 'field' | 'method' | 'code' | 'component';

interface Context {
  pool: ConstantPool;
  onMalformed: () => void;
}

/** A bad attribute doesn't stop the parse, its length says where it ends. */
export function readAttributes(
  reader: ByteReader,
  location: Location,
  context: Context,
): Attribute[] {
  return reader.table(reader.u2(), 6, () => {
    const name = context.pool.utf8(reader.u2());
    const length = reader.u4();
    const body = reader.section(length);
    try {
      const attribute = readBody(name, body, location, context);
      if (attribute.kind !== 'other' && body.remaining > 0) {
        throw new MalformedClass(`${body.remaining} bytes left over`);
      }
      return attribute;
    } catch (error) {
      if (!(error instanceof MalformedClass)) throw error;
      context.onMalformed();
      return { kind: 'malformed', name, length, message: error.message };
    }
  });
}

function readBody(
  name: string,
  reader: ByteReader,
  location: Location,
  context: Context,
): Attribute {
  const { pool } = context;
  const className = () => pool.name(reader.u2());
  const text = (index: number) => pool.utf8(index);

  switch (`${location} ${name}`) {
    case 'method Code':
      return { kind: 'Code', ...readCode(reader, context) };
    case 'method Exceptions':
      return { kind: 'Exceptions', classes: reader.table(reader.u2(), 2, className) };
    case 'method MethodParameters':
      return {
        kind: 'MethodParameters',
        parameters: reader.table(reader.u1(), 4, () => ({
          name: pool.optional(reader.u2(), text),
          flags: reader.u2(),
        })),
      };
    case 'field ConstantValue': {
      const constant = reader.u2();
      pool.get(constant, 'Integer', 'Float', 'Long', 'Double', 'String');
      return { kind: 'ConstantValue', constant };
    }
    case 'code LineNumberTable':
      return { kind: 'LineNumberTable', count: countRows(reader, 4) };
    case 'code LocalVariableTable':
      return { kind: 'LocalVariableTable', count: countRows(reader, 10) };
    case 'class BootstrapMethods':
      return {
        kind: 'BootstrapMethods',
        methods: reader.table(reader.u2(), 4, () => {
          const handle = reader.u2();
          pool.get(handle, 'MethodHandle');
          return { handle, arguments: reader.table(reader.u2(), 2, () => reader.u2()) };
        }),
      };
    case 'class InnerClasses':
      return {
        kind: 'InnerClasses',
        classes: reader.table(reader.u2(), 8, () => ({
          inner: className(),
          outer: pool.optional(reader.u2(), (index) => pool.name(index)),
          name: pool.optional(reader.u2(), text),
          flags: reader.u2(),
        })),
      };
    case 'class EnclosingMethod':
      return { kind: 'EnclosingMethod', owner: className(), nameAndType: reader.u2() };
    case 'class SourceFile':
      return { kind: 'SourceFile', value: pool.utf8(reader.u2()) };
    case 'class NestHost':
      return { kind: 'NestHost', host: className() };
    case 'class NestMembers':
      return { kind: 'NestMembers', classes: reader.table(reader.u2(), 2, className) };
    case 'class PermittedSubclasses':
      return { kind: 'PermittedSubclasses', classes: reader.table(reader.u2(), 2, className) };
    case 'class Module':
      return { kind: 'Module', ...readModule(reader, pool) };
    case 'class Record':
      return {
        kind: 'Record',
        components: reader.table(reader.u2(), 6, () => ({
          name: pool.utf8(reader.u2()),
          descriptor: pool.utf8(reader.u2()),
          attributes: readAttributes(reader, 'component', context),
        })),
      };
  }
  if (location !== 'code') {
    switch (name) {
      case 'Signature':
        return { kind: 'Signature', value: pool.utf8(reader.u2()) };
      case 'RuntimeVisibleAnnotations':
      case 'RuntimeInvisibleAnnotations':
        return { kind: name, annotations: readAnnotations(reader, pool) };
    }
  }
  return { kind: 'other', name, length: reader.remaining };
}

// JVMS 4.7.3
function readCode(reader: ByteReader, context: Context): Code {
  const maxStack = reader.u2();
  const maxLocals = reader.u2();
  const length = reader.u4();
  // u4 in the file, but must be 1 to 65535
  if (length === 0 || length > 0xffff) throw new MalformedClass(`code length ${length}`);
  return {
    maxStack,
    maxLocals,
    code: reader.bytes(length),
    handlers: reader.table(reader.u2(), 8, () => ({
      start: reader.u2(),
      end: reader.u2(),
      handler: reader.u2(),
      catchType: context.pool.optional(reader.u2(), (index) => context.pool.name(index)),
    })),
    attributes: readAttributes(reader, 'code', context),
  };
}

// only their presence matters
function countRows(reader: ByteReader, rowBytes: number): number {
  const count = reader.u2();
  reader.bytes(count * rowBytes);
  return count;
}
