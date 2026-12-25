import type { Changes, Scanned } from './compare/compareJars';
import { isSameFile } from './compare/isSameFile';
import type { AnyRequest, CompareRequest, CompareResult } from './compare/protocol';
import { JarContents } from './contents/jarContents';
import type { ContentsReply } from './contents/protocol';
import { defaultLimits } from './limits';
import type { ContentsQuestion, Progress, WorkerMessage, WorkerRequest } from './messages';
import { scanJar } from './scanJar';

const progressIntervalMs = 100;

interface Kept {
  contents: JarContents[];
  changes: Changes | null;
}

/** Never rejects. */
export function createHandler(
  post: (message: WorkerMessage | ContentsReply) => void,
  now: () => number = () => performance.now(),
): (request: WorkerRequest) => Promise<void> {
  const kept: Kept = { contents: [], changes: null };
  return async (request) => {
    if (request.type === 'contents') return answer(request, kept, post);
    const onProgress = seldom(post, now);
    try {
      if (request.type === 'compare') {
        post({ type: 'compared', result: await compare(request, kept, onProgress) });
      } else {
        const contents = new JarContents(defaultLimits);
        kept.contents = [contents];
        const result = await scanJar(request.file, defaultLimits, onProgress, contents);
        post({ type: 'result', result });
      }
    } catch (error) {
      // DOMException: the file was moved, changed or is a folder
      const reason = error instanceof DOMException ? 'unreadable-file' : 'internal';
      if (reason === 'internal') console.error(error);
      post({ type: 'failed', reason });
    }
  };
}

function seldom(post: (message: WorkerMessage) => void, now: () => number) {
  let lastPost = -Infinity;
  return (progress: Progress) => {
    const time = now();
    if (time - lastPost < progressIntervalMs) return;
    lastPost = time;
    post({ type: 'progress', ...progress });
  };
}

// one after the other to save memory
async function compare(
  { files }: CompareRequest,
  kept: Kept,
  onProgress: (progress: Progress) => void,
): Promise<CompareResult> {
  const scan = async (file: File, step: number): Promise<Scanned> => {
    const contents = new JarContents(defaultLimits, true);
    const report = (progress: Progress) => onProgress({ ...progress, step });
    return { contents, result: await scanJar(file, defaultLimits, report, contents) };
  };
  const isSame = await isSameFile(...files);
  const before = await scan(files[0], 0);
  const after = isSame ? before : await scan(files[1], 1);
  kept.contents = [before.contents, after.contents];
  const isRead = before.result.findings !== null && after.result.findings !== null;
  if (isSame || !isRead) {
    return { results: [before.result, after.result], isSame, difference: null };
  }
  // only comparisons need it
  const { compareJars } = await import('./compare/compareJars');
  const { difference, changes } = await compareJars(before, after, defaultLimits, (progress) =>
    onProgress({ ...progress, step: 2 }),
  );
  kept.changes = changes;
  for (const contents of kept.contents) contents.forgetTexts();
  return { results: [before.result, after.result], isSame, difference };
}

async function answer(
  { id, question, side = 0 }: ContentsQuestion,
  kept: Kept,
  post: (message: ContentsReply) => void,
): Promise<void> {
  try {
    post({ type: 'contents', id, reply: await answerAny(question, kept, side) });
  } catch (error) {
    if (!(error instanceof DOMException)) console.error(error);
    post({ type: 'contents', id, reply: null });
  }
}

async function answerAny(question: AnyRequest, { contents, changes }: Kept, side: number) {
  switch (question.type) {
    case 'changed-classes':
    case 'changed-files':
    case 'new-texts':
      if (!changes) return null;
      return (await import('./compare/answerChanges')).answerChanges(question, changes);
    default:
      return (await contents[side]?.answer(question)) ?? null;
  }
}
