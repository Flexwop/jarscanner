import { isHiding, type Hiding } from '../bytecode/values';
import { hidings } from '../findings';
import type { Text } from '../extract/classFacts';
import type { IndexedEntry } from './jarIndex';

export interface FoundText {
  value: string;
  hiding: Hiding | null;
  from: string | undefined;
  entry: IndexedEntry;
  method: string | null;
  offset: number | null;
  count: number;
}

const keyOf = (value: string, hiding: Hiding | null) =>
  hiding === null ? value : `${hiding} ${value}`;

const maxTexts = 500_000;
const maxCharacters = 50_000_000;

export class TextIndex {
  readonly #texts = new Map<string, FoundText>();
  #characters = 0;
  incomplete = false;

  add(entry: IndexedEntry, { value, hiding, from, method, offset, field }: Text): void {
    // already listed where the field is set
    if (value === '' || field !== undefined) return;
    const key = keyOf(value, hiding);
    const known = this.#texts.get(key);
    // a normal text can equal the key of a hidden one
    if (known?.value === value && known.hiding === hiding) {
      known.count += 1;
      return;
    }
    this.#characters += value.length;
    if (this.#texts.size >= maxTexts || this.#characters > maxCharacters) {
      this.incomplete = true;
      return;
    }
    this.#texts.set(key, { value, hiding, from, entry, method, offset, count: 1 });
  }

  missingFrom(other: TextIndex): FoundText[] {
    const isKnown = ({ value }: FoundText) =>
      [null, ...hidings].some((hiding) => {
        const known = other.#texts.get(keyOf(value, hiding));
        return known?.value === value && known.hiding === hiding;
      });
    return [...this.#texts.values()].filter((text) => !isKnown(text));
  }

  clear(): void {
    this.#texts.clear();
  }

  get size(): number {
    return this.#texts.size;
  }

  search(query: string, hidden: boolean): FoundText[] {
    const found: FoundText[] = [];
    for (const text of this.#texts.values()) {
      if (hidden && !isHiding(text.hiding)) continue;
      if (text.value.toLowerCase().includes(query)) found.push(text);
    }
    return found;
  }
}
