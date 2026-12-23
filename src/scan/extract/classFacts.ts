import { readRecipe } from '../bytecode/concat';
import {
  canDecode,
  isDecoder,
  isFollowedField,
  usesCipher,
  type ClassContext,
  type Shared,
} from '../bytecode/decoders';
import {
  foldStatics,
  foldTexts,
  keyClass,
  type FieldWrite,
  type FoldedText,
  type Lookup,
  type StepBudget,
} from '../bytecode/fold';
import { op, u1, u2, walkCode } from '../bytecode/instructions';
import { NumberArray, ValueArray, type Hiding, type Value } from '../bytecode/values';
import type { Code } from '../classfile/attributes';
import type { ClassFile, Member } from '../classfile/classFile';
import type { Constant, ConstantPool, MemberReference } from '../classfile/constantPool';
import { hexText, hiddenText, isBase64Decoder, withoutInvisible } from './base64';

export interface Place {
  // name and descriptor, null if no instruction uses it
  method: string | null;
  // as in `javap -c`
  offset: number | null;
}

export interface Reference extends MemberReference, Place {}

export interface Text extends Place {
  value: string;
  // null: not hidden
  hiding: Hiding | null;
  from?: string;
  // `com/example/A.name`
  field?: string;
}

/** keyword, so no member can have this name */
export const classLiteral = 'class';

/** The rules work on this, not on the class file. */
export interface ClassFacts {
  references: Reference[];
  texts: Text[];
  natives: string[];
  // where the step limit was hit
  stopped: Place[];
  damaged: Place[];
  // more uses than we keep
  incomplete: boolean;
  lookups: (Text & Pick<Lookup, 'isClass'>)[];
  keys: Reference[];
  // methods that decide what an `invokedynamic` calls
  bootstraps: Reference[];
  writes: FieldWrite[];
  // see sharedValues.ts
  wanted: Set<string>;
  hides: boolean;
  // null if the class has no decoders
  decoders: ClassContext | null;
}

// javac's own, Groovy and Scala
const ordinaryBootstrap =
  /^(?:java\/lang\/(?:invoke|runtime)|org\/codehaus\/groovy\/vmplugin|scala\/runtime)\//;
const accNative = 0x0100;
const maxUses = 200_000;
const stepsPerMethod = 10_000;

export function readClassFacts(classFile: ClassFile, budget: StepBudget): ClassFacts {
  const reader = new FactReader(classFile, budget);
  reader.prepareDecoders(classFile);
  for (const { name, descriptor, flags, attributes } of classFile.methods) {
    const method = name + descriptor;
    if (flags & accNative) reader.facts.natives.push(method);
    for (const attribute of attributes) {
      if (attribute.kind === 'Code') reader.readCode(attribute, method);
      else if (attribute.kind === 'malformed' && attribute.name === 'Code') {
        reader.facts.damaged.push({ method, offset: null });
      }
    }
  }
  reader.addUnusedTexts();
  return reader.facts;
}

/** Second pass once all classes are known. Only returns texts the first pass didn't find. */
export function readSharedFacts(
  classFile: ClassFile,
  budget: StepBudget,
  shared: Shared,
  isKnown: (wanted: string, decrypts: boolean) => boolean,
): ClassFacts {
  const reader = new FactReader(classFile, budget);
  reader.prepareDecoders(classFile);
  const methods: { code: Code; method: string; wanted: Set<string> }[] = [];
  for (const { name, descriptor, attributes } of classFile.methods) {
    for (const code of attributes) {
      if (code.kind !== 'Code') continue;
      reader.facts.wanted = new Set();
      const method = name + descriptor;
      reader.noteUses(code, method);
      methods.push({ code, method, wanted: reader.facts.wanted });
    }
  }
  reader.facts.texts = [];
  for (const { code, method, wanted } of methods) {
    const decrypts = reader.facts.hides || [...wanted].some((key) => key.includes('('));
    if ([...wanted].some((key) => isKnown(key, decrypts))) reader.readShared(code, method, shared);
  }
  return reader.facts;
}

