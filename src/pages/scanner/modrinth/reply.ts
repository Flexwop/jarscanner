/** replies of netlify/functions/modrinth.mts */
export type HashReply = Match | { status: 'unknown-file' } | { status: Failure };
export type NamesReply = Named | { status: 'no-project' } | { status: Failure };

export interface Project {
  // the project id if there is none
  slug: string;
  title: string;
  // as Modrinth names it, e.g. `approved` or `withheld`
  state: string;
}

export interface Match {
  status: 'found';
  project: Project;
  versionId: string;
  version: string;
  loaders: string[];
  gameVersions: string[];
  // ms since 1970
  date: number | null;
}

export interface Named {
  status: 'named';
  project: Project;
}

export const failures = ['bad-request', 'too-many', 'timeout', 'unavailable'] as const;
export type Failure = (typeof failures)[number];

export const lookupPath = '/api/modrinth';
export const hashHeader = 'x-file-sha512';
export const namesHeader = 'x-declared-names';

export const hashShape = /^[0-9a-f]{128}$/;
/** stricter than Modrinth, it ends up in a header and a URL */
export const nameShape = /^[a-z0-9_-]{3,64}$/;
export const maxNames = 3;

/** https://docs.modrinth.com/api/operations/getproject/ */
export const slugShape = /^[\w!@$()`.+,"'-]{3,64}$/;
export const idShape = /^[0-9A-Za-z]{1,20}$/;
export const stateShape = /^[a-z]{1,20}$/;

export const maxText = 100;
/** more than any real version has */
export const maxItems = 200;
