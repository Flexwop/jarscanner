import { isPacked } from '../extract/packed';
import { detectFileType } from '../extract/fileType';
import { baseSeverity } from './classRules';
import type { Match } from './match';

// https://www.w3.org/TR/png-3/
const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// standard, APNG, and what drawing programs add
const knownChunk =
  /^(?:IHDR|PLTE|IDAT|IEND|tRNS|cHRM|gAMA|iCCP|sBIT|sRGB|cICP|mDCV|cLLI|tEXt|zTXt|iTXt|bKGD|hIST|pHYs|sPLT|eXIf|tIME|acTL|fcTL|fdAT|oFFs|pCAL|sCAL|gIF[gtx]|sTER|dSIG|prVW|mk[BT][FSTPA]|vpAg|orNT|caNv|npOl|npTc|npLb|CgBI|iDOT)$/;
const minHidden = 1024;
const maxChunks = 100_000;

/** FILE-005 */
export function matchPicture(path: string, bytes: Uint8Array): Match[] {
  if (!signature.every((byte, i) => bytes[i] === byte)) return [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = signature.length;
  for (let chunks = 0; chunks < maxChunks && at + 12 <= bytes.length; chunks++) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    const data = bytes.subarray(at + 8, at + 8 + length);
    at += 12 + length;
    if (type === 'IEND') {
      const rest = bytes.subarray(at);
      if (!hides(rest)) return [];
      return isLeftover(rest)
        ? [match(path, 'the rest of another picture behind the end', 'low')]
        : [match(path, 'data behind the end')];
    }
    if (!knownChunk.test(type) && hides(data)) {
      return [match(path, `data in a part named ${JSON.stringify(type)}`)];
    }
  }
  return [];
}

const hides = (data: Uint8Array) =>
  data.length >= minHidden &&
  (detectFileType(data) !== null || isStream(data) || isPacked('', data));

// zlib (RFC 1950) or gzip (RFC 1952)
const isStream = ([first = 0, second = 0]: Uint8Array) =>
  (first === 0x78 && ((first << 8) | second) % 31 === 0) || (first === 0x1f && second === 0x8b);

// Some programs overwrite a larger picture and leave its end behind.
const isLeftover = (data: Uint8Array) =>
  detectFileType(data) === null &&
  !isStream(data) &&
  String.fromCharCode(...data.subarray(-8, -4)) === 'IEND';

const match = (path: string, found: string, severity = baseSeverity('FILE-005')): Match => ({
  ...{ id: 'FILE-005', severity },
  evidence: { path, kind: 'file', found, method: null, offset: null, hiding: null },
});