class FactReader {
  readonly facts: ClassFacts = {
    ...{ references: [], texts: [], stopped: [], damaged: [], incomplete: false },
    ...{
      lookups: [],
      keys: [],
      bootstraps: [],
      writes: [],
      wanted: new Set(),
      hides: false,
      decoders: null,
      natives: [],
    },
  };
  readonly #pool: ConstantPool;
  readonly #budget: StepBudget;
  #context: ClassContext;
  readonly #literals = new Set<string>();
  readonly #usedTexts = new Set<number>();
  readonly #settings = new Map<number, MemberReference>();
  readonly #members = new Map<number, MemberReference | null>();

  constructor({ name, pool, attributes }: ClassFile, budget: StepBudget) {
    this.#pool = pool;
    this.#budget = budget;
    this.#context = {
      ...{ name, pool, decoders: new Map(), statics: new Map(), ciphers: new Set() },
      bootstraps: attributes.flatMap((attribute) =>
        attribute.kind === 'BootstrapMethods' ? attribute.methods : [],
      ),
    };
    for (const [, constant] of pool.entries()) {
      if (constant.tag === 'String') this.#literals.add(pool.utf8(constant.value));
    }
  }

  // has to run first, any method can call a decoder
  prepareDecoders({ methods, fields }: ClassFile): void {
    const decoders = new Map<string, Code>();
    const ciphers = new Set<string>();
    let initialiser: Code | null = null;
    for (const method of methods) {
      for (const attribute of method.attributes) {
        if (attribute.kind !== 'Code') continue;
        if (method.name === '<clinit>') initialiser = attribute;
        else if (isDecoder(method, attribute, this.#pool)) {
          // copy, a view would keep the whole class file in memory
          decoders.set(method.name + method.descriptor, {
            ...attribute,
            code: attribute.code.slice(),
          });
        }
        if (usesCipher(method, attribute, this.#pool)) ciphers.add(method.name + method.descriptor);
      }
    }
    this.#readConstants(fields);
    this.#context = { ...this.#context, ciphers };
    if (decoders.size === 0) return;
    this.#context = { ...this.#context, decoders };
    const constant = new Set(fields.filter(isConstant).map(({ name }) => name));
    // twice: a table may be decrypted by a method that needs the key
    for (let round = 0; initialiser && round < 2; round++) {
      const assigned = foldStatics(initialiser, this.#context, this.#budget);
      const statics = new Map([...assigned].filter(([name]) => constant.has(name)).map(share));
      this.#context = { ...this.#context, statics };
      const values = [...statics.values()];
      if (values.every((value) => value === undefined) || !values.includes(undefined)) break;
    }
    this.facts.decoders = this.#context;
  }

  // `static final String X = "..."`, no instruction sets these
  #readConstants(fields: readonly Member[]): void {
    for (const { name, attributes } of fields) {
      for (const attribute of attributes) {
        const constant =
          attribute.kind === 'ConstantValue' ? this.#pool.at(attribute.constant) : undefined;
        if (constant?.tag !== 'String') continue;
        const value = this.#pool.utf8(constant.value);
        this.facts.writes.push({ owner: this.#context.name, name, value });
      }
    }
  }

  readCode(code: Code, method: string): void {
    const builds = this.noteUses(code, method);
    if (builds > 0) this.#fold(code, method, builds === 2);
  }

  noteUses(code: Code, method: string): Building {
    this.#settings.clear();
    let missing: number | null = null;
    let builds = 0 as Building;
    const end = walkCode(code.code, (offset, opcode) => {
      const index = constantIndex(code.code, offset, opcode);
      if (index === null) return;
      const constant = this.#pool.at(index);
      if (!constant) missing ??= offset;
      else if (constant.tag === 'Class')
        this.#addLiteral(constant.name, opcode, { method, offset });
      else {
        const building =
          this.#use(index, constant, { method, offset }) || this.#useField(index, opcode, offset);
        if (building > builds) builds = building;
      }
    });
    if (end !== null || missing !== null) {
      this.facts.damaged.push({ method, offset: end ?? missing });
    }
    this.facts.hides ||= builds === 2;
    return builds;
  }

  addUnusedTexts(): void {
    for (const [index, constant] of this.#pool.entries()) {
      if (constant.tag === 'String' && !this.#usedTexts.has(index)) {
        this.#addText(constant.value, { method: null, offset: null });
      }
    }
  }

  #useField(index: number, opcode: number, offset: number): Building {
    if (opcode !== op.getstatic && opcode !== op.putstatic) return 0;
    const field = this.#members.get(index);
    if (!field || !isFollowedField(field.descriptor)) return 0;
    if (opcode === op.putstatic) {
      this.#settings.set(offset, field);
      return 1;
    }
    const isOwn = field.owner === this.#context.name;
    if (isOwn && this.#context.statics.get(field.name) !== undefined) return 0;
    this.facts.wanted.add(fieldKey(field.owner, field.name));
    return 0;
  }

  #use(index: number, constant: Constant, place: Place): Building {
    switch (constant.tag) {
      case 'String':
        this.#usedTexts.add(index);
        this.#addText(constant.value, place);
        return 0;
      case 'MethodHandle':
        return this.#addReference(constant.reference, place);
      case 'Dynamic':
      case 'InvokeDynamic': {
        const bootstrap = this.#context.bootstraps[constant.bootstrap];
        // lambda body or concat texts are bootstrap arguments
        for (const argument of bootstrap ? [bootstrap.handle, ...bootstrap.arguments] : []) {
          const value = this.#pool.at(argument);
          if (value?.tag === 'String' || value?.tag === 'MethodHandle') {
            this.#use(argument, value, place);
          }
        }
        const handle = this.#pool.at(bootstrap?.handle ?? 0);
        const chooser = handle?.tag === 'MethodHandle' && this.#pool.member(handle.reference);
        if (chooser && !ordinaryBootstrap.test(chooser.owner) && !this.#isFull()) {
          this.facts.bootstraps.push({ ...chooser, ...place });
        }
        return readRecipe(this.#pool, bootstrap) ? 1 : 0;
      }
      case 'Fieldref':
      case 'Methodref':
      case 'InterfaceMethodref':
        return this.#addReference(index, place);
      default:
        return 0;
    }
  }

  // `A.class`; `new` and casts are covered by the call that follows
  #addLiteral(index: number, opcode: number, place: Place): void {
    const owner = this.#pool.utf8(index);
    if ((opcode !== op.ldc && opcode !== op.ldcW) || owner.startsWith('[') || this.#isFull())
      return;
    this.facts.references.push({ owner, name: classLiteral, descriptor: '', ...place });
  }

  #isFull(): boolean {
    const full = this.facts.references.length + this.facts.texts.length >= maxUses;
    this.facts.incomplete ||= full;
    return full;
  }

  #addReference(index: number, place: Place): Building {
    let member = this.#members.get(index);
    if (member === undefined) {
      member = this.#pool.member(index);
      this.#members.set(index, member);
    }
    if (!member || this.#isFull()) return 0;
    this.facts.references.push({ ...member, ...place });
    const { owner, name, descriptor } = member;
    if (canDecode(descriptor) && !owner.startsWith('java/')) {
      if (this.#context.decoders.has(name + descriptor) && owner === this.#context.name) return 2;
      this.facts.wanted.add(`${owner}.${name}${descriptor}`);
      return 1;
    }
    return buildingOf(member);
  }

  #addText(index: number, place: Place): void {
    if (this.#isFull()) return;
    const value = this.#pool.utf8(index);
    this.facts.texts.push({ value, hiding: null, ...place });
    const forms = { base64: hiddenText, hex: hexText, invisible: withoutInvisible };
    for (const [hiding, read] of Object.entries(forms) as [keyof typeof forms, typeof hexText][]) {
      const hidden = read(value);
      if (hidden !== null) this.facts.texts.push({ value: hidden, hiding, from: value, ...place });
    }
  }

  #fold(code: Code, method: string, hides: boolean): void {
    const folded = this.#follow(code);
    if (folded.stopped && hides) this.facts.stopped.push({ method, offset: null });
    this.#addWrites(folded.writes);
    this.#addFolded(folded, method);
    this.#addKeys(code, folded.keys, method);
  }

  #addKeys({ code }: Code, keys: Iterable<number>, method: string): void {
    for (const offset of keys) {
      const member = this.#members.get(u2(code, offset + 1));
      if (member && !this.#isFull()) this.facts.keys.push({ ...member, method, offset });
    }
  }

  // unknown ones too, or a field set twice would look constant
  #addWrites(followed: ReadonlyMap<number, FieldWrite>): void {
    for (const write of followed.values()) this.facts.writes.push(write);
    for (const [at, { owner, name }] of this.#settings) {
      if (!followed.has(at)) this.facts.writes.push({ owner, name, value: undefined });
    }
  }

  #follow(code: Code, context = this.#context) {
    const limit = Math.min(this.#budget.steps, stepsPerMethod + code.code.length);
    const folded = foldTexts(code, context, limit, this.#budget);
    this.#budget.steps = Math.max(0, this.#budget.steps - folded.steps);
    return folded;
  }

  #addFolded({ texts, lookups }: { texts: FoldedText[]; lookups: Lookup[] }, method: string): void {
    for (const lookup of lookups) {
      this.facts.lookups.push({ ...asText(lookup, method), isClass: lookup.isClass });
    }
    for (const folded of texts) {
      if (this.#isFull()) return;
      const { at, text } = folded;
      if (!isReadable(text) || (this.#literals.has(text) && folded.field === undefined)) continue;
      this.facts.texts.push(asText(folded, method));
      const hidden = hiddenText(text);
      if (hidden !== null) {
        const place = { method, offset: at };
        this.facts.texts.push({ value: hidden, hiding: 'base64', from: text, ...place });
      }
    }
  }

  readShared(code: Code, method: string, shared: Shared): void {
    const key = ({ at, text }: FoldedText) => `${at} ${text}`;
    const before = this.#follow(code);
    const known = new Set([...before.texts, ...before.lookups].map(key));
    const after = this.#follow(code, { ...this.#context, shared });
    for (const write of after.writes.values()) this.facts.writes.push(write);
    if (after.stopped && !before.stopped) this.facts.stopped.push({ method, offset: null });
    const isNew = (folded: FoldedText) => !known.has(key(folded));
    const [texts, lookups] = [after.texts.filter(isNew), after.lookups.filter(isNew)];
    this.#addFolded({ texts, lookups }, method);
    this.#addKeys(code, new Set([...after.keys].filter((at) => !before.keys.has(at))), method);
  }
}

function asText({ at, text, hiding, from, field }: FoldedText, method: string): Text {
  return {
    ...{ value: text, hiding, method, offset: at },
    ...(from !== undefined && { from }),
    ...(field !== undefined && { field }),
  };
}

export const fieldKey = (owner: string, name: string) => `${owner}.${name}`;

const isConstant = ({ flags }: Member) => (flags & accStaticFinal) === accStaticFinal;
const accStaticFinal = 0x0018;

// every method of the class sees this array
function share([name, value]: [string, Value]): [string, Value] {
  if (value instanceof NumberArray || value instanceof ValueArray) value.shared = true;
  return [name, value];
}

export const isReadable = (text: string) => text !== '' && !/[^\P{Cc}\t\n\r]|\uFFFD/u.test(text);

// 1: puts texts together, 2: in a way that hides them
type Building = 0 | 1 | 2;

function buildingOf({ owner, name, descriptor }: MemberReference): Building {
  switch (owner) {
    case 'java/lang/String':
      if (/^\(\[[BC]/.test(descriptor)) return 2;
      return name === 'concat' || name === 'replace' ? 1 : 0;
    case 'java/lang/StringBuilder':
    case 'java/lang/StringBuffer':
      if (name === 'reverse') return 2;
      return name === 'append' ? 1 : 0;
    case keyClass:
      return 1;
    default:
      return isBase64Decoder(owner) && name.startsWith('decode') ? 2 : 0;
  }
}

function constantIndex(code: Uint8Array, at: number, opcode: number): number | null {
  if (opcode === op.ldc) return u1(code, at + 1);
  const isMember = opcode >= op.getstatic && opcode <= op.invokedynamic;
  const isLoad = opcode === op.ldcW || opcode === op.ldc2W;
  return isMember || isLoad || classInstructions.includes(opcode) ? u2(code, at + 1) : null;
}

// new, anewarray, checkcast, instanceof, multianewarray
const classInstructions = [op.new, 0xbd, 0xc0, 0xc1, 0xc5];
