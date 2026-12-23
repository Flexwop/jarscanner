import { concat } from './zipBuilder';

export const u1 = (value: number) => Uint8Array.of(value);
export const u2 = (value: number) => Uint8Array.of(value >> 8, value);
export const u4 = (value: number) => Uint8Array.of(value >>> 24, value >>> 16, value >>> 8, value);

const encoder = new TextEncoder();

/** first constants in every pool, `constants` start at 5 */
export const thisClass = 2;
export const objectClass = 4;

export function utf8(text: string | Uint8Array): Uint8Array {
  const bytes = typeof text === 'string' ? encoder.encode(text) : text;
  return concat(u1(1), u2(bytes.length), bytes);
}

export function attribute(nameIndex: number, body: Uint8Array): Uint8Array {
  return concat(u2(nameIndex), u4(body.length), body);
}

export function member(name: number, descriptor: number, ...attributes: Uint8Array[]): Uint8Array {
  return flaggedMember(0, name, descriptor, ...attributes);
}

export function flaggedMember(
  flags: number,
  name: number,
  descriptor: number,
  ...attributes: Uint8Array[]
): Uint8Array {
  return concat(u2(flags), u2(name), u2(descriptor), u2(attributes.length), ...attributes);
}

interface ClassSpec {
  major?: number;
  minor?: number;
  constants?: Uint8Array[];
  // for Long and Double, which take two indexes
  poolCount?: number;
  thisIndex?: number;
  superIndex?: number;
  interfaces?: number[];
  fields?: Uint8Array[];
  methods?: Uint8Array[];
  attributes?: Uint8Array[];
}

/** only writes bytes, nothing is ever loaded */
export function buildClass(spec: ClassSpec = {}): Uint8Array<ArrayBuffer> {
  const { constants = [], fields = [], methods = [], attributes = [] } = spec;
  return concat(
    u4(0xcafebabe),
    u2(spec.minor ?? 0),
    u2(spec.major ?? 52),
    u2(spec.poolCount ?? constants.length + 5),
    utf8('T'),
    concat(u1(7), u2(1)),
    utf8('java/lang/Object'),
    concat(u1(7), u2(3)),
    ...constants,
    u2(0x21),
    u2(spec.thisIndex ?? thisClass),
    u2(spec.superIndex ?? objectClass),
    u2(spec.interfaces?.length ?? 0),
    ...(spec.interfaces ?? []).map(u2),
    u2(fields.length),
    ...fields,
    u2(methods.length),
    ...methods,
    u2(attributes.length),
    ...attributes,
  );
}
