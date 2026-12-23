/** plain arrays need several times the memory for millions of items */
export class IntList {
  #items = new Int32Array(1024);
  length = 0;

  push(value: number): void {
    if (this.length === this.#items.length) {
      const larger = new Int32Array(this.length * 2);
      larger.set(this.#items);
      this.#items = larger;
    }
    this.#items[this.length] = value;
    this.length += 1;
  }

  at(index: number): number {
    return this.#items[index] ?? 0;
  }
}

/** items per group, stored back to back */
export class Groups {
  readonly #starts: Int32Array;
  readonly #items: Int32Array;

  constructor(size: number, group: IntList, item: IntList) {
    this.#starts = new Int32Array(size + 1);
    for (let i = 0; i < group.length; i++) {
      const next = group.at(i) + 1;
      this.#starts[next] = (this.#starts[next] ?? 0) + 1;
    }
    for (let i = 1; i <= size; i++) {
      this.#starts[i] = (this.#starts[i] ?? 0) + (this.#starts[i - 1] ?? 0);
    }
    const next = this.#starts.slice();
    this.#items = new Int32Array(item.length);
    for (let i = 0; i < item.length; i++) {
      const at = next[group.at(i)] ?? 0;
      this.#items[at] = item.at(i);
      next[group.at(i)] = at + 1;
    }
  }

  of(group: number): Int32Array {
    return this.#items.subarray(this.#starts[group], this.#starts[group + 1]);
  }
}
