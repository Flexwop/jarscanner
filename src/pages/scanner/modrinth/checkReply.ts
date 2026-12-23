import {
  failures,
  idShape,
  slugShape,
  stateShape,
  type HashReply,
  type Match,
  type Named,
  type NamesReply,
  type Project,
} from './reply';

export function isHashReply(value: unknown): value is HashReply {
  const status = statusOf(value);
  if (status !== 'found') return status === 'unknown-file' || isFailure(status);
  const { project, versionId, version, loaders, gameVersions, date } = value as Partial<Match>;
  return (
    isProject(project) &&
    isText(versionId, idShape) &&
    typeof version === 'string' &&
    [loaders, gameVersions].every(isTexts) &&
    (date === null || typeof date === 'number')
  );
}

export function isNamesReply(value: unknown): value is NamesReply {
  const status = statusOf(value);
  if (status !== 'named') return status === 'no-project' || isFailure(status);
  return isProject((value as Partial<Named>).project);
}

// strict, we build a link from the slug
function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false;
  const { slug, title, state } = value as Partial<Project>;
  return isText(slug, slugShape) && typeof title === 'string' && isText(state, stateShape);
}

const statusOf = (value: unknown): unknown =>
  typeof value === 'object' && value !== null && 'status' in value ? value.status : null;
const isFailure = (status: unknown) => failures.some((failure) => failure === status);
const isText = (value: unknown, shape: RegExp) => typeof value === 'string' && shape.test(value);
const isTexts = (value: unknown) =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');
