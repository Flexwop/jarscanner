import {
  hashHeader,
  hashShape,
  idShape,
  maxItems,
  maxNames,
  maxText,
  nameShape,
  namesHeader,
  slugShape,
  stateShape,
  type Failure,
  type HashReply,
  type Match,
  type NamesReply,
  type Project,
} from '../../src/pages/scanner/modrinth/reply';
import { field, isOwnPage, isTimeout, send } from '../shared/http';
import { readJson } from '../shared/readJson';

// Proxy for two Modrinth lookups: by SHA-512, or by name.
// Modrinth wants a User-Agent, which a page can't set in every browser.
// Don't store or log anything here, /privacy/ promises that.
const timeoutMs = 10_000;
const agent = 'flexwop-jar-scanner (+https://scanner.flexwop.studio)';

const statuses: Record<Failure, number> = {
  'bad-request': 400,
  'too-many': 429,
  unavailable: 502,
  timeout: 504,
};

export default async function lookUp(request: Request): Promise<Response> {
  if (request.method !== 'POST' || !isOwnPage(request)) return fail('bad-request');
  const hash = request.headers.get(hashHeader);
  const names = request.headers.get(namesHeader)?.split(',');
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    if (hash !== null && !names && hashShape.test(hash)) return answer(await byHash(hash, signal));
    if (hash === null && names && areNames(names)) return answer(await byNames(names, signal));
    return fail('bad-request');
  } catch (error) {
    return fail(isTimeout(error) ? 'timeout' : 'unavailable');
  }
}

export const config = {
  path: '/api/modrinth',
  method: 'POST',
  // a file needs up to two requests; Modrinth allows 300 per minute for all of us together
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};

const areNames = (names: string[]) =>
  names.length <= maxNames && names.every((name) => nameShape.test(name));

const ask = (path: string, signal: AbortSignal) =>
  fetch(`https://api.modrinth.com/v2/${path}`, {
    headers: { 'user-agent': agent, accept: 'application/json' },
    redirect: 'error',
    signal,
  });

/** https://docs.modrinth.com/api/operations/versionfromhash/ */
async function byHash(hash: string, signal: AbortSignal): Promise<HashReply> {
  const found = await ask(`version_file/${hash}?algorithm=sha512`, signal);
  if (found.status === 404) return { status: 'unknown-file' };
  if (!found.ok) return { status: failureOf(found.status) };
  const version = await readJson(found);
  const projectId = field(version, 'project_id');
  if (!isText(projectId, idShape) || !hasFile(version, hash)) return { status: 'unavailable' };
  const owner = await ask(`project/${projectId}`, signal);
  if (!owner.ok) return { status: failureOf(owner.status) };
  return readMatch(version, await readJson(owner)) ?? { status: 'unavailable' };
}

/** https://docs.modrinth.com/api/operations/getprojects/ */
async function byNames(names: string[], signal: AbortSignal): Promise<NamesReply> {
  const query = encodeURIComponent(JSON.stringify(names));
  const found = await ask(`projects?ids=${query}`, signal);
  if (!found.ok) return { status: failureOf(found.status) };
  const list = await readJson(found);
  if (!Array.isArray(list)) return { status: 'unavailable' };
  const projects = list.map(readProject).filter((project) => project !== null);
  for (const name of names) {
    // Modrinth accepts ids here too, that would be some other project
    const project = projects.find(({ slug }) => slug.toLowerCase() === name);
    if (project) return { status: 'named', project };
  }
  return { status: 'no-project' };
}

const failureOf = (status: number): Failure =>
  status === 429 ? 'too-many' : status === 504 ? 'timeout' : 'unavailable';

function hasFile(version: unknown, hash: string): boolean {
  const files = field(version, 'files');
  return (
    Array.isArray(files) && files.some((file) => field(field(file, 'hashes'), 'sha512') === hash)
  );
}

function readMatch(version: unknown, owner: unknown): Match | null {
  const project = readProject(owner);
  const versionId = field(version, 'id');
  if (!project || !isText(versionId, idShape)) return null;
  const date = Date.parse(textOf(field(version, 'date_published')));
  return {
    ...{ status: 'found', project, versionId },
    version: textOf(field(version, 'version_number')),
    loaders: textsOf(field(version, 'loaders')),
    gameVersions: textsOf(field(version, 'game_versions')),
    date: Number.isNaN(date) ? null : date,
  };
}

function readProject(value: unknown): Project | null {
  const [id, slug, state] = [field(value, 'id'), field(value, 'slug'), field(value, 'status')];
  const address = isText(slug, slugShape) ? slug : isText(id, idShape) ? id : null;
  if (address === null) return null;
  return {
    slug: address,
    title: textOf(field(value, 'title')) || address,
    state: isText(state, stateShape) ? state : 'unknown',
  };
}

const isText = (value: unknown, shape: RegExp): value is string =>
  typeof value === 'string' && shape.test(value);
const textOf = (value: unknown) => (typeof value === 'string' ? value.slice(0, maxText) : '');
const textsOf = (value: unknown) =>
  Array.isArray(value) ? value.slice(0, maxItems).map(textOf).filter(Boolean) : [];

const fail = (status: Failure) => send({ status }, statuses[status]);
const answer = (reply: HashReply | NamesReply) =>
  send(reply, reply.status in statuses ? statuses[reply.status as Failure] : 200);
