import { attribute, buildClass, flaggedMember, u1, u2, u4, utf8 } from './classBuilder';
import { concat } from './zipBuilder';

type Body = (code: CodeBuilder) => void;

class Pool {
  readonly constants: Uint8Array[] = [];
  readonly #indexes = new Map<string, number>();

  #add(constant: Uint8Array): number {
    const key = constant.join();
    const index = this.#indexes.get(key) ?? this.constants.push(constant) + 4;
    this.#indexes.set(key, index);
    return index;
  }

  utf8 = (text: string) => this.#add(utf8(text));
  className = (name: string) => this.#add(concat(u1(7), u2(this.utf8(name))));
  text = (text: string) => this.#add(concat(u1(8), u2(this.utf8(text))));
  int = (value: number) => this.#add(concat(u1(3), u4(value)));
  #nameAndType = (name: string, descriptor: string) =>
    this.#add(concat(u1(12), u2(this.utf8(name)), u2(this.utf8(descriptor))));
  member = (owner: string, name: string, descriptor: string) =>
    this.#add(concat(u1(10), u2(this.className(owner)), u2(this.#nameAndType(name, descriptor))));
  field = (owner: string, name: string, descriptor: string) =>
    this.#add(concat(u1(9), u2(this.className(owner)), u2(this.#nameAndType(name, descriptor))));
  handle = (owner: string, name: string, descriptor: string) =>
    this.#add(concat(u1(15), u1(6), u2(this.member(owner, name, descriptor))));
  dynamic = (bootstrap: number, name: string, descriptor: string) =>
    this.#add(concat(u1(18), u2(bootstrap), u2(this.#nameAndType(name, descriptor))));
}

/** only read by the scanner, never run */
export class CodeBuilder {
  readonly bytes: number[] = [];
  readonly handlers: Uint8Array[] = [];
  readonly #pool: Pool;
  readonly bootstraps: Uint8Array[];

  constructor(pool: Pool, bootstraps: Uint8Array[]) {
    this.#pool = pool;
    this.bootstraps = bootstraps;
  }

