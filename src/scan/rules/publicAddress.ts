const address = String.raw`\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}`;
const inUrl = new RegExp(String.raw`\b(?:https?|wss?|ftp)://(${address})(?![\w.])`, 'gi');
const alone = new RegExp(`^(${address})(:\\d{1,5})?$`);

// public DNS, used to check for a connection
const resolvers = ['1.1.1.1', '1.0.0.1', '8.8.8.8', '8.8.4.4', '9.9.9.9'];

/** Where an `http://` address with a public IP address instead of a name starts, or null. */
export function findAddressInUrl(text: string): number | null {
  for (const match of text.matchAll(inUrl)) {
    if (isPublic(match[1] ?? '')) return match.index;
  }
  return null;
}

/** With or without a port. 1.20.1.3 is more likely a version, so one number has to be 100 or more. */
export function isBareAddress(text: string): boolean {
  const match = alone.exec(text);
  if (!match?.[1] || !isPublic(match[1])) return false;
  return match[2] !== undefined || match[1].split('.').some((part) => Number(part) >= 100);
}

/**
 * https://www.iana.org/assignments/iana-ipv4-special-registry
 * The documentation ranges count as public here.
 */
export function isPublic(text: string): boolean {
  const parts = text.split('.').map(Number);
  const [a = 0, b = 0] = parts;
  if (parts.length !== 4 || parts.some((part) => part > 255) || resolvers.includes(text)) {
    return false;
  }
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b < 128) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168)
  );
}
