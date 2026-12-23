import { displayText } from '../displayText';
import type { Project } from './reply';

interface ModrinthLinkProps {
  project: Project;
  versionId?: string;
}

/** slug and id were checked in checkReply.ts */
export function ModrinthLink({ project: { slug, title }, versionId }: ModrinthLinkProps) {
  const page = `https://modrinth.com/project/${encodeURIComponent(slug)}`;
  return (
    <a
      href={versionId === undefined ? page : `${page}/version/${versionId}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {displayText(title)} on Modrinth (new tab)
    </a>
  );
}
