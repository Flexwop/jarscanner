import { isBareAddress } from '../rules/publicAddress';
import type { FoundText } from './textIndex';

const inText = /\b(?:https?|wss?|ftp|stratum\+(?:tcp|ssl|tls)):\/\/[^\s"'<>\\^`{|}]+/gi;
const punctuation = '.,;:!?)]';

// a loop, a pattern anchored at the end can take quadratic time
function trimEnd(address: string): string {
  let end = address.length;
  while (end > 0 && punctuation.includes(address.charAt(end - 1))) end -= 1;
  return address.slice(0, end);
}

function addressesIn(value: string): string[] {
  if (isBareAddress(value)) return [value];
  const found = (value.match(inText) ?? []).map(trimEnd);
  return found.filter((address) => !address.endsWith('//'));
}

const host = (address: string) => address.slice(address.indexOf('//') + 1).toLowerCase();
const order = (a: FoundText, b: FoundText) =>
  Number(a.hiding === null) - Number(b.hiding === null) ||
  (host(a.value) < host(b.value) ? -1 : host(a.value) > host(b.value) ? 1 : 0);

/** Each address once, with its first place. Hidden ones first, then by host. */
export function collectAddresses(texts: readonly FoundText[]): FoundText[] {
  const found = new Map<string, FoundText>();
  for (const text of texts) {
    for (const value of addressesIn(text.value)) {
      const known = found.get(value);
      if (!known) {
        found.set(value, { ...text, value });
        continue;
      }
      const count = known.count + text.count;
      // the hidden place says more
      const place = known.hiding === null && text.hiding !== null ? text : known;
      found.set(value, { ...place, value, count });
    }
  }
  return [...found.values()].sort(order);
}
