import type { Match } from './match';

export type FileHashes = Record<'sha256' | 'sha1', string>;

const digits = 16;

/**
 * The first 16 digits of the hashes in knownFiles.ts, by the id of the report. That is enough to
 * tell files apart, and the worker stays small. A test compares the two.
 */
export const knownHashes: Readonly<Record<string, string>> = {
  fractureiser:
    '33677ca0e4c565b1 2db855a7f40c015f 284a4449e5886803 0c6576bdc6d1b92d c55c3e9d6a4355f3 32536577d5bb074a 1d1aaccdc13244e9 a4b6385d1140c111 dc43c4685c3f4780 52d08736543a240b 6ec85c8112c25abe c2d0c87a1fe99e3c e299bf5a025f5c3f',
  'fractureiser-bitdefender': 'b0752dcf01d56f42 282adb0edc52ce95 e50eadd3293e35e6 2de8f42871213f17',
  'fractureiser-client': '507cd3f6b701dbdb 611267eb6049f845',
  stargazers:
    '05b143fd7061bdd3 9ca41431df944553 c5936514e05e8b13 9a678140ce41bdd8 4c8a6ad89c421850 51e423e8ab1eb496 5d80105913e42efe 97df45c790994bbe 4c944b07832d5c29 5590eaa4f11a6ed4',
  'weedhack-loader': '2c35516cc6332214 91b150fa49060acb',
  'weedhack-polyswarm':
    'f2100e1f73477bc5 d3f2464ae0e48218 b982fbafa954a8dc 29546a03e07bfeb3 f790346bece8e448 5f7680feccc15814 256b5b5d0524c442 e123d1f7cbea5622 d468983f98ff100a ef31bb219b84744e 5d537a058ec19e6c 697ee941abee202d f9a6911e8d9130c7 86f8c0a92eb9aba3 790ff5cda1668e7a db533717da686f3b 8b53f53f72b8fef7 6b2218999ac27f60 9682adf40a3621ff 3951533d56803cd5 37bcec9ba357a2cb 08a64523d7a05def 36a89f65fe2d693a d4918dbf7ada4883 cf9bc0a3e01a7b46 d28bc760f0b80905 7f69a67316872186 902cb8bfa3863df2 2a5baf86a3e982eb ea595940815a1190 dba9908f63f5f324 77dd1dd9b12699c6 32e743d1e3957f35 a81ba29e550beae2 14118a6070f89baa b9f71ed4b08c93a7 88d8ac22ea323842 fdceafe4dcf9cf6d 226889380ca16951 1b5ca4d2b5eb2304 c7691712d794d4ef',
  'weedhack-darkatlas': 'f91714f89616002c e7d1346153b49ce4',
  skyblockaddons: '85ccb86cf78c138c',
  'silentnet-mod': '20c189d88eb42023',
  'silentnet-grim': '7de29255762284b7',
  jrat: '693d967c110eff01',
  xarid: '0133a8a0bc4521eb',
  'solar-files':
    '595b06e27f8eda6e b0b797f743f8bf10 ddc2639f25a2471d 856e721518911859 1379eee62c45dcb5',
  blurry: '94e5218687c00baa ffc965299059c29c 1a9a698c6d901172',
  discordsteal: '405a9d65546a9c3f 818df90f630f3387 b77f44177f82965a f3f1c00c8fed8d2d',
  akemi: 'f69b6e971b994893',
  microstealer: 'df5e2b824c0fd403',
  strrat: '0f0e25e859bc6f21 7c24d99685623b60',
  'strrat-2': '0de7b7c82d71f980',
  sayler: 'ad79376aa24df8da 1349f1ac1da22cb2',
  rude: '05b932d3306fb06e',
};

const reportOf = new Map(
  Object.entries(knownHashes).flatMap(([id, hashes]) =>
    hashes.split(' ').map((hash) => [hash, id] as const),
  ),
);

/** IOC-002, for a jar, one inside it or a program in it */
export function matchKnownFile(path: string, { sha256, sha1 }: FileHashes): Match[] {
  for (const found of [sha256, sha1]) {
    const report = reportOf.get(found.slice(0, digits));
    if (report === undefined) continue;
    const evidence = { path, kind: 'file', found, method: null, offset: null } as const;
    return [{ id: 'IOC-002', severity: 'high', evidence: { ...evidence, hiding: null, report } }];
  }
  return [];
}
