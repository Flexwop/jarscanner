/**
 * Main attributes by lower-case name. Lines starting with a space continue the previous one.
 * https://docs.oracle.com/en/java/javase/25/docs/specs/jar/jar.html
 */
export function parseManifest(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  const [main = ''] = source.replace(/\r\n?/g, '\n').split('\n\n', 1);
  for (const line of main.replaceAll('\n ', '').split('\n')) {
    const colon = line.indexOf(': ');
    if (colon > 0) attributes.set(line.slice(0, colon).toLowerCase(), line.slice(colon + 2));
  }
  return attributes;
}
