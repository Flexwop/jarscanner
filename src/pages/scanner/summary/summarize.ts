import type { Severity } from '../../../scan/findings';
import type { Entry } from '../entries';
import { count } from '../numbers';
import { listed, sentences, type Part } from './sentences';

const maxSentences = 4;
const subject = 'The code in this file can ';

const phraseOf = (entry: Entry) =>
  // unknown rule
  Object.hasOwn(sentences, entry.main.id)
    ? sentences[entry.main.id as keyof typeof sentences](entry)
    : null;

export function summarize(entries: readonly Entry[]): Part[][] {
  const serious = entries.filter(({ main }) => isSerious(main.severity));
  return serious.length > 0 ? describeSerious(serious) : describeOrdinary(entries);
}

const isSerious = (severity: Severity) => severity === 'high' || severity === 'medium';

function describeSerious(entries: readonly Entry[]): Part[][] {
  const said = new Set<string>();
  const all = entries.flatMap((entry): Part[][] => {
    const phrase = phraseOf(entry);
    if (!phrase) return [];
    const key = JSON.stringify(phrase);
    if (said.has(key)) return [];
    said.add(key);
    if ('is' in phrase) return [phrase.is];
    const end = entry.main.unreached ? ', but nothing was found that starts this part of it.' : '.';
    return [[subject, ...phrase.can, end]];
  });
  const shown = all.length > maxSentences ? all.slice(0, maxSentences - 1) : all;
  let isFirst = true;
  const sentencesShown = shown.map(([start = '', ...rest]) => {
    if (start !== subject) return [start, ...rest];
    const opening = isFirst ? subject : 'It can also ';
    isFirst = false;
    return [opening, ...rest];
  });
  const left = entries.length - shown.length;
  if (all.length > shown.length || shown.length === 0) {
    sentencesShown.push([
      `${count(left, 'more finding is', 'more findings are')} listed below as High or Medium.`,
    ]);
  }
  return sentencesShown;
}

function describeOrdinary(entries: readonly Entry[]): Part[][] {
  const abilities = entries.flatMap((entry) => {
    const phrase = phraseOf(entry);
    return phrase && 'can' in phrase ? [phrase.can] : [];
  });
  if (abilities.length === 0) {
    return [
      [
        entries.length === 0
          ? 'No rule matched, so there is nothing to sum up. The rules are a list of known patterns, and code can be written so that they miss it.'
          : 'What matched is about how the file is made, not about what its code can do.',
      ],
    ];
  }
  return [
    [subject, ...listed(abilities.slice(0, maxSentences)), '.'],
    ['Many ordinary mods and plugins can do this too.'],
  ];
}
