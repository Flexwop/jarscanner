import type { ConstantPool } from '../classfile/constantPool';

// the compiler numbers these, one more renames all after it
const numbered = /^lambda\$|\$lambda\$|^access\$\d/;

export const withoutNumbers = (name: string) =>
  numbered.test(name) ? name.replace(/\d+/g, '#') : name;

// no compiler nests constants deeper
const maxDepth = 20;

export class NotComparable extends Error {}

/** Interns content as numbers, shared by both classes. Keeps the keys short. */
export class Symbols {
  readonly #numbers = new Map<string, number>();
  readonly #loose = new Map<string, number>();

  of(key: string): number {
    const known = this.#numbers.get(key);
    if (known !== undefined) return known;
    this.#numbers.set(key, this.#numbers.size);
    return this.#numbers.size - 1;
  }

  loose(name: string): number {
    const known = this.#loose.get(name);
    if (known !== undefined) return known;
    const symbol = this.of(withoutNumbers(name));
    this.#loose.set(name, symbol);
    return symbol;
  }

  isNumbered(name: string): boolean {
    return this.loose(name) !== this.of(name);
  }

  member(name: number, descriptor: string): number {
    return this.of(`${name} ${this.of(descriptor)}`);
  }

  ofParsed(value: unknown): number {
    return this.of(
      JSON.stringify(value, (_, part: unknown) => {
        if (typeof part === 'string') return this.of(part);
        if (typeof part === 'bigint') return `${part}n`;
        return typeof part === 'number' ? numberKey(part) : part;
      }),
    );
  }
}

// 0 and -0 differ
const numberKey = (value: number) => (Object.is(value, -0) ? '-0' : String(value));

export type Rename = (name: string, descriptor: string) => number;

interface Source {
  name: string;
  pool: ConstantPool;
  bootstraps: { handle: number; arguments: number[] }[];
}

export class ConstantSymbols {
  readonly #symbols: Symbols;
  readonly #source: Source;
  readonly #rename: Rename;
  readonly #known = new Map<number, number>();
  readonly #bootstraps = new Map<number, number>();

  constructor(symbols: Symbols, source: Source, rename: Rename) {
    this.#symbols = symbols;
    this.#source = source;
    this.#rename = rename;
  }

  of(index: number, depth = 0): number {
    const known = this.#known.get(index);
    if (known !== undefined) return known;
    if (depth > maxDepth) throw new NotComparable();
    const symbol = this.#symbols.of(this.#keyOf(index, depth + 1));
    this.#known.set(index, symbol);
    return symbol;
  }

  #keyOf(index: number, depth: number): string {
    const { pool, name } = this.#source;
    const constant = pool.at(index);
    switch (constant?.tag) {
      case undefined:
        return 'missing';
      case 'Utf8':
        return `Utf8 ${constant.value}`;
      case 'Integer':
      case 'Float':
      case 'Double':
        return `${constant.tag} ${numberKey(constant.value)}`;
      case 'Long':
        return `Long ${constant.value}`;
      case 'Class':
      case 'Module':
      case 'Package':
        return `${constant.tag} ${this.of(constant.name, depth)}`;
      case 'String':
        return `String ${this.of(constant.value, depth)}`;
      case 'MethodType':
        return `MethodType ${this.of(constant.descriptor, depth)}`;
      case 'NameAndType':
        return `NameAndType ${this.of(constant.name, depth)} ${this.of(constant.descriptor, depth)}`;
      case 'MethodHandle':
        return `MethodHandle ${constant.kind} ${this.of(constant.reference, depth)}`;
      case 'Dynamic':
      case 'InvokeDynamic':
        return `${constant.tag} ${this.of(constant.nameAndType, depth)} ${this.#bootstrap(constant.bootstrap, depth)}`;
      case 'Fieldref':
      case 'Methodref':
      case 'InterfaceMethodref': {
        const owner = `${constant.tag} ${this.of(constant.owner, depth)}`;
        const member = pool.member(index);
        if (member && member.owner === name && this.#symbols.isNumbered(member.name)) {
          return `${owner} renamed ${this.#rename(member.name, member.descriptor)}`;
        }
        return `${owner} ${this.of(constant.nameAndType, depth)}`;
      }
    }
  }

  #bootstrap(number: number, depth: number): number {
    const known = this.#bootstraps.get(number);
    if (known !== undefined) return known;
    const bootstrap = this.#source.bootstraps[number];
    const parts = bootstrap ? [bootstrap.handle, ...bootstrap.arguments] : [];
    const symbol = this.#symbols.of(
      `Bootstrap ${parts.map((part) => this.of(part, depth)).join(' ')}`,
    );
    this.#bootstraps.set(number, symbol);
    return symbol;
  }
}
