import { readAttributes, type Attribute } from './attributes';
import { ByteReader, MalformedClass } from './byteReader';
import { ConstantPool } from './constantPool';

// JVMS SE 26, 4.1, 4.5 and 4.6
// https://docs.oracle.com/javase/specs/jvms/se26/html/jvms-4.html
const magic = 0xcafebabe;
// Java SE 26 supports 45 to 70 (JVMS 4.1)
const oldestMajor = 45;
const newestMajor = 70;
export const previewMinor = 65535;

export interface ClassVersion {
  major: number;
  minor: number;
}

export interface Member {
  flags: number;
  name: string;
  descriptor: string;
  attributes: Attribute[];
}

/** none of these stop the parser, some would stop the JVM */
export type ClassNote = 'unknown-version' | 'invalid-utf8' | 'bad-attribute' | 'trailing-bytes';

export interface ClassFile {
  version: ClassVersion;
  flags: number;
  pool: ConstantPool;
  // internal form, `java/lang/Object`
  name: string;
  // null for java/lang/Object and module-info
  superName: string | null;
  interfaces: string[];
  fields: Member[];
  methods: Member[];
  attributes: Attribute[];
  notes: ClassNote[];
}

export type ClassResult = { ok: true; classFile: ClassFile } | { ok: false; message: string };

/** Never throws. */
export function parseClass(bytes: Uint8Array): ClassResult {
  try {
    return { ok: true, classFile: readClass(new ByteReader(bytes)) };
  } catch (error) {
    if (error instanceof MalformedClass) return { ok: false, message: error.message };
    throw error;
  }
}

function readClass(reader: ByteReader): ClassFile {
  if (reader.u4() !== magic) throw new MalformedClass('does not start with CAFEBABE');
  const minor = reader.u2();
  const major = reader.u2();
  const notes = new Set<ClassNote>();
  if (!isKnownVersion({ major, minor })) notes.add('unknown-version');

  const pool = new ConstantPool(reader);
  for (const [, constant] of pool.entries()) {
    if (constant.tag === 'Utf8' && !constant.valid) notes.add('invalid-utf8');
  }

  const context = { pool, onMalformed: () => notes.add('bad-attribute') };
  const readMember = (location: 'field' | 'method') => (): Member => ({
    flags: reader.u2(),
    name: pool.utf8(reader.u2()),
    descriptor: pool.utf8(reader.u2()),
    attributes: readAttributes(reader, location, context),
  });

  const classFile = {
    version: { major, minor },
    flags: reader.u2(),
    pool,
    name: pool.name(reader.u2()),
    superName: pool.optional(reader.u2(), (index) => pool.name(index)),
    interfaces: reader.table(reader.u2(), 2, () => pool.name(reader.u2())),
    fields: reader.table(reader.u2(), 8, readMember('field')),
    methods: reader.table(reader.u2(), 8, readMember('method')),
    attributes: readAttributes(reader, 'class', context),
  };
  if (reader.remaining > 0) notes.add('trailing-bytes');
  return { ...classFile, notes: [...notes] };
}

function isKnownVersion({ major, minor }: ClassVersion): boolean {
  if (major < oldestMajor || major > newestMajor) return false;
  // since 56 the minor version is 0, or 65535 for preview features
  return major < 56 || minor === 0 || minor === previewMinor;
}
