import { decodeBase64 } from '../extract/base64';
import { toHex } from '../hash/hex';
import { md5 } from '../hash/md5';
import { readSections, type Section } from './sections';

export interface SignatureCheck {
  // .SF names without the ending, not verified
  signers: string[];
  changed: string[];
  added: string[];
}

interface SignedFile {
  name: string;
  bytes: Uint8Array;
}

/** no .SF file means not signed */
export const signatureFile = /^META-INF\/([^/]+)\.SF$/i;
// JAR specification, "Signature Validation"
const isExempt = (name: string) =>
  name.endsWith('/') ||
  /^META-INF\/(?:MANIFEST\.MF|SIG-[^/]*|[^/]+\.(?:SF|RSA|DSA|EC))$/i.test(name);

const algorithms = {
  'sha-512': 'SHA-512',
  'sha-384': 'SHA-384',
  'sha-256': 'SHA-256',
  sha1: 'SHA-1',
  'sha-1': 'SHA-1',
  sha: 'SHA-1',
  md5: 'MD5',
} as const;
type Algorithm = (typeof algorithms)[keyof typeof algorithms];

const digest = async (bytes: Uint8Array, algorithm: Algorithm): Promise<string> =>
  algorithm === 'MD5'
    ? md5(bytes)
    : toHex(await crypto.subtle.digest(algorithm, Uint8Array.from(bytes)));

// null if there's no digest of a known kind
async function agrees(
  { attributes }: Section,
  suffix: string,
  bytes: Uint8Array,
): Promise<boolean | null> {
  for (const [name, algorithm] of Object.entries(algorithms)) {
    const expected = attributes.get(`${name}-digest${suffix}`);
    if (expected === undefined) continue;
    const wanted = decodeBase64(expected.trim());
    return wanted !== null && toHex(wanted.slice().buffer) === (await digest(bytes, algorithm));
  }
  return null;
}

/**
 * .SF has digests of the manifest parts, the manifest those of the entries. The signature of the
 * .SF file itself isn't checked, anyone can sign a jar.
 */
export async function checkSignature(
  manifest: Uint8Array,
  signatures: readonly SignedFile[],
  names: readonly string[],
  read: (name: string) => Promise<Uint8Array | null>,
): Promise<SignatureCheck> {
  const described = new Map(readSections(manifest).map((section) => [section.name, section]));
  const covered = new Set<string>();
  const changed = new Set<string>();
  for (const { bytes } of signatures) {
    const [main, ...signed] = readSections(bytes);
    if (!main) continue;
    // if the whole manifest matches, its parts do too
    const isWhole = await agrees(main, '-manifest', manifest);
    for (const section of signed) {
      covered.add(section.name);
      if (isWhole) continue;
      const part = described.get(section.name);
      const same = part && (await agrees(section, '', manifest.subarray(part.start, part.end)));
      if (same === false || !part) changed.add(section.name);
    }
  }
  const added: string[] = [];
  for (const name of names) {
    if (isExempt(name)) continue;
    const section = described.get(name);
    if (!section || !covered.has(name)) {
      added.push(name);
      continue;
    }
    if (changed.has(name)) continue;
    const bytes = await read(name);
    if (bytes && (await agrees(section, '', bytes)) === false) changed.add(name);
  }
  const signers = signatures.map(({ name }) => signatureFile.exec(name)?.[1] ?? name);
  // missing entries don't matter, only what's there can run
  const present = new Set(names);
  return { signers, added, changed: [...changed].filter((name) => present.has(name)) };
}
