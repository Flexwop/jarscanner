import { cutName } from '../extract/excerpt';
import type { IndexedEntry } from './jarIndex';

export class ClassNames {
  readonly #entries: readonly IndexedEntry[];
  readonly #numbers = new Map<string, number[]>();

  constructor(entries: readonly IndexedEntry[]) {
    this.#entries = entries;
    for (const [number, { isClass, entry }] of entries.entries()) {
      if (!isClass) continue;
      const name = cutName(entry.name.replace(/\.class\/?$/, ''));
      const known = this.#numbers.get(name);
      if (known) known.push(number);
      else this.#numbers.set(name, [number]);
    }
  }

  // Prefers the same archive. Copies under META-INF/versions aren't found by this name.
  find(name: string, archive: number): number | null {
    const numbers = this.#numbers.get(name) ?? [];
    return (
      numbers.find((number) => this.#entries[number]?.archive === archive) ?? numbers[0] ?? null
    );
  }
}
