import { decodeBase64, isBase64Decoder } from '../extract/base64';
import {
  fromOf,
  hidingOf,
  NumberArray,
  TextObject,
  textOf,
  ValueArray,
  type Value,
} from './values';

const maxText = 100_000;

export const isBuilder = (owner: string) =>
  owner === 'java/lang/StringBuilder' || owner === 'java/lang/StringBuffer';

// Java bytes are signed. Everything beyond ASCII is read as UTF-8, whatever charset is named.
function decodeBytes(numbers: number[]): string {
  return new TextDecoder().decode(Uint8Array.from(numbers));
}

function decodeArray(array: NumberArray, type: string, from: Value, to: Value): string | null {
  const numbers = array.numbers();
  if (!numbers) return null;
  if (type.startsWith('[B')) return decodeBytes(slice(numbers, from, to));
  let text = '';
  for (const unit of slice(numbers, from, to)) text += String.fromCharCode(unit);
  return text;
}

// `offset, count` or the whole array
function slice(numbers: number[], offset: Value, count: Value): number[] {
  return typeof offset === 'number' && typeof count === 'number'
    ? numbers.slice(offset, offset + count)
    : numbers;
}

export function construct(target: TextObject, owner: string, args: Value[], types: string[]): void {
  const [first, second, third] = args;
  if (args.length === 0 || (isBuilder(owner) && types[0] === 'I')) {
    target.text = '';
  } else if (first instanceof NumberArray) {
    target.text = decodeArray(first, types[0] ?? '', second, third);
    target.hiding = first.hiding;
  } else {
    target.text = textOf(first);
    target.hiding = hidingOf(first) ?? 'pieces';
  }
  target.from = fromOf(first);
}

/** undefined: not known or not covered */
export function callTextMethod(
  owner: string,
  name: string,
  types: string[],
  receiver: Value,
  args: Value[],
): Value {
  if (isBuilder(owner)) return callBuilder(name, types, receiver, args);
  if (owner === 'java/lang/String') return callString(name, types, receiver, args);
  if (isBase64Decoder(owner)) {
    const [input] = args;
    if (!/^decode/.test(name)) return undefined;
    const encoded =
      input instanceof NumberArray ? decodeArray(input, '[B', undefined, undefined) : textOf(input);
    // the MIME decoder skips line breaks
    const bytes = encoded === null ? null : decodeBase64(encoded.replace(/[\r\n]/g, ''));
    if (!bytes || encoded === null) return undefined;
    const decoded = new NumberArray([...bytes], 'base64');
    decoded.from = encoded;
    return decoded;
  }
  return undefined;
}

function callBuilder(name: string, types: string[], receiver: Value, args: Value[]): Value {
  if (!(receiver instanceof TextObject)) return undefined;
  if (name === 'append') {
    const piece = asText(args[0], types[0] ?? '');
    const text = receiver.text === null || piece === null ? null : receiver.text + piece;
    receiver.text = args.length === 1 && text !== null && text.length <= maxText ? text : null;
    receiver.hiding = hidingOf(args[0]) ?? receiver.hiding;
    receiver.from = fromOf(args[0]) ?? receiver.from;
    return receiver;
  }
  if (name === 'reverse') {
    receiver.text = receiver.text === null ? null : [...receiver.text].reverse().join('');
    return receiver;
  }
  if (name === 'toString') return derived(receiver.text, receiver);
  if (name === 'length') return receiver.text?.length;
  if (name === 'charAt') return charAt(receiver.text, args[0]);
  // anything else may change the content
  receiver.text = null;
  return undefined;
}

function derived(text: string | null, from: Value): TextObject {
  const made = new TextObject(text, hidingOf(from) ?? 'pieces');
  made.from = fromOf(from);
  return made;
}

const charAt = (text: string | null, index: Value) =>
  text !== null && typeof index === 'number' && index >= 0 && index < text.length
    ? text.charCodeAt(index)
    : undefined;

/** null if not known */
export function asText(value: Value, type: string): string | null {
  if (typeof value !== 'number') return textOf(value);
  if (type === 'C') return String.fromCharCode(value);
  if (type === 'Z') return value === 0 ? 'false' : 'true';
  return ['B', 'S', 'I'].includes(type) ? String(value) : null;
}

function callString(name: string, types: string[], receiver: Value, args: Value[]): Value {
  const [first, second, third] = args;
  if (name === 'valueOf' || name === 'copyValueOf') {
    if (first instanceof NumberArray) {
      const made = new TextObject(decodeArray(first, '[C', second, third), first.hiding);
      made.from = first.from;
      return made;
    }
    const text = asText(first, types[0] ?? '');
    return text === null ? undefined : derived(text, first);
  }
  const text = textOf(receiver);
  if (text === null) return undefined;
  switch (name) {
    case 'length':
      return text.length;
    case 'charAt':
      return charAt(text, first);
    case 'toCharArray':
      return new NumberArray(
        Array.from({ length: text.length }, (_, i) => text.charCodeAt(i)),
        'characters',
      );
    case 'getBytes':
      return new NumberArray(
        Array.from(new TextEncoder().encode(text), (byte) => (byte << 24) >> 24),
        'characters',
      );
    case 'toString':
    case 'intern':
    case 'trim':
    case 'strip':
      return receiver;
    case 'concat': {
      const other = textOf(first);
      if (other === null || text.length + other.length > maxText) return undefined;
      return derived(text + other, hidingOf(first) === null ? receiver : first);
    }
    case 'replace': {
      const from = asText(first, types[0] ?? '');
      const to = asText(second, types[1] ?? '');
      // replacing "" could make a text of any length
      if (!from || to === null || to.length > from.length) return undefined;
      return derived(
        text.replaceAll(from, () => to),
        receiver,
      );
    }
    case 'substring': {
      const end = args.length > 1 ? second : text.length;
      if (typeof first !== 'number' || typeof end !== 'number') return undefined;
      // Java throws here
      if (first < 0 || end > text.length || first > end) return undefined;
      return derived(text.slice(first, end), receiver);
    }
    case 'split':
      return args.length === 1 ? split(text, first, receiver) : undefined;
    default:
      return undefined;
  }
}

// single literal separator only, no regex
function split(text: string, separator: Value, from: Value): Value {
  const char = /^(?:([^\\^$.|?*+()[\]{}])|\\([^\w\s]))$/.exec(textOf(separator) ?? '');
  if (!char) return undefined;
  const items = text.split(char[1] ?? char[2] ?? '');
  // Java drops trailing empty strings
  while (items.length > 1 && items.at(-1) === '') items.pop();
  return new ValueArray(items.map((item) => derived(item, from)));
}
