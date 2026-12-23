// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ascii,
  buildZip,
  concat,
  deflateRaw,
  type EntrySpec,
  type ZipOptions,
} from '../../test/zipBuilder';
import { defaultLimits, type Limits } from '../limits';
import { BlobReader } from './blobReader';
import { readDirectory } from './centralDirectory';
import { crc32 } from './crc32';
import { findDirectory } from './endRecord';
import { readEntryData } from './entryData';
import { locateData } from './localHeader';

const hello = ascii('hello, hello, hello, hello\n');

async function open(bytes: Uint8Array<ArrayBuffer>, limits: Limits = defaultLimits) {
  const reader = new BlobReader(new Blob([bytes]));
  const end = await findDirectory(reader);
  if (!end.ok) return { reader, kind: end.kind, entries: [] };
  const { entries, problem } = await readDirectory(reader, end.directory, limits);
  return { reader, directory: end.directory, entries, problem };
}

async function build(specs: EntrySpec[], options?: ZipOptions) {
  return open(await buildZip(specs, options));
}

async function readFirst(specs: EntrySpec[], limits: Partial<Limits> = {}, options?: ZipOptions) {
  const { reader, entries } = await build(specs, options);
  const entry = entries[0];
  if (!entry) throw new Error('no entry');
  const local = await locateData(reader, entry);
  if (!local) return { local };
  let chunks = 0;
  const total = { bytes: 0 };
  const all = { ...defaultLimits, ...limits };
  const data = await readEntryData(reader, local.start, entry, {
    limits: all,
    maxBytes: all.entryBytes,
    total,
    keep: Infinity,
    onChunk: () => chunks++,
  });
  return { local, data, total: total.bytes, chunks };
}

describe('crc32', () => {
  it('matches the published check value and continues over chunks', () => {
    // Check value of CRC-32/ISO-HDLC: https://reveng.sourceforge.io/crc-catalogue/17plus.htm
    expect(crc32(ascii('123456789'))).toBe(0xcbf43926);
    expect(crc32(ascii('6789'), crc32(ascii('12345')))).toBe(0xcbf43926);
  });
});

describe('findDirectory', () => {
  it('finds the end record with and without a comment', async () => {
    for (const comment of [undefined, ascii('built by hand'), new Uint8Array(0xffff).fill(32)]) {
      const { entries } = await build([{ name: 'a.txt', data: hello }], { comment });
      expect(entries.map((entry) => entry.name)).toEqual(['a.txt']);
    }
  });

  it('is not fooled by an end signature inside the comment', async () => {
    const comment = concat(ascii('PK\x05\x06'), new Uint8Array(40));
    const { entries } = await build([{ name: 'a.txt', data: hello }], { comment });
    expect(entries).toHaveLength(1);
  });

  it('accepts data in front of and behind the archive and reports how much', async () => {
    const { directory, reader, entries } = await build([{ name: 'a.txt', data: hello }], {
      prefix: ascii('#!/bin/sh\n'),
      trailing: new Uint8Array(50),
    });
    expect(directory).toMatchObject({ base: 10, trailing: 50 });
    const entry = entries[0];
    expect(entry && (await locateData(reader, entry))?.matches).toBe(true);
  });

  it('reads a ZIP64 end record', async () => {
    const { directory, entries } = await build([{ name: 'a.txt', data: hello }], {
      zip64End: true,
      prefix: ascii('1234'),
    });
    expect(directory?.base).toBe(4);
    expect(entries).toHaveLength(1);
  });

  it('rejects files that are not archives', async () => {
    expect((await open(new Uint8Array(0))).kind).toBe('not-a-zip');
    expect((await open(ascii('MZ this is something else entirely'))).kind).toBe('not-a-zip');
  });

  it('rejects a directory that would start before the file', async () => {
    const specs = [{ name: 'a.txt', data: hello }];
    expect((await build(specs, { directorySize: 5000 })).kind).toBe('damaged-directory');
    expect((await build(specs, { directoryOffset: 5000 })).kind).toBe('damaged-directory');
  });
});

