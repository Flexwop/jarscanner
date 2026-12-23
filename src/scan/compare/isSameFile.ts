import { equalBytes } from './equalBytes';

const partBytes = 4 * 1024 * 1024;

/** crypto.subtle may be missing, so no hashes here */
export async function isSameFile(a: Blob, b: Blob): Promise<boolean> {
  if (a.size !== b.size) return false;
  for (let start = 0; start < a.size; start += partBytes) {
    const read = async (file: Blob) =>
      new Uint8Array(await file.slice(start, start + partBytes).arrayBuffer());
    if (!equalBytes(await read(a), await read(b))) return false;
  }
  return true;
}
