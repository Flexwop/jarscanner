import { MalformedClass, type ByteReader } from './byteReader';
import type { ConstantPool } from './constantPool';

export interface Annotation {
  // e.g. `Ljava/lang/Deprecated;`
  type: string;
  elements: { name: string; value: ElementValue }[];
}

export type ElementValue =
  | { kind: 'constant'; tag: string; value: string | number | bigint }
  | { kind: 'enum'; type: string; name: string }
  | { kind: 'class'; descriptor: string }
  | { kind: 'annotation'; annotation: Annotation }
  | { kind: 'array'; values: ElementValue[] };

// the format has no limit, a crafted class could overflow the stack
const maxDepth = 32;

/** JVMS 4.7.16 */
export function readAnnotations(reader: ByteReader, pool: ConstantPool): Annotation[] {
  return reader.table(reader.u2(), 4, () => readAnnotation(reader, pool, 0));
}

function readAnnotation(reader: ByteReader, pool: ConstantPool, depth: number): Annotation {
  return {
    type: pool.utf8(reader.u2()),
    elements: reader.table(reader.u2(), 5, () => ({
      name: pool.utf8(reader.u2()),
      value: readElementValue(reader, pool, depth + 1),
    })),
  };
}

// JVMS table 4.7.16.1-A
function readElementValue(reader: ByteReader, pool: ConstantPool, depth: number): ElementValue {
  if (depth > maxDepth) throw new MalformedClass('annotation values are nested too deeply');
  const tag = String.fromCharCode(reader.u1());
  switch (tag) {
    case 'B':
    case 'C':
    case 'I':
    case 'S':
    case 'Z':
      return { kind: 'constant', tag, value: pool.get(reader.u2(), 'Integer').value };
    case 'D':
      return { kind: 'constant', tag, value: pool.get(reader.u2(), 'Double').value };
    case 'F':
      return { kind: 'constant', tag, value: pool.get(reader.u2(), 'Float').value };
    case 'J':
      return { kind: 'constant', tag, value: pool.get(reader.u2(), 'Long').value };
    case 's':
      // Utf8, not String
      return { kind: 'constant', tag, value: pool.utf8(reader.u2()) };
    case 'e':
      return { kind: 'enum', type: pool.utf8(reader.u2()), name: pool.utf8(reader.u2()) };
    case 'c':
      return { kind: 'class', descriptor: pool.utf8(reader.u2()) };
    case '@':
      return { kind: 'annotation', annotation: readAnnotation(reader, pool, depth) };
    case '[':
      return {
        kind: 'array',
        values: reader.table(reader.u2(), 3, () => readElementValue(reader, pool, depth + 1)),
      };
    default:
      throw new MalformedClass(`unknown annotation value tag ${JSON.stringify(tag)}`);
  }
}
