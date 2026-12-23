import { emptyTable, type Parsed } from './values';

// Just the parts of TOML 1.0 that mods.toml files use (https://toml.io/en/v1.0.0). Numbers, booleans
// and dates stay text. Stops at the first error and keeps what came before.

const maxDepth = 32;

class TomlError extends Error {}

type Table = Record<string, unknown>;

const isTable = (value: unknown): value is Table =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function parseToml(source: string): Parsed {
  const reader = new TomlReader(source.replace(/\r\n?/g, '\n'));
  try {
    reader.read();
    return { value: reader.root, error: null };
  } catch (error) {
    if (!(error instanceof TomlError)) throw error;
    return { value: reader.root, error: `Line ${reader.line}: ${error.message}` };
  }
}

class TomlReader {
  readonly root: Table = emptyTable();
  readonly #source: string;
  #at = 0;

  constructor(source: string) {
    this.#source = source;
  }

  get line(): number {
    return this.#source.slice(0, this.#at).split('\n').length;
  }

  read(): void {
    let table = this.root;
    for (this.#skipBlank(); this.#at < this.#source.length; this.#skipBlank()) {
      if (this.#take('[[')) table = this.#header(']]');
      else if (this.#take('[')) table = this.#header(']');
      else this.#keyValue(table, 0);
      this.#match(/[ \t]*(?:#[^\n]*)?/y);
      if (this.#at < this.#source.length && !this.#take('\n')) {
        throw new TomlError('there is text after the value.');
      }
    }
  }

  #header(close: ']' | ']]'): Table {
    const path = this.#key();
    if (!this.#take(close)) throw new TomlError(`"${close}" is missing.`);
    const last = path.pop() ?? '';
    const parent = this.#descend(this.root, path);
    if (close === ']') return this.#descend(parent, [last]);
    const tables = (parent[last] ??= []);
    if (!Array.isArray(tables)) throw new TomlError(`"${last}" is not a list.`);
    const table = emptyTable();
    tables.push(table);
    return table;
  }

  // a list stands for its last table
  #descend(from: Table, path: string[]): Table {
    let table = from;
    for (const key of path) {
      const next = (table[key] ??= emptyTable());
      const inner: unknown = Array.isArray(next) ? next.at(-1) : next;
      if (!isTable(inner)) throw new TomlError(`"${key}" is not a table.`);
      table = inner;
    }
    return table;
  }

  #keyValue(table: Table, depth: number): void {
    const path = this.#key();
    if (!this.#take('=')) throw new TomlError('"key = value" was expected.');
    const last = path.pop() ?? '';
    const target = this.#descend(table, path);
    if (last in target) throw new TomlError(`"${last}" appears twice.`);
    this.#skipSpace();
    target[last] = this.#value(depth);
  }

  #key(): string[] {
    const path: string[] = [];
    do {
      this.#skipSpace();
      const quote = this.#source[this.#at];
      if (quote === '"' || quote === "'") path.push(this.#string(quote));
      else {
        const bare = this.#match(/[^\s=.,#"'[\]{}]+/y);
        if (!bare) throw new TomlError('a key was expected.');
        path.push(bare);
      }
      this.#skipSpace();
    } while (this.#take('.'));
    return path;
  }

  #value(depth: number): unknown {
    if (depth > maxDepth) throw new TomlError('the value is nested too deeply.');
    const start = this.#source[this.#at];
    if (start === '"' || start === "'") {
      const long = start.repeat(3);
      return this.#source.startsWith(long, this.#at) ? this.#longString(long) : this.#string(start);
    }
    if (this.#take('[')) return this.#array(depth);
    if (this.#take('{')) return this.#inlineTable(depth);
    const bare = this.#match(/[^\n,\]}#]+/y).trim();
    if (!bare) throw new TomlError('a value was expected.');
    return bare;
  }

  #array(depth: number): unknown[] {
    const items: unknown[] = [];
    for (;;) {
      this.#skipBlank();
      if (this.#take(']')) return items;
      items.push(this.#value(depth + 1));
      this.#skipBlank();
      if (!this.#take(',') && this.#source[this.#at] !== ']') {
        throw new TomlError('"," or "]" was expected.');
      }
    }
  }

  #inlineTable(depth: number): Table {
    const table = emptyTable();
    for (;;) {
      this.#skipBlank();
      if (this.#take('}')) return table;
      this.#keyValue(table, depth + 1);
      this.#skipBlank();
      if (!this.#take(',') && this.#source[this.#at] !== '}') {
        throw new TomlError('"," or "}" was expected.');
      }
    }
  }

  #string(quote: string): string {
    const start = this.#at + 1;
    const end = this.#closing(quote, start);
    const body = this.#source.slice(start, end);
    if (body.includes('\n')) throw new TomlError('a string does not end on its line.');
    this.#at = end + 1;
    return quote === '"' ? unescape(body) : body;
  }

  #longString(quote: string): string {
    const start = this.#at + 3;
    let end = this.#closing(quote, start);
    // up to two quotes can come right before the closing three
    for (let extra = 0; extra < 2 && this.#source[end + 3] === quote[0]; extra++) end += 1;
    const body = this.#source.slice(start, end).replace(/^\n/, '');
    this.#at = end + 3;
    return quote === '"""' ? unescape(body) : body;
  }

  #closing(quote: string, from: number): number {
    const escapes = quote[0] === '"';
    for (let i = from; i < this.#source.length; i++) {
      if (escapes && this.#source[i] === '\\') i++;
      else if (this.#source.startsWith(quote, i)) return i;
      else if (quote.length === 1 && this.#source[i] === '\n') break;
    }
    throw new TomlError('a string does not end.');
  }

  #skipSpace(): void {
    this.#match(/[ \t]*/y);
  }

  #skipBlank(): void {
    while (this.#match(/\s+|#[^\n]*/y));
  }

  #take(token: string): boolean {
    if (!this.#source.startsWith(token, this.#at)) return false;
    this.#at += token.length;
    return true;
  }

  #match(pattern: RegExp): string {
    pattern.lastIndex = this.#at;
    const found = pattern.exec(this.#source)?.[0] ?? '';
    this.#at += found.length;
    return found;
  }
}

const escapes: Record<string, string> = {
  b: '\b',
  t: '\t',
  n: '\n',
  f: '\f',
  r: '\r',
  '"': '"',
  '\\': '\\',
};

function unescape(body: string): string {
  return body.replace(
    /\\(?:u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|[ \t]*\n\s*|([^]))/g,
    (_, short?: string, long?: string, char?: string) => {
      const hex = short ?? long;
      if (hex) {
        const code = parseInt(hex, 16);
        if (code > 0x10ffff) throw new TomlError('a string has an unknown character code.');
        return String.fromCodePoint(code);
      }
      // line continuation
      if (char === undefined) return '';
      const value = Object.hasOwn(escapes, char) ? escapes[char] : undefined;
      if (value === undefined) throw new TomlError('a string has an unknown escape.');
      return value;
    },
  );
}
