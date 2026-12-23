import { emptyTable, type Parsed } from './values';

// Just the parts of YAML that plugin.yml files use, from my plugin.yml editor on
// mctools.flexwop.studio. Only reads the requested top-level keys, so a broken permission further
// down doesn't matter.

const maxDepth = 16;

class YamlError extends Error {
  constructor(
    readonly line: number,
    message: string,
  ) {
    super(message);
  }
}

interface Line {
  // 1-based
  number: number;
  indent: number;
  text: string;
  raw: string;
}

const isItem = (text: string) => text === '-' || text.startsWith('- ');

/** last one wins, like SnakeYAML */
export function parseYaml(source: string, keys: readonly string[]): Parsed {
  const value = emptyTable();
  let error: string | null = null;
  for (const block of topLevelBlocks(source)) {
    try {
      const [key, read] = new BlockReader(block).entry(keys);
      if (read !== undefined) value[key] = read;
    } catch (thrown) {
      if (!(thrown instanceof YamlError)) throw thrown;
      error ??= `Line ${thrown.line}: ${thrown.message}`;
    }
  }
  return { value, error };
}

function topLevelBlocks(source: string): Line[][] {
  const blocks: Line[][] = [];
  for (const [i, raw] of source.split(/\r\n|\r|\n/).entries()) {
    const start = raw.trimStart();
    const line = {
      number: i + 1,
      indent: raw.length - start.length,
      text: stripComment(start),
      raw,
    };
    if (/^(?:---|\.\.\.)$/.test(line.text) && line.indent === 0) continue;
    // lists and closing brackets can be at the same indentation as their key
    const starts = line.indent === 0 && line.text !== '' && !isItem(start) && !/^[\]}]/.test(start);
    const current = blocks.at(-1);
    if (starts || !current) {
      if (line.text !== '') blocks.push([line]);
    } else {
      current.push(line);
    }
  }
  return blocks;
}

function stripComment(text: string): string {
  let quote = '';
  let lastInk = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i] ?? '';
    if (quote) {
      if (char === '\\' && quote === '"') i++;
      else if (char === quote) quote = '';
    } else if ((char === "'" || char === '"') && /^[:[,-]?$/.test(lastInk)) {
      // not a quote in the middle of a value: `name: Bob's plugin`
      quote = char;
    } else if (char === '#' && (i === 0 || /\s/.test(text[i - 1] ?? ''))) {
      return text.slice(0, i).trimEnd();
    }
    if (/\S/.test(char)) lastInk = char;
  }
  return text.trimEnd();
}

class BlockReader {
  readonly #lines: Line[];
  #index = 0;

  constructor(lines: Line[]) {
    this.#lines = lines;
  }

  entry(keys: readonly string[]): [key: string, value: unknown] {
    const line = this.#peek();
    if (!line) return ['', undefined];
    const { key, rest } = splitKey(line);
    if (!keys.includes(key)) return [key, undefined];
    if (line.indent !== 0) throw new YamlError(line.number, 'unexpected indentation.');
    this.#index++;
    const value = this.#value(rest, line, 0);
    const left = this.#peek();
    if (left) throw new YamlError(left.number, 'unexpected indentation.');
    return [key, value];
  }

  #peek(): Line | undefined {
    while (this.#lines[this.#index]?.text === '') this.#index++;
    return this.#lines[this.#index];
  }

