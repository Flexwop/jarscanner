import { pageOf, pageOfTexts } from '../contents/jarContents';
import { hasInitialiser, type Changes } from './compareJars';
import type { ChangedClass, ChangesReplies, ChangesRequest, ClassFilter } from './protocol';

const same = <Item>(item: Item) => item;

export function answerChanges(
  { query, from, ...request }: ChangesRequest,
  { classes, files, texts, textsIncomplete }: Changes,
): ChangesReplies[ChangesRequest['type']] {
  const wanted = query.toLowerCase();
  const isFound = ({ path, was }: { path: string; was: string | null }) =>
    path.toLowerCase().includes(wanted) || (was?.toLowerCase().includes(wanted) ?? false);
  switch (request.type) {
    case 'changed-classes': {
      const { filter } = request;
      return pageOf(
        classes.filter((item) => isIn(filter, item) && isFound(item)),
        from,
        same,
      );
    }
    case 'changed-files':
      return pageOf(files.filter(isFound), from, same);
    case 'new-texts': {
      const found = texts.filter(({ value }) => value.toLowerCase().includes(wanted));
      return pageOfTexts(found, wanted, from, textsIncomplete);
    }
  }
}

function isIn(filter: ClassFilter, item: ChangedClass): boolean {
  if (filter === 'main') return item.change !== 'rebuilt';
  return filter === 'initialiser' ? hasInitialiser(item) : item.change === filter;
}
