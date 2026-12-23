import { cutName } from '../extract/excerpt';
import { isBareAddress } from '../rules/publicAddress';
import type { NewAddress } from './protocol';

const url = /\b(?:https?|wss?|s?ftps?|ldaps?|rmi|tcp|udp):\/\/[^\s"'<>\\^`{|}\p{Cc}]{3,500}/giu;
const maxShown = 200;
const maxKept = 100_000;

export function addressesIn(text: string): string[] {
  if (isBareAddress(text)) return [text];
  // cut the punctuation behind a URL in prose
  return (text.match(url) ?? []).map((found) => found.replace(/[.,;:!?)\]]+$/, ''));
}

export class AddressLog {
  readonly #before = new Set<string>();
  readonly #after = new Map<string, string>();

  addBefore(text: string): void {
    for (const address of addressesIn(text)) {
      if (this.#before.size < maxKept) this.#before.add(address);
    }
  }

  addAfter(text: string, path: string): void {
    for (const address of addressesIn(text)) {
      if (this.#after.size < maxKept && !this.#after.has(address)) this.#after.set(address, path);
    }
  }

  list(): { items: NewAddress[]; total: number } {
    const added = [...this.#after].filter(([address]) => !this.#before.has(address));
    return {
      items: added.slice(0, maxShown).map(([address, path]) => {
        return { address: cutName(address), path: cutName(path) };
      }),
      total: added.length,
    };
  }
}
