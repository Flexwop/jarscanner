const base64 = /^[A-Za-z0-9+/_-]+={0,2}$/;

/** Like java.util.Base64, standard and URL-safe. null if invalid. */
export function decodeBase64(text: string): Uint8Array | null {
  // one leftover character can't hold a byte
  if (!base64.test(text) || text.replace(/=+$/, '').length % 4 === 1) return null;
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

const minEncoded = 16;
const maxEncoded = 100_000;
const layers = 3;

/** up to three layers */
export function hiddenText(encoded: string): string | null {
  let found: string | null = null;
  let text = encoded;
  for (let i = 0; i < layers; i++) {
    if (text.length < minEncoded || text.length > maxEncoded) break;
    const bytes = decodeBase64(text);
    const decoded = bytes && readable(bytes);
    if (!decoded || !looksEncoded(text, decoded)) break;
    found = text = decoded;
  }
  return found;
}

/** file hashes never decode to readable text */
export function hexText(text: string): string | null {
  if (text.length < 24 || text.length > maxEncoded || text.length % 2 > 0) return null;
  if (!/^[0-9a-f]+$/i.test(text)) return null;
  const decoded = readable(
    Array.from({ length: text.length / 2 }, (_, i) => parseInt(text.slice(i * 2, i * 2 + 2), 16)),
  );
  // 5866666666... happens to be readable
  return decoded !== null && new Set(decoded).size >= 8 ? decoded : null;
}

const invisible = /[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]+/g;
const splitWord = /\w[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]+\w/;

/** only if they split an ASCII word */
export function withoutInvisible(text: string): string | null {
  if (text.length > maxEncoded || !splitWord.test(text)) return null;
  const visible = text.replace(invisible, '');
  return visible.length >= 8 && /^[\x20-\x7e]+$/.test(visible) ? visible : null;
}

// some long identifiers decode to printable text by accident
const looksEncoded = (encoded: string, decoded: string) =>
  /\d/.test(encoded) || decoded.replace(/[^A-Za-z0-9 ]/g, '').length >= decoded.length * 0.8;

/** null unless printable ASCII */
export function readable(bytes: Uint8Array | number[]): string | null {
  let text = '';
  for (const byte of bytes) {
    if ((byte < 0x20 || byte > 0x7e) && byte !== 0x0a && byte !== 0x0d && byte !== 0x09) {
      return null;
    }
    text += String.fromCharCode(byte);
  }
  return text || null;
}

/** JDK or Apache Commons Codec */
export const isBase64Decoder = (owner: string) =>
  owner === 'java/util/Base64$Decoder' || owner.endsWith('/codec/binary/Base64');
