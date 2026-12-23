import { crc32 } from '../scan/zip/crc32';

// computed from the data if missing
interface HeaderFields {
  name: string;
  flags: number;
  method: number;
  crc32: number;
  compressedSize: number;
  size: number;
}

export interface EntrySpec {
  name: string;
  data?: Uint8Array<ArrayBuffer>;
  // default: deflate
  stored?: boolean;
  // written as is, for damaged streams
  raw?: Uint8Array;
  // sizes after the data, with or without signature
  descriptor?: 'signed' | 'unsigned';
  // not in the central directory
  unlisted?: boolean;
  // MS-DOS, date in the upper half
  time?: number;
  zip64?: boolean;
  // make the two headers disagree
  local?: Partial<HeaderFields>;
  central?: Partial<HeaderFields & { offset: number }>;
}

export interface ZipOptions {
  prefix?: Uint8Array;
  trailing?: Uint8Array;
  comment?: Uint8Array;
  zip64End?: boolean;
  // in the end record
  count?: number;
  directorySize?: number;
  directoryOffset?: number;
}

export const ascii = (text: string) => new TextEncoder().encode(text);

/** files that signing adds, without the signature block itself */
export async function signed(entries: EntrySpec[]): Promise<EntrySpec[]> {
  const digest = async (data: Uint8Array<ArrayBuffer>) =>
    btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', data))));
  const main = 'Manifest-Version: 1.0\r\n\r\n';
  const sections = await Promise.all(
    entries.map(
      async ({ name, data = new Uint8Array(0) }) =>
        `Name: ${name}\r\nSHA-256-Digest: ${await digest(data)}\r\n\r\n`,
    ),
  );
  const manifest = ascii(main + sections.join(''));
  const parts = await Promise.all(
    entries.map(
      async ({ name }, i) =>
        `Name: ${name}\r\nSHA-256-Digest: ${await digest(ascii(sections[i] ?? ''))}\r\n\r\n`,
    ),
  );
  const file = `Signature-Version: 1.0\r\nSHA-256-Digest-Manifest: ${await digest(manifest)}\r\n\r\n`;
  return [
    { name: 'META-INF/MANIFEST.MF', data: manifest },
    { name: 'META-INF/KEY.SF', data: ascii(file + parts.join('')) },
    { name: 'META-INF/KEY.RSA', data: ascii('not checked') },
    ...entries,
  ];
}

export async function deflateRaw(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// `[value, byte count]`, little-endian
function le(...fields: [value: number, bytes: number][]): Uint8Array {
  const out: number[] = [];
  for (const [value, bytes] of fields) {
    let rest = value;
    for (let i = 0; i < bytes; i++) {
      out.push(rest % 256);
      rest = Math.floor(rest / 256);
    }
  }
  return Uint8Array.from(out);
}

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    joined.set(part, at);
    at += part.length;
  }
  return joined;
}

const inExtra = 0xffffffff;

function zip64Extra(...values: number[]): Uint8Array {
  return le([1, 2], [values.length * 8, 2], ...values.map((v): [number, number] => [v, 8]));
}

export async function buildZip(
  specs: EntrySpec[],
  options: ZipOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const spec of specs) {
    const data = spec.data ?? new Uint8Array(0);
    const body = spec.raw ?? (spec.stored ? data : await deflateRaw(data));
    const real: HeaderFields = {
      name: spec.name,
      flags: spec.descriptor ? 1 << 3 : 0,
      method: spec.stored ? 0 : 8,
      crc32: crc32(data),
      compressedSize: body.length,
      size: data.length,
    };
    const inHeader = spec.descriptor ? { ...real, crc32: 0, compressedSize: 0, size: 0 } : real;
    const local = { ...inHeader, ...spec.local };
    const central = { ...real, offset, ...spec.central };

    const localName = ascii(local.name);
    const localExtra = spec.zip64
      ? zip64Extra(local.size, local.compressedSize)
      : new Uint8Array(0);
    const sizeBytes = spec.zip64 ? 8 : 4;
    const descriptor = concat(
      spec.descriptor === 'signed' ? le([0x08074b50, 4]) : new Uint8Array(0),
      le([real.crc32, 4], [real.compressedSize, sizeBytes], [real.size, sizeBytes]),
    );
    const record = concat(
      le(
        [0x04034b50, 4],
        [20, 2],
        [local.flags, 2],
        [local.method, 2],
        [spec.time ?? 0, 4],
        [local.crc32, 4],
        [spec.zip64 ? inExtra : local.compressedSize, 4],
        [spec.zip64 ? inExtra : local.size, 4],
        [localName.length, 2],
        [localExtra.length, 2],
      ),
      localName,
      localExtra,
      body,
      spec.descriptor ? descriptor : new Uint8Array(0),
    );
    locals.push(record);
    offset += record.length;

    if (spec.unlisted) continue;
    const centralName = ascii(central.name);
    const centralExtra = spec.zip64
      ? zip64Extra(central.size, central.compressedSize, central.offset)
      : new Uint8Array(0);
    centrals.push(
      concat(
        le(
          [0x02014b50, 4],
          [20, 2],
          [20, 2],
          [central.flags, 2],
          [central.method, 2],
          [spec.time ?? 0, 4],
          [central.crc32, 4],
          [spec.zip64 ? inExtra : central.compressedSize, 4],
          [spec.zip64 ? inExtra : central.size, 4],
          [centralName.length, 2],
          [centralExtra.length, 2],
          [0, 2],
          [0, 2],
          [0, 2],
          [0, 4],
          [spec.zip64 ? inExtra : central.offset, 4],
        ),
        centralName,
        centralExtra,
      ),
    );
  }

  const directory = concat(...centrals);
  const count = options.count ?? centrals.length;
  const size = options.directorySize ?? directory.length;
  const start = options.directoryOffset ?? offset;
  const comment = options.comment ?? new Uint8Array(0);
  const zip64End = options.zip64End
    ? concat(
        le([0x06064b50, 4], [44, 8], [45, 2], [45, 2], [0, 4], [0, 4], [count, 8], [count, 8]),
        le([size, 8], [start, 8]),
        le([0x07064b50, 4], [0, 4], [(options.prefix?.length ?? 0) + offset + directory.length, 8]),
        le([1, 4]),
      )
    : new Uint8Array(0);
  const shortCount = options.zip64End ? 0xffff : count;
  return concat(
    options.prefix ?? new Uint8Array(0),
    ...locals,
    directory,
    zip64End,
    le(
      [0x06054b50, 4],
      [0, 2],
      [0, 2],
      [shortCount, 2],
      [shortCount, 2],
      [options.zip64End ? inExtra : size, 4],
      [options.zip64End ? inExtra : start, 4],
      [comment.length, 2],
    ),
    comment,
    options.trailing ?? new Uint8Array(0),
  );
}
