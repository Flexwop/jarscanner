/** caught in parseClass */
export class MalformedClass extends Error {}

// Cap for all tables of one class. A 16 MB class could create millions of objects otherwise.
const maxTableItems = 1_000_000;

/** big-endian (JVMS 4) */
export class ByteReader {
  readonly #view: DataView;
  readonly #end: number;
  readonly #budget: { items: number };
  #at: number;

  constructor(bytes: Uint8Array, start = 0, end = bytes.length, budget = { items: maxTableItems }) {
    this.#view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.#at = start;
    this.#end = end;
    this.#budget = budget;
  }

  get remaining(): number {
    return this.#end - this.#at;
  }

  #take(length: number): number {
    if (length > this.remaining) {
      throw new MalformedClass(
        `${length} bytes expected at offset ${this.#at}, ${this.remaining} left`,
      );
    }
    const at = this.#at;
    this.#at += length;
    return at;
  }

  u1(): number {
    return this.#view.getUint8(this.#take(1));
  }

  u2(): number {
    return this.#view.getUint16(this.#take(2));
  }

  u4(): number {
    return this.#view.getUint32(this.#take(4));
  }

  i4(): number {
    return this.#view.getInt32(this.#take(4));
  }

  i8(): bigint {
    return this.#view.getBigInt64(this.#take(8));
  }

  f4(): number {
    return this.#view.getFloat32(this.#take(4));
  }

  f8(): number {
    return this.#view.getFloat64(this.#take(8));
  }

  // view, not a copy
  bytes(length: number): Uint8Array {
    const at = this.#take(length);
    return new Uint8Array(this.#view.buffer, this.#view.byteOffset + at, length);
  }

  section(length: number): ByteReader {
    const at = this.#take(length);
    const whole = new Uint8Array(this.#view.buffer, this.#view.byteOffset, this.#view.byteLength);
    return new ByteReader(whole, at, at + length, this.#budget);
  }

  // checks that `count` items can fit before reading them
  table<T>(count: number, minBytes: number, readItem: () => T): T[] {
    if (count * minBytes > this.remaining) {
      throw new MalformedClass(
        `a table of ${count} items at offset ${this.#at} is longer than the ${this.remaining} bytes left`,
      );
    }
    this.#budget.items -= count;
    if (this.#budget.items < 0) throw new MalformedClass('too many table items for one class');
    return Array.from({ length: count }, readItem);
  }
}