describe('readDirectory', () => {
  it('ignores the declared entry count, as Java does', async () => {
    const specs = [{ name: 'a' }, { name: 'b' }];
    for (const count of [0, 1, 60_000]) {
      expect((await build(specs, { count })).entries).toHaveLength(2);
    }
  });

  it('keeps duplicate names and path tricks as plain data', async () => {
    const names = [
      'a.txt',
      'a.txt',
      '../../etc/passwd',
      'C:\\x',
      '/abs',
      '\u202Egpj.jar',
      '\uFEFFa',
    ];
    const { entries } = await build(names.map((name) => ({ name })));
    expect(entries.map((entry) => entry.name)).toEqual(names);
  });

  it('stops at the entry limit and at the directory size limit', async () => {
    const bytes = await buildZip([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
    const few = await open(bytes, { ...defaultLimits, entries: 2 });
    expect(few.problem).toBe('too-many-entries');
    expect(few.entries).toHaveLength(2);
    const small = await open(bytes, { ...defaultLimits, directoryBytes: 100 });
    expect(small.problem).toBe('directory-too-large');
  });

  it('keeps the entries before a damaged header', async () => {
    const bytes = await buildZip([{ name: 'a' }, { name: 'b' }]);
    // last header: 46 bytes and a one-letter name, then the end record with 22
    bytes[bytes.length - 22 - 47] = 0;
    const { entries, problem } = await open(bytes);
    expect(entries.map((entry) => entry.name)).toEqual(['a']);
    expect(problem).toBe('damaged-directory');
  });
});

describe('locateData', () => {
  it('accepts every way of writing the sizes', async () => {
    for (const zip64 of [false, true]) {
      for (const descriptor of [undefined, 'signed', 'unsigned'] as const) {
        const { local, data } = await readFirst([{ name: 'a', data: hello, zip64, descriptor }]);
        expect(local?.matches, `zip64 ${zip64}, descriptor ${descriptor}`).toBe(true);
        expect(data).toEqual({
          status: 'complete',
          bytes: hello,
          whole: true,
          matches: true,
          irregular: false,
        });
      }
    }
  });

  it('notices each field that differs from the central directory', async () => {
    const differences = [
      { name: 'b' },
      { method: 0 },
      { flags: 1 },
      { crc32: 1 },
      { size: 5 },
      { compressedSize: 5 },
    ];
    for (const local of differences) {
      const result = await readFirst([{ name: 'a', data: hello, local }]);
      expect(result.local?.matches, JSON.stringify(local)).toBe(false);
    }
  });

  it('notices a data descriptor that differs', async () => {
    const central = { crc32: 1 };
    const { local } = await readFirst([{ name: 'a', data: hello, descriptor: 'signed', central }]);
    expect(local?.matches).toBe(false);
  });

  it('rejects offsets and sizes that leave the file', async () => {
    for (const central of [{ offset: 1 }, { offset: 0xfffffff0 }, { compressedSize: 0xfffffff0 }]) {
      const { local } = await readFirst([{ name: 'a', data: hello, central }]);
      expect(local, JSON.stringify(central)).toBeNull();
    }
    const { local } = await readFirst([{ name: 'a', zip64: true, central: { offset: 2 ** 63 } }]);
    expect(local).toBeNull();
  });
});

describe('readEntryData', () => {
  it('reads stored and deflated entries larger than one piece', async () => {
    const data = Uint8Array.from({ length: 300_000 }, (_, i) => (i * i) >> 3);
    for (const stored of [true, false]) {
      const { data: result, total } = await readFirst([{ name: 'a', data, stored }]);
      expect(result).toMatchObject({ status: 'complete', matches: true });
      expect(result?.status === 'complete' && result.bytes).toEqual(data);
      expect(total).toBe(data.length);
    }
  });

  it('accepts a folder marked as deflated without data', async () => {
    const { data } = await readFirst([{ name: 'a/', raw: new Uint8Array(0) }]);
    expect(data).toMatchObject({ status: 'complete', matches: true, irregular: false });
  });

  it('reports a wrong checksum or size but still returns the data, as Java loads it', async () => {
    for (const central of [{ crc32: 1 }, { size: 3 }]) {
      const { data } = await readFirst([{ name: 'a', data: hello, central }]);
      expect(data).toMatchObject({ status: 'complete', matches: false, bytes: hello });
    }
  });

  it('reports damaged and truncated streams', async () => {
    const whole = await deflateRaw(hello);
    const damaged = [whole.subarray(0, 5), Uint8Array.of(0xff, 0xff, 0xff, 0xff)];
    for (const raw of damaged) {
      const { data } = await readFirst([{ name: 'a', data: hello, raw }]);
      expect(data).toEqual({ status: 'corrupt' });
    }
  });

  it('returns the data when bytes follow the stream, as Java does', async () => {
    const raw = concat(await deflateRaw(hello), ascii('junk'));
    const { data } = await readFirst([{ name: 'a', data: hello, raw }]);
    expect(data).toMatchObject({ status: 'complete', matches: true, bytes: hello });
  });

  it('stops a bomb soon after the ratio limit', async () => {
    const zeros = new Uint8Array(20 * 1024 * 1024);
    // the declared size is a lie
    const spec = { name: 'a', data: zeros, central: { size: 10 }, local: { size: 10 } };
    const { data, total } = await readFirst([spec], { ratio: 100 });
    expect(data).toEqual({ status: 'stopped', kind: 'ratio' });
    expect(total).toBeLessThan(4 * 1024 * 1024);
  });

  it('stops at the entry and total limits', async () => {
    const data = Uint8Array.from({ length: 300_000 }, (_, i) => (i * i) >> 3);
    const entry = await readFirst([{ name: 'a', data }], { entryBytes: 100_000 });
    expect(entry.data).toEqual({ status: 'stopped', kind: 'entry-too-large' });
    const total = await readFirst([{ name: 'a', data, stored: true }], { totalBytes: 100_000 });
    expect(total.data).toEqual({ status: 'stopped', kind: 'total-too-large' });
    expect(total.total).toBeLessThan(110_000);
  });
});