  #mapping(indent: number, depth: number): Record<string, unknown> {
    const map = emptyTable();
    for (let line = this.#peek(); line && line.indent === indent; line = this.#peek()) {
      const { key, rest } = splitKey(line);
      this.#index++;
      map[key] = this.#value(rest, line, depth);
    }
    return map;
  }

  #value(rest: string, line: Line, depth: number): unknown {
    if (depth > maxDepth) throw new YamlError(line.number, 'nested too deeply.');
    if (rest === '') {
      const next = this.#peek();
      if (next && isItem(next.text) && next.indent >= line.indent) return this.#list(next.indent);
      return next && next.indent > line.indent ? this.#mapping(next.indent, depth + 1) : '';
    }
    if (/^[&*!]/.test(rest)) {
      throw new YamlError(line.number, 'anchors, aliases and tags are not supported.');
    }
    if (/^[|>]/.test(rest)) return this.#textBlock(rest, line);
    if (rest.startsWith('[')) return flowList(this.#until(rest, /\]$/, line), line.number);
    if (rest === '{}') return emptyTable();
    if (rest.startsWith('{')) throw new YamlError(line.number, '{ } is not supported.');
    if (/^['"]/.test(rest)) {
      const { value, rest: after } = quoted(this.#untilQuote(rest), line.number);
      if (after) throw new YamlError(line.number, 'unexpected text after the quoted value.');
      return value;
    }
    // may continue on indented lines
    const parts = [rest];
    for (let next = this.#peek(); next && next.indent > line.indent; next = this.#peek()) {
      if (/^[^'"].*:(?:\s|$)/.test(next.text) || isItem(next.text)) {
        throw new YamlError(next.number, 'unexpected indentation.');
      }
      parts.push(next.text);
      this.#index++;
    }
    const plain = parts.join(' ');
    return /^(?:~|null)$/i.test(plain) ? '' : plain;
  }

  // [ ] list over several lines
  #until(rest: string, end: RegExp, line: Line): string {
    const parts = [rest];
    while (!end.test(parts.at(-1) ?? '')) {
      const next = this.#peek();
      if (!next) throw new YamlError(line.number, 'a [ ] list does not end.');
      parts.push(next.text);
      this.#index++;
    }
    return parts.join(' ');
  }

  // quoted value over several lines
  #untilQuote(rest: string): string {
    const parts = [rest];
    const last = () => parts.at(-1) ?? '';
    while ((parts.length === 1 && last().length === 1) || !last().endsWith(rest[0] ?? '')) {
      const next = this.#peek();
      if (!next) break;
      parts.push(next.text);
      this.#index++;
    }
    return parts.join(' ');
  }

  #list(indent: number): string[] {
    const items: string[] = [];
    for (let line = this.#peek(); line && line.indent === indent; line = this.#peek()) {
      if (!isItem(line.text)) break;
      const rest = line.text.slice(1).trim();
      if (/^[^'"]*:(?:\s|$)/.test(rest)) {
        throw new YamlError(line.number, 'only lists of plain values are supported.');
      }
      this.#index++;
      const value = this.#value(rest, line, maxDepth);
      if (typeof value !== 'string') {
        throw new YamlError(line.number, 'only lists of plain values are supported.');
      }
      items.push(value);
    }
    return items;
  }

  // | or >, folding is simplified
  #textBlock(header: string, line: Line): string {
    if (!/^[|>](?:[1-9]?[+-]?|[+-][1-9])$/.test(header)) {
      throw new YamlError(line.number, 'the block header could not be read.');
    }
    const lines: string[] = [];
    let indent = 0;
    for (let next = this.#lines[this.#index]; next; next = this.#lines[this.#index]) {
      const blank = next.raw.trim() === '';
      if (!blank && next.indent <= line.indent) break;
      if (!blank && indent === 0) indent = next.indent;
      lines.push(blank ? '' : next.raw.slice(Math.min(indent, next.indent)));
      this.#index++;
    }
    const text = lines.join('\n');
    return (header.startsWith('>') ? text.replace(/([^\n])\n(?!\n)/g, '$1 ') : text).trimEnd();
  }
}

function splitKey(line: Line): { key: string; rest: string } {
  const { text, number } = line;
  if (/^['"]/.test(text)) {
    const { value, rest } = quoted(text, number);
    if (!rest.startsWith(':')) throw new YamlError(number, '":" was expected after the key.');
    return { key: value, rest: rest.slice(1).trim() };
  }
  // the `s` flag keeps this linear, a line separator would end `.` and retry at every colon
  const match = /^([^?&*!-].*?|-\S.*?):(?:\s+(.*))?$/s.exec(text);
  if (!match?.[1]) throw new YamlError(number, '"key: value" was expected.');
  return { key: match[1].trim(), rest: (match[2] ?? '').trim() };
}

function quoted(text: string, line: number): { value: string; rest: string } {
  const quote = text[0];
  for (let i = 1; i < text.length; i++) {
    const char = text[i];
    if (quote === '"' && char === '\\') i++;
    else if (char === quote) {
      if (quote === "'" && text[i + 1] === "'") {
        i++;
        continue;
      }
      const body = text.slice(1, i);
      const value = quote === "'" ? body.replaceAll("''", "'") : unescape(body, line);
      return { value, rest: text.slice(i + 1).trim() };
    }
  }
  throw new YamlError(line, 'a quoted value does not end.');
}

function flowList(text: string, line: number): string[] {
  const items: string[] = [];
  let rest = text.slice(1, -1).trim();
  while (rest) {
    let item: string;
    if (/^['"]/.test(rest)) {
      ({ value: item, rest } = quoted(rest, line));
    } else {
      const end = rest.indexOf(',');
      item = (end === -1 ? rest : rest.slice(0, end)).trim();
      if (/[[\]{}]/.test(item)) throw new YamlError(line, 'nested lists are not supported.');
      rest = end === -1 ? '' : rest.slice(end);
    }
    items.push(item);
    if (rest && !rest.startsWith(',')) throw new YamlError(line, 'a comma was expected.');
    rest = rest.slice(1).trim();
  }
  return items;
}

const escapes: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '\r',
  '"': '"',
  '\\': '\\',
  '/': '/',
  '0': '\0',
  ' ': ' ',
  e: '\x1b',
};

function unescape(body: string, line: number): string {
  return body.replace(
    /\\(?:x([0-9a-fA-F]{2})|u([0-9a-fA-F]{4})|U([0-9a-fA-F]{8})|([^]))/g,
    (_, x?: string, u?: string, long?: string, char = '') => {
      const hex = x ?? u ?? long;
      const code = hex ? parseInt(hex, 16) : 0;
      if (hex && code <= 0x10ffff) return String.fromCodePoint(code);
      const value = !hex && Object.hasOwn(escapes, char) ? escapes[char] : undefined;
      if (value === undefined) throw new YamlError(line, 'a quoted value has an unknown escape.');
      return value;
    },
  );
}