  op(...bytes: number[]): this {
    for (const byte of bytes) this.bytes.push(byte & 0xff);
    return this;
  }
  #indexed(opcode: number, index: number): this {
    return this.op(opcode, index >> 8, index);
  }
  /** an entry of the exception table, null catches everything */
  catching(start: number, end: number, at: number, type: string | null): this {
    const index = type === null ? 0 : this.#pool.className(type);
    this.handlers.push(concat(...[start, end, at, index].map(u2)));
    return this;
  }
  /** ldc_w */
  text(text: string): this {
    return this.#indexed(0x13, this.#pool.text(text));
  }
  int(value: number): this {
    if (value >= -128 && value < 128) return this.op(0x10, value);
    if (value >= -32768 && value < 32768) return this.op(0x11, value >> 8, value);
    return this.#indexed(0x13, this.#pool.int(value));
  }
  /** new, dup */
  create(owner: string): this {
    return this.#indexed(0xbb, this.#pool.className(owner)).op(0x59);
  }
  construct(owner: string, descriptor: string): this {
    return this.#indexed(0xb7, this.#pool.member(owner, '<init>', descriptor));
  }
  call(owner: string, name: string, descriptor = '()V'): this {
    return this.#indexed(0xb6, this.#pool.member(owner, name, descriptor));
  }
  callStatic(owner: string, name: string, descriptor = '()V'): this {
    return this.#indexed(0xb8, this.#pool.member(owner, name, descriptor));
  }
  getStatic(owner: string, name: string, descriptor: string): this {
    return this.#indexed(0xb2, this.#pool.field(owner, name, descriptor));
  }
  putStatic(owner: string, name: string, descriptor: string): this {
    return this.#indexed(0xb3, this.#pool.field(owner, name, descriptor));
  }
  getField(owner: string, name: string, descriptor: string): this {
    return this.#indexed(0xb4, this.#pool.field(owner, name, descriptor));
  }
  putField(owner: string, name: string, descriptor: string): this {
    return this.#indexed(0xb5, this.#pool.field(owner, name, descriptor));
  }
  /** `Name.class` */
  literal(owner: string): this {
    return this.#indexed(0x13, this.#pool.className(owner));
  }
  // `"a" + b` since Java 9
  concat(recipe: string, descriptor: string, ...constants: string[]): this {
    const factory = 'java/lang/invoke/StringConcatFactory';
    const args = [recipe, ...constants].map((text) => u2(this.#pool.text(text)));
    const handle = this.#pool.handle(factory, 'makeConcatWithConstants', '()V');
    this.bootstraps.push(concat(u2(handle), u2(args.length), ...args));
    const name = 'makeConcatWithConstants';
    const index = this.#pool.dynamic(this.bootstraps.length - 1, name, descriptor);
    return this.#indexed(0xba, index).op(0, 0);
  }
  lambda(owner: string, name: string, descriptor: string, made = '()Ljava/lang/Runnable;'): this {
    const factory = 'java/lang/invoke/LambdaMetafactory';
    const argument = this.#pool.handle(owner, name, descriptor);
    this.bootstraps.push(
      // the types around it don't matter
      concat(
        u2(this.#pool.handle(factory, 'metafactory', '()V')),
        u2(3),
        ...[argument, argument, argument].map(u2),
      ),
    );
    const index = this.#pool.dynamic(this.bootstraps.length - 1, 'run', made);
    return this.#indexed(0xba, index).op(0, 0);
  }
  // `owner.name` decides what it calls
  dynamic(owner: string, name: string): this {
    this.bootstraps.push(concat(u2(this.#pool.handle(owner, name, '()V')), u2(0)));
    const index = this.#pool.dynamic(this.bootstraps.length - 1, 'run', '()V');
    return this.#indexed(0xba, index).op(0, 0);
  }
  /** `new byte[] {...}` or `new char[] {...}` */
  array(values: number[], type: 'byte' | 'char' = 'byte'): this {
    this.int(values.length).op(0xbc, type === 'byte' ? 8 : 5);
    values.forEach((value, index) => {
      this.op(0x59)
        .int(index)
        .int(value)
        .op(type === 'byte' ? 0x54 : 0x55);
    });
    return this;
  }
  // `new String[] {...}`
  table(values: string[], item: (value: string) => void = (value) => void this.text(value)): this {
    this.int(values.length).#indexed(0xbd, this.#pool.className('java/lang/String'));
    values.forEach((value, index) => {
      this.op(0x59).int(index);
      item(value);
      this.op(0x53);
    });
    return this;
  }
  // `new String(new byte[] {...})`, like fractureiser
  hiddenText(text: string): this {
    return this.create('java/lang/String')
      .array([...text].map((char) => char.charCodeAt(0)))
      .construct('java/lang/String', '([B)V');
  }
}

interface ClassOptions {
  annotation?: string;
  parent?: string;
  interfaces?: string[];
  // name to descriptor, all `static final`
  constants?: Record<string, string>;
}

const flags: Record<string, number> = {
  ...{ private: 0x0002, static: 0x0008, native: 0x0100 },
  // and synthetic
  bridge: 0x1040,
};

/** methods as `name(descriptor)`, with one of `flags` in front if needed */
export function codeClass(
  name: string,
  methods: Record<string, Body>,
  options: ClassOptions = {},
): Uint8Array<ArrayBuffer> {
  const pool = new Pool();
  const bootstraps: Uint8Array[] = [];
  const members = Object.entries(methods).map(([declaration, body]) => {
    const words = declaration.split(' ');
    const method = words.at(-1) ?? '';
    const access = words.reduce((sum, word) => sum + (flags[word] ?? 0), 0);
    const split = method.indexOf('(');
    const names = [pool.utf8(method.slice(0, split)), pool.utf8(method.slice(split))] as const;
    if (words.includes('native')) return flaggedMember(access, ...names);
    const code = new CodeBuilder(pool, bootstraps);
    body(code);
    const bytes = Uint8Array.from(code.bytes);
    return flaggedMember(
      ...([access, ...names] as const),
      attribute(
        pool.utf8('Code'),
        concat(
          ...[u2(20), u2(20), u4(bytes.length), bytes],
          ...[u2(code.handlers.length), ...code.handlers, u2(0)],
        ),
      ),
    );
  });
  const { annotation, parent, interfaces = [], constants = {} } = options;
  const fields = Object.entries(constants).map(([field, descriptor]) =>
    flaggedMember(0x0018, pool.utf8(field), pool.utf8(descriptor)),
  );
  const attributes: Uint8Array[] = [];
  if (bootstraps.length > 0) {
    attributes.push(
      attribute(pool.utf8('BootstrapMethods'), concat(u2(bootstraps.length), ...bootstraps)),
    );
  }
  if (annotation !== undefined) {
    attributes.push(
      attribute(
        pool.utf8('RuntimeVisibleAnnotations'),
        concat(u2(1), u2(pool.utf8(annotation)), u2(0)),
      ),
    );
  }
  const thisIndex = pool.className(name);
  const superIndex = parent === undefined ? undefined : pool.className(parent);
  return buildClass({
    ...{ fields, methods: members, attributes, thisIndex },
    ...(superIndex !== undefined && { superIndex }),
    interfaces: interfaces.map(pool.className),
    constants: pool.constants,
  });
}
