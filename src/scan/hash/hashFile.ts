import { toHex } from './hex';
import { md5 } from './md5';

export interface Hashes {
  sha256: string;
  sha1: string;
  md5: string;
}

/** null if the browser can't, `crypto.subtle` is missing outside secure contexts */
export async function digest(
  bytes: ArrayBuffer | Uint8Array<ArrayBuffer>,
): Promise<Pick<Hashes, 'sha256' | 'sha1'> | null> {
  const subtle = crypto.subtle as SubtleCrypto | undefined;
  if (!subtle) return null;
  try {
    const [sha256, sha1] = await Promise.all([
      subtle.digest('SHA-256', bytes),
      subtle.digest('SHA-1', bytes),
    ]);
    return { sha256: toHex(sha256), sha1: toHex(sha1) };
  } catch {
    // too little memory
    return null;
  }
}

/** null if the browser can't: too little memory, or no HTTPS */
export async function hashFile(file: Blob, onStep: () => void): Promise<Hashes | null> {
  try {
    // WebCrypto can't hash in chunks
    const bytes = await file.arrayBuffer();
    const hashes = await digest(bytes);
    return hashes && { ...hashes, md5: md5(new Uint8Array(bytes), onStep) };
  } catch {
    // the scan is done, don't fail it because of the hashes
    return null;
  }
}
