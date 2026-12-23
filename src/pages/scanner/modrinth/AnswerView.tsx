import { Link } from '../../../router/Link';
import { keepForComparison } from '../../compare/kept';
import { displayText } from '../displayText';
import { distinct } from '../Facts';
import { formatDay } from '../formatDay';
import { Answer as Frame } from '../lookup/Answer';
import styles from '../Result.module.css';
import type { Answer } from './askModrinth';
import { ModrinthLink } from './ModrinthLink';
import type { Match, NamesReply, Project } from './reply';

const failureTexts: Record<Exclude<Answer['status'], 'found' | 'unknown-file'>, string> = {
  'bad-request': 'The question was not accepted. This is a bug in this page.',
  'unreadable-file':
    'The browser could not read the file again. It may have been moved or changed. Scan it again.',
  'too-many': 'Too many requests at the moment. Try again in a minute.',
  timeout: 'Modrinth took too long to answer. Try again later.',
  unavailable: 'Modrinth could not be asked. Try again later.',
};

export function AnswerView({ answer, file }: { answer: Answer; file: File }) {
  switch (answer.status) {
    case 'found':
      return <Found match={answer} />;
    case 'unknown-file':
      return (
        <Frame kind="unknown" title="Modrinth does not have exactly this file.">
          <p>
            That does not mean that somebody changed it. Many mods and plugins are published on
            other sites only or passed on privately, and versions can be removed.
          </p>
          <ByName named={answer.named} file={file} />
        </Frame>
      );
    default:
      return <Frame kind="failed" title={`Error: ${failureTexts[answer.status]}`} />;
  }
}

function Found({ match }: { match: Match }) {
  const { project, versionId, version, loaders, gameVersions, date } = match;
  const rows = [
    ['Project', displayText(project.title)],
    ['Version', displayText(version)],
    ['Loaders', distinct(loaders)],
    ['Minecraft', distinct(gameVersions)],
    ['Published', date === null ? '' : formatDay(date)],
  ] as const;
  return (
    <Frame kind="known" title="Modrinth has exactly this file.">
      <p>
        It is the one published there, byte for byte. That does not show that the file is fine:
        projects and the accounts of their authors can be taken over.
      </p>
      <table className={styles.facts}>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{value || 'Not stated'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <State project={project} />
      <p>
        <ModrinthLink project={project} versionId={versionId} />
      </p>
    </Frame>
  );
}

function ByName({ named, file }: { named: NamesReply | null; file: File }) {
  if (named === null) return <p>The file declares no id or name to look for a project with.</p>;
  if (named.status === 'no-project') {
    return <p>There is no project under the id or name that the file declares either.</p>;
  }
  if (named.status !== 'named') {
    return (
      <p className="error">
        Error: The declared id and name were not looked up. {failureTexts[named.status]}
      </p>
    );
  }
  return (
    <>
      <p>
        There is a project under the id or name that the file declares:{' '}
        <ModrinthLink project={named.project} />. The author of a file can choose any id and name,
        and different mods can have the same one. It may have nothing to do with this file.
      </p>
      <State project={named.project} />
      <p>
        If it is the mod you wanted, download the same version there and{' '}
        <Link href="/compare/" onClick={() => keepForComparison(file)}>
          compare it with this file
        </Link>
        . This file is then already chosen as the second one.
      </p>
    </>
  );
}

function State({ project: { state } }: { project: Project }) {
  if (state === 'approved') return null;
  return (
    <p className="warning">
      Warning: Modrinth lists the status of this project as “{state}”, not “approved”.
    </p>
  );
}
