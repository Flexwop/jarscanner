import type { Parsed } from './values';

/**
 * Loaders also accept comments (Quilt's own example has one) and line breaks in strings (old
 * mcmod.info).
 */
export function parseJson(source: string): Parsed {
  for (const prepare of [(text: string) => text, toStrictJson]) {
    try {
      return { value: JSON.parse(prepare(source)) as unknown, error: null };
    } catch {
      // or nested too deeply
    }
  }
  return { value: undefined, error: 'It is not valid JSON.' };
}

// forward only, a regex would go quadratic on a file full of quotes
function toStrictJson(source: string): string {
  const parts: string[] = [];
  const opening = /"|\/[/*]/g;
  let at = 0;
  for (let match = opening.exec(source); match; match = opening.exec(source)) {
    const start = match.index;
    parts.push(source.slice(at, start));
    if (match[0] === '"') {
      at = stringEnd(source, start);
      parts.push(source.slice(start, at).replace(/\p{Cc}/gu, escapeControl));
    } else {
      const end = source.indexOf(match[0] === '//' ? '\n' : '*/', start + 2);
      at = end === -1 ? source.length : end + (match[0] === '//' ? 0 : 2);
      parts.push(' ');
    }
    opening.lastIndex = at;
  }
  parts.push(source.slice(at));
  return parts.join('');
}

function stringEnd(source: string, start: number): number {
  for (let i = start + 1; i < source.length; i++) {
    if (source[i] === '\\') i++;
    else if (source[i] === '"') return i + 1;
  }
  return source.length;
}

function escapeControl(char: string): string {
  return `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
}
