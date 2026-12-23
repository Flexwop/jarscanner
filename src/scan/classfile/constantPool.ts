import { MalformedClass, type ByteReader } from './byteReader';
import { decodeModifiedUtf8 } from './modifiedUtf8';

// JVMS SE 26, table 4.4-A and 4.4.1 to 4.4.12
// https://docs.oracle.com/javase/specs/jvms/se26/html/jvms-4.html#jvms-4.4
export type Constant =
  | { tag: 'Utf8'; value: string; valid: boolean }
  | { tag: 'Integer' | 'Float' | 'Double'; value: number }
  | { tag: 'Long'; value: bigint }
  | { tag: 'Class' | 'Module' | 'Package'; name: number }
  | { tag: 'String'; value: number }
  | { tag: 'Fieldref' | 'Methodref' | 'InterfaceMethodref'; owner: number; nameAndType: number }
  | { tag: 'NameAndType'; name: number; descriptor: number }
  | { tag: 'MethodHandle'; kind: number; reference: number }
  | { tag: 'MethodType'; descriptor: number }
  | { tag: 'Dynamic' | 'InvokeDynamic'; bootstrap: number; nameAndType: number };

export interface MemberReference {
  // internal form, `java/lang/Runtime`
  owner: string;
  name: string;
  descriptor: string;
}

type Tag = Constant['tag'];
// Extract<> doesn't work, some members share a tag type
type ConstantOf<T extends Tag, C extends Constant = Constant> = C extends Constant
  ? [T & C['tag']] extends [never]
    ? never
    : C
  : never;

function readConstant(reader: ByteReader): Constant {
  const tag = reader.u1();
  switch (tag) {
    case 1:
      return { tag: 'Utf8', ...readUtf8(reader) };
    case 3:
      return { tag: 'Integer', value: reader.i4() };
    case 4:
      return { tag: 'Float', value: reader.f4() };
    case 5:
      return { tag: 'Long', value: reader.i8() };
    case 6:
      return { tag: 'Double', value: reader.f8() };
    case 7:
      return { tag: 'Class', name: reader.u2() };
    case 8:
      return { tag: 'String', value: reader.u2() };
    case 9:
      return { tag: 'Fieldref', owner: reader.u2(), nameAndType: reader.u2() };
    case 10:
      return { tag: 'Methodref', owner: reader.u2(), nameAndType: reader.u2() };
    case 11:
      return { tag: 'InterfaceMethodref', owner: reader.u2(), nameAndType: reader.u2() };
    case 12:
      return { tag: 'NameAndType', name: reader.u2(), descriptor: reader.u2() };
    case 15:
      return { tag: 'MethodHandle', kind: reader.u1(), reference: reader.u2() };
    case 16:
      return { tag: 'MethodType', descriptor: reader.u2() };
    case 17:
      return { tag: 'Dynamic', bootstrap: reader.u2(), nameAndType: reader.u2() };
    case 18:
      return { tag: 'InvokeDynamic', bootstrap: reader.u2(), nameAndType: reader.u2() };
    case 19:
      return { tag: 'Module', name: reader.u2() };
    case 20:
      return { tag: 'Package', name: reader.u2() };
    default:
      // unknown length, so nothing after it can be read
      throw new MalformedClass(`unknown constant pool tag ${tag}`);
  }
}

function readUtf8(reader: ByteReader): { value: string; valid: boolean } {
  const { text, valid } = decodeModifiedUtf8(reader.bytes(reader.u2()));
  return { value: text, valid };
}

// JVMS 4.4.8
function handleTargets(kind: number): Tag[] {
  if (kind >= 1 && kind <= 4) return ['Fieldref'];
  if (kind === 5 || kind === 8) return ['Methodref'];
  // interface methods need version 52, not checked here
  if (kind === 6 || kind === 7) return ['Methodref', 'InterfaceMethodref'];
  if (kind === 9) return ['InterfaceMethodref'];
  throw new MalformedClass(`method handle kind ${kind} is not between 1 and 9`);
}

export class ConstantPool {
  // index 0 and the second slot of Long and Double are undefined
  readonly #constants: (Constant | undefined)[] = [undefined];

  constructor(reader: ByteReader) {
    const count = reader.u2();
    while (this.#constants.length < count) {
      const constant = readConstant(reader);
      this.#constants.push(constant);
      // 8-byte constants take two indexes (JVMS 4.4.5)
      if (constant.tag === 'Long' || constant.tag === 'Double') this.#constants.push(undefined);
    }
    if (this.#constants.length > Math.max(count, 1)) {
      throw new MalformedClass('the last constant needs an index behind the end of the pool');
    }
    this.#checkReferences();
  }

  get size(): number {
    return this.#constants.length;
  }

  *entries(): Generator<[index: number, constant: Constant]> {
    for (const [index, constant] of this.#constants.entries()) {
      if (constant) yield [index, constant];
    }
  }

  get<T extends Tag>(index: number, ...tags: T[]): ConstantOf<T> {
    const constant = this.#constants[index];
    if (!constant || !(tags as Tag[]).includes(constant.tag)) {
      throw new MalformedClass(
        `constant ${index} is ${constant?.tag ?? 'missing'}, expected ${tags.join(' or ')}`,
      );
    }
    return constant as ConstantOf<T>;
  }

  // for indexes in bytecode, which aren't checked yet
  at(index: number): Constant | undefined {
    return this.#constants[index];
  }

  // `owner` is empty for invokedynamic
  member(index: number): MemberReference | null {
    const constant = this.at(index);
    switch (constant?.tag) {
      case 'Fieldref':
      case 'Methodref':
      case 'InterfaceMethodref':
        return { owner: this.name(constant.owner), ...this.#nameAndType(constant.nameAndType) };
      case 'InvokeDynamic':
      case 'Dynamic':
        return { owner: '', ...this.#nameAndType(constant.nameAndType) };
      default:
        return null;
    }
  }

  #nameAndType(index: number): { name: string; descriptor: string } {
    const { name, descriptor } = this.get(index, 'NameAndType');
    return { name: this.utf8(name), descriptor: this.utf8(descriptor) };
  }

  utf8(index: number): string {
    return this.get(index, 'Utf8').value;
  }

  name(index: number, tag: 'Class' | 'Module' | 'Package' = 'Class'): string {
    return this.utf8(this.get(index, tag).name);
  }

  // 0 means "none"
  optional<T>(index: number, read: (index: number) => T): T | null {
    return index === 0 ? null : read(index);
  }

  #checkReferences(): void {
    for (const [, constant] of this.entries()) {
      switch (constant.tag) {
        case 'Class':
        case 'Module':
        case 'Package':
          this.get(constant.name, 'Utf8');
          break;
        case 'String':
          this.get(constant.value, 'Utf8');
          break;
        case 'Fieldref':
        case 'Methodref':
        case 'InterfaceMethodref':
          this.get(constant.owner, 'Class');
          this.get(constant.nameAndType, 'NameAndType');
          break;
        case 'NameAndType':
          this.get(constant.name, 'Utf8');
          this.get(constant.descriptor, 'Utf8');
          break;
        case 'MethodHandle':
          this.get(constant.reference, ...handleTargets(constant.kind));
          break;
        case 'MethodType':
          this.get(constant.descriptor, 'Utf8');
          break;
        case 'Dynamic':
        case 'InvokeDynamic':
          this.get(constant.nameAndType, 'NameAndType');
          break;
        case 'Utf8':
        case 'Integer':
        case 'Float':
        case 'Long':
        case 'Double':
          break;
      }
    }
  }
}
