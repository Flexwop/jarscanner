import { toHex } from '../../../scan/hash/hex';

/** null if the file can't be read */
export async function sha512(file: Blob): Promise<string | null> {
  try {
    return toHex(await crypto.subtle.digest('SHA-512', await file.arrayBuffer()));
  } catch {
    return null;
  }
}
