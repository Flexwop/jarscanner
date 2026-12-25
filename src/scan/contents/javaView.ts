// Java-like text for one method. Not a decompiler: names and types of variables are not worked out,
// and what does not fit into if, while, switch and try keeps its jumps.
import type { Code } from '../classfile/attributes';
import type { ClassFile, Member } from '../classfile/classFile';
import { readBlocks } from './javaBlocks';
import { JavaReader, marks, simpleName, variables } from './javaReader';
import { reduceBlocks } from './javaReduce';
import { JavaShape } from './javaShape';
import type { JavaLine, JavaPage } from './protocol';

const maxLines = 3000;
const maxText = 400_000;

export function javaView(classFile: ClassFile, member: Member, code: Code): JavaPage {
  const { first, locks, tries, damagedAt, isOdd } = readBlocks(code, simpleName);
  if (!first) return { lines: [], complete: false, isCut: false };
  const reader = new JavaReader(classFile, member, code, first);
  const skipped: string[] = [];
  let end = 0;
  for (let block: typeof first | null = first; block; block = block.next) {
    if (!block.isReached && !locks.has(block.start)) skipped.push(String(block.start));
    end = block.end;
  }
  const blocks = reduceBlocks(first);
  const shape = new JavaShape(blocks, tries, isOdd, maxLines);

  const names = new Map<string, string>();
  const named = (text: string) =>
    text.replace(variables, (_, mark: string, id: string) => {
      const name = names.get(id) ?? `t${names.size + 1}`;
      names.set(id, name);
      if (mark === marks.isSet) return `${name} != 0`;
      return mark === marks.isNotSet ? `${name} == 0` : name;
    });
  const lines: JavaLine[] = [];
  let size = 0;
  for (const { offset, text, depth, label } of shape.lines) {
    if (label !== undefined && !shape.labels.has(label)) continue;
    const shown = label === undefined ? named(text) : `L${blocks[label]?.start ?? '?'}:`;
    size += shown.length;
    if (lines.length >= maxLines || size > maxText) break;
    lines.push({ offset, text: shown, depth });
  }
  const isCut = size > maxText || shape.lines.length > maxLines;
  if (skipped.length > 0 && !isCut) {
    const list = skipped.slice(0, 10).join(', ') + (skipped.length > 10 ? ' and more' : '');
    lines.push({ offset: end, text: `// nothing leads to the code at ${list}`, depth: 0 });
  }
  return { lines, complete: reader.isComplete && damagedAt === null, isCut };
}
