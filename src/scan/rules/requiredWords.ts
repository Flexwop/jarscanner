/**
 * Texts of which one has to be in every match, in lower case. Looking for those is many times faster
 * than running the pattern. Null if there is none, then the pattern has to run.
 */
export function requiredWords({ source }: RegExp): string[] | null {
  return ofAlternatives(new Reader(source).alternatives());
}

const minLength = 3;

// what has to be there: a character, or one of several sequences. Null is anything else.
type Part = string | Part[][] | null;

function ofAlternatives(alternatives: readonly Part[][]): string[] | null {
  const words = alternatives.map(ofSequence);
  return words.includes(null) ? null : words.flatMap((some) => some ?? []);
}

const shortest = (words: readonly string[]) => Math.min(...words.map(({ length }) => length));

function ofSequence(parts: readonly Part[]): string[] | null {
  const choices: string[][] = [];
  let run = '';
  for (const part of [...parts, null]) {
    if (typeof part === 'string') run += part;
    else {
      choices.push([run]);
      run = '';
      const inner = part && ofAlternatives(part);
      if (inner) choices.push(inner);
    }
  }
  const [best] = choices.sort((a, b) => shortest(b) - shortest(a));
  return best && shortest(best) >= minLength ? best : null;
}

/** only knows what the patterns here use */
class Reader {
  readonly #source: string;
  #at = 0;

  constructor(source: string) {
    this.#source = source;
  }

  #take(pattern: RegExp): string | null {
    const sticky = new RegExp(pattern.source, 'y');
    sticky.lastIndex = this.#at;
    const found = sticky.exec(this.#source)?.[0] ?? null;
    this.#at += found?.length ?? 0;
    return found;
  }

  alternatives(): Part[][] {
    const all: Part[][] = [[]];
    while (this.#at < this.#source.length && !this.#take(/\)/)) {
      if (this.#take(/\|/)) all.push([]);
      else if (!this.#take(/\\b|\^|\$/)) all.at(-1)?.push(...this.#part());
    }
    return all;
  }

  #part(): Part[] {
    let part: Part;
    // looks around, takes no character itself
    const looks = this.#take(/\(\?<?[=!]/);
    if (looks || this.#take(/\((?:\?:|\?<\w+>)?/)) part = this.alternatives();
    else part = this.#character();
    const times = this.#take(/[?*+]\??|\{\d+(?:,\d*)?\}\??/);
    if (looks) return [];
    if (times === null) return [part];
    // may be missing, or be there more than once
    return /^(?:[?*]|\{0)/.test(times) ? [null] : [null, part, null];
  }

  #character(): Part {
    if (this.#take(/\[(?:\\.|[^\]\\])*\]|\\(?:u[0-9a-f]{4}|k<\w+>|[a-z\d])|\./)) return null;
    this.#take(/\\/);
    const character = this.#source.charAt(this.#at);
    this.#at += 1;
    return character.toLowerCase();
  }
}
