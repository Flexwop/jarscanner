import type { Code } from '../classfile/attributes';
import type { Member } from '../classfile/classFile';
import type { ConstantPool } from '../classfile/constantPool';
import { isBase64Decoder } from '../extract/base64';
import type { Bootstrap } from './concat';
import { parseDescriptor } from './descriptor';
import { op, u2, walkCode } from './instructions';
import { TextObject, ValueArray, type Value } from './values';

export interface ClassContext {
  name: string;
  pool: ConstantPool;
  bootstraps: readonly Bootstrap[];
  decoders: ReadonlyMap<string, Code>;
  statics: ReadonlyMap<string, Value>;
  ciphers: ReadonlySet<string>;
  // only set once all classes were read
  shared?: Shared;
}

export interface Shared {
  // static fields assigned once in the whole jar
  field(owner: string, name: string): Value;
  decoder(owner: string, member: string): { code: Code; context: ClassContext } | null;
}

// long, double and objects aren't followed
const decoderType =
  /^\((?:\[?Ljava\/lang\/String;|\[[BCI]|[BCISZ]){0,4}\)(?:\[?Ljava\/lang\/String;|\[[BC])$/;
export const isFollowedField = (descriptor: string) =>
  /^(?:\[?Ljava\/lang\/String;|\[{1,2}[BCI])$/.test(descriptor);
const maxLength = 4000;
const accStatic = 0x0008;

export const canDecode = (descriptor: string) => decoderType.test(descriptor);

/** Cheap filter: most text-to-text methods don't decrypt anything and running them costs time. */
export function isDecoder({ flags, descriptor }: Member, code: Code, pool: ConstantPool): boolean {
  if (!(flags & accStatic) || code.code.length > maxLength || !canDecode(descriptor)) return false;
  let calculates = false;
  let narrows = false;
  let decodes = false;
  let readsTable = false;
  walkCode(code.code, (at, opcode) => {
    calculates ||= changesNumbers(opcode);
    narrows ||= opcode === 0x91 || opcode === 0x92;
    if (opcode === op.getstatic) {
      readsTable ||= pool.member(u2(code.code, at + 1))?.descriptor.startsWith('[') ?? false;
    }
    if (opcode === op.invokevirtual) {
      const { owner = '', name = '' } = memberAt(pool, u2(code.code, at + 1));
      decodes ||= isBase64Decoder(owner) || (name === 'reverse' && owner.startsWith('java/lang/'));
    }
  });
  return decodes || (calculates && narrows) || (readsTable && descriptor.startsWith('(I)'));
}

/** javax.crypto isn't followed */
export function usesCipher({ flags, descriptor }: Member, code: Code, pool: ConstantPool): boolean {
  if (!(flags & accStatic) || code.code.length > maxLength || !canDecode(descriptor)) return false;
  let found = false;
  walkCode(code.code, (at, opcode) => {
    if (opcode !== op.invokevirtual) return;
    const { owner, name } = memberAt(pool, u2(code.code, at + 1));
    found ||= owner === 'javax/crypto/Cipher' && name === 'doFinal';
  });
  return found;
}

/** iadd, isub, ishl to iushr, iand, ior, ixor */
export const changesNumbers = (opcode: number) =>
  [0x60, 0x64, 0x78, 0x7a, 0x7c, 0x7e, 0x80, 0x82].includes(opcode);

function memberAt(pool: ConstantPool, index: number): { owner?: string; name?: string } {
  return pool.member(index) ?? {};
}

export function describeArguments(args: readonly Value[], descriptor: string): string {
  const types = parseDescriptor(descriptor)?.args ?? [];
  return args
    .map((arg, i) => {
      if (typeof arg === 'number') return String(arg);
      if (typeof arg === 'string') return `"${arg}"`;
      if (arg instanceof ValueArray) return `${arg.items.length} items`;
      if (arg instanceof TextObject) return `"${arg.text ?? ''}"`;
      const type = types[i] === '[C' ? 'characters' : types[i] === '[I' ? 'numbers' : 'bytes';
      return arg ? `${arg.items.length} ${type}` : '?';
    })
    .join(', ');
}
