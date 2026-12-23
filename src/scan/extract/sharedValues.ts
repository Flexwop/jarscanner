import type { ClassContext, Shared } from '../bytecode/decoders';
import {
  isHiding,
  hidingOf,
  isKnown,
  NumberArray,
  sizeOf,
  textOf,
  ValueArray,
  type Value,
} from '../bytecode/values';
import type { FieldWrite } from '../bytecode/fold';
import { fieldKey, type ClassFacts } from './classFacts';

// kept until the scan ends, so cap it
const maxDecoders = 5000;
const maxConstants = 1_000_000;
const maxFields = 100_000;
const maxItems = 4_000_000;
const maxWanted = 1_000_000;

interface Reader<Entry> {
  entry: Entry;
  wanted: ReadonlySet<string>;
  hides: boolean;
  fills: boolean;
}

const isAddress = (text: string) => text.includes('://') || /^\d+(?:\.\d+){3}$/.test(text);

/**
 * Static fields and decoder methods used across classes. Only complete after all classes were
 * read, so classes that need them are read twice.
 */
export class SharedValues<Entry> implements Shared {
  // first class with a name wins
  readonly #decoders = new Map<string, ClassContext>();
  #constants = 0;
  // null: assigned more than once
  readonly #fields = new Map<string, Value | null>();
  #items = 0;
  readonly #readers: Reader<Entry>[] = [];
  #wanted = 0;
  incomplete = false;

  add(entry: Entry, { decoders, writes, wanted, hides }: ClassFacts): void {
    if (decoders && !this.#decoders.has(decoders.name)) {
      this.#constants += decoders.pool.size;
      if (this.#decoders.size < maxDecoders && this.#constants <= maxConstants) {
        this.#decoders.set(decoders.name, decoders);
      } else this.incomplete = true;
    }
    for (const { owner, name, value } of writes) this.#addField(fieldKey(owner, name), value);
    if (wanted.size === 0) return;
    this.#wanted += wanted.size;
    const fills = writes.some(({ value }) => !isKnown(value));
    if (this.#wanted <= maxWanted) this.#readers.push({ entry, wanted, hides, fills });
    else this.incomplete = true;
  }

  improve(writes: readonly FieldWrite[]): void {
    for (const { owner, name, value } of writes) {
      const key = fieldKey(owner, name);
      const known = this.#fields.get(key);
      if (known === null || isKnown(known) || !isKnown(value)) continue;
      this.#fields.delete(key);
      this.#addField(key, value);
    }
  }

  field(owner: string, name: string): Value {
    return this.#fields.get(fieldKey(owner, name)) ?? undefined;
  }

  decoder(owner: string, member: string) {
    const context = this.#decoders.get(owner);
    const code = context?.decoders.get(member);
    return context && code ? { code, context: { ...context, shared: this } } : null;
  }

  // `fills`: only classes that may set a field others read
  *readers(fills = false): Generator<Entry> {
    for (const { entry, wanted, hides, ...reader } of this.#readers) {
      if (fills && !reader.fills) continue;
      const keys = [...wanted];
      const decrypts = hides || keys.some((key) => this.#isDecoder(key));
      if (keys.some((key) => this.offers(key, decrypts))) yield entry;
    }
  }

  // plain texts only matter to code that decrypts
  offers(wanted: string, decrypts: boolean): boolean {
    if (this.#isDecoder(wanted)) return true;
    const value = this.#fields.get(wanted);
    if (value === undefined || value === null) return false;
    if (decrypts) return true;
    const texts = value instanceof ValueArray ? value.items : [value];
    return texts.some((text) => isHiding(hidingOf(text)) || isAddress(textOf(text) ?? ''));
  }

  #isDecoder(key: string): boolean {
    const end = key.indexOf('(');
    if (end < 0) return false;
    const start = key.lastIndexOf('.', end);
    return this.#decoders.get(key.slice(0, start))?.decoders.has(key.slice(start + 1)) ?? false;
  }

  #addField(key: string, value: Value): void {
    if (this.#fields.has(key)) {
      this.#fields.set(key, null);
      return;
    }
    if (this.#fields.size >= maxFields) {
      this.incomplete = true;
      return;
    }
    this.#items += sizeOf(value) + (textOf(value)?.length ?? 0);
    const fits = this.#items <= maxItems;
    this.incomplete ||= !fits;
    if (value instanceof NumberArray || value instanceof ValueArray) value.shared = true;
    // unknown values count as an assignment too
    this.#fields.set(key, fits ? value : undefined);
  }
}
