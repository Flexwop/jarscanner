/** a `Name:` section, or the main attributes */
export interface Section {
  // empty for the main attributes
  name: string;
  // lower-case names
  attributes: ReadonlyMap<string, string>;
  // incl. the empty line behind it, which is signed too
  start: number;
  end: number;
}

const utf8 = new TextDecoder();

/**
 * Same format for MANIFEST.MF and .SF
 * (https://docs.oracle.com/en/java/javase/25/docs/specs/jar/jar.html#signature-file).
 * Works on bytes, as that's what is signed. One character of `source` per byte.
 */
export function readSections(bytes: Uint8Array): Section[] {
  // actually windows-1252, which only changes 0x80 to 0x9F
  const source = new TextDecoder('latin1').decode(bytes);
  const sections: Section[] = [];
  const emptyLine = /(?:^|\r\n|\r(?!\n)|\n)(?:\r\n|\r|\n)+/g;
  let start = 0;
  while (start < source.length) {
    emptyLine.lastIndex = start;
    const match = emptyLine.exec(source);
    const end = match ? match.index + match[0].length : source.length;
    const attributes = readAttributes(bytes.subarray(start, end));
    if (attributes.size > 0 || sections.length === 0) {
      sections.push({ name: attributes.get('name') ?? '', attributes, start, end });
    }
    start = end;
  }
  return sections;
}

function readAttributes(bytes: Uint8Array): Map<string, string> {
  const attributes = new Map<string, string>();
  // a line can be broken inside a character, so join before decoding
  const joined = new Uint8Array(bytes.length);
  let length = 0;
  for (let i = 0; i < bytes.length; i++) {
    const breakBytes = bytes[i] === 0x0d && bytes[i + 1] === 0x0a ? 2 : 1;
    if ((bytes[i] === 0x0d || bytes[i] === 0x0a) && bytes[i + breakBytes] === 0x20) i += breakBytes;
    else joined[length++] = bytes[i] ?? 0;
  }
  for (const line of utf8.decode(joined.subarray(0, length)).split(/[\r\n]+/)) {
    const colon = line.indexOf(': ');
    if (colon > 0) attributes.set(line.slice(0, colon).toLowerCase(), line.slice(colon + 2));
  }
  return attributes;
}
