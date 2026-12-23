const replacement = 0xfffd;
const chunk = 4096;

/**
 * JVMS 4.4.7. TextDecoder can't do this: NUL is C0 80, and characters above U+FFFF are two
 * separately encoded surrogates. Invalid bytes become U+FFFD and clear `valid`.
 */
export function decodeModifiedUtf8(bytes: Uint8Array): { text: string; valid: boolean } {
  let text = '';
  let valid = true;
  let units: number[] = [];
  const continuation = (at: number) => {
    const byte = bytes[at];
    return byte !== undefined && (byte & 0xc0) === 0x80 ? byte & 0x3f : -1;
  };

  for (let at = 0; at < bytes.length;) {
    const first = bytes[at] as number;
    const second = continuation(at + 1);
    const third = continuation(at + 2);
    if (first > 0 && first < 0x80) {
      units.push(first);
      at += 1;
    } else if (first >= 0xc0 && first < 0xe0 && second >= 0) {
      units.push(((first & 0x1f) << 6) | second);
      at += 2;
    } else if (first >= 0xe0 && first < 0xf0 && second >= 0 && third >= 0) {
      units.push(((first & 0x0f) << 12) | (second << 6) | third);
      at += 3;
    } else {
      units.push(replacement);
      valid = false;
      at += 1;
    }
    // too many arguments for one call otherwise
    if (units.length >= chunk) {
      text += String.fromCharCode(...units);
      units = [];
    }
  }
  return { text: text + String.fromCharCode(...units), valid };
}
