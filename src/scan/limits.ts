const KiB = 1024;
const MiB = 1024 * KiB;

/** Counted on bytes actually read, never on declared sizes. */
export interface Limits {
  fileBytes: number;
  directoryBytes: number;
  // incl. nested archives
  entries: number;
  // uncompressed, incl. nested archives
  totalBytes: number;
  entryBytes: number;
  classBytes: number;
  metadataBytes: number;
  // the rest isn't searched
  textBytes: number;
  // for the whole scan
  foldSteps: number;
  graphMethods: number;
  // calls, and separately the methods they resolve to
  graphCalls: number;
  graphSteps: number;
  flowSteps: number;
  // per method and kind of value
  flowVisits: number;
  // classes read again to follow secrets
  flowBytes: number;
  // uncompressed : compressed, checked from `ratioFromBytes` on
  ratio: number;
  ratioFromBytes: number;
  nestedDepth: number;
  nestedArchives: number;
}

export const defaultLimits: Limits = {
  fileBytes: 256 * MiB,
  directoryBytes: 64 * MiB,
  entries: 100_000,
  totalBytes: 1024 * MiB,
  entryBytes: 64 * MiB,
  classBytes: 16 * MiB,
  metadataBytes: MiB,
  textBytes: 4 * MiB,
  foldSteps: 50_000_000,
  graphMethods: 500_000,
  graphCalls: 3_000_000,
  graphSteps: 10_000_000,
  flowSteps: 20_000_000,
  flowVisits: 200_000,
  flowBytes: 64 * MiB,
  ratio: 1000,
  ratioFromBytes: MiB,
  nestedDepth: 3,
  nestedArchives: 500,
};
