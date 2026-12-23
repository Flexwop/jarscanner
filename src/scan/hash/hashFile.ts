import { toHex } from './hex';
import { md5 } from './md5';

export interface Hashes {
  sha256: string;
  sha1: string;
  md5: string;
}

/** null if the browser can't: too little memory, or no HTTPS */
export async function hashFile(file: Blob, onStep: () => void): Promise<Hashes | null> {
  // missing outside secure contexts
  const subtle = crypto.subtle as SubtleCrypto | undefined;
  if (!subtle) return null;
  try {
    // WebCrypto can't hash in chunks
    const bytes = await file.arrayBuffer();
    const [sha256, sha1] = await Promise.all([
      subtle.digest('SHA-256', bytes),
      subtle.digest('SHA-1', bytes),
    ]);
    return { sha256: toHex(sha256), sha1: toHex(sha1), md5: md5(new Uint8Array(bytes), onStep) };
  } catch {
    // the scan is done, don't fail it because of the hashes
    return null;
  }
}
