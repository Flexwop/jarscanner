import type { Indicator } from '../indicator';
import { attack, darkAtlas, mythStealer } from './sources';

const zipFormat = {
  title: 'PKWARE: the ZIP format',
  url: 'https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT',
};
const jarSpecification = {
  title: 'JAR File Specification',
  url: 'https://docs.oracle.com/en/java/javase/25/docs/specs/jar/jar.html',
};
const sequential = {
  title: 'Java API: ZipInputStream',
  url: 'https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/util/zip/ZipInputStream.html',
};

export const archiveIndicators = [
  {
    id: 'ZIP-002',
    severity: 'high',
    title: 'Shows different contents to different programs',
    looksFor:
      'A class, a jar, metadata or another file that decides what is loaded, which is in the file but not in the list at its end; or an entry with one name in the list and another in front of its data. Medium: another file is not in the list, or the two places differ in size, checksum or method.',
    why: 'Java can read a ZIP by its list (ZipFile, JarFile) or from start to end (ZipInputStream). Loaders use both: Velocity reads the description of a plugin from start to end and its classes by the list, and Fabric Loader does the same with jars inside a mod. A check that uses one way can miss what the other one finds.',
    legitimateUses:
      'Rare. A build tool that adds a text to a finished jar can leave the old one behind, and a damaged download can look like this.',
    evidence: ['file'],
    sources: [
      zipFormat,
      sequential,
      {
        title: 'Velocity: JavaPluginLoader.java',
        url: 'https://github.com/PaperMC/Velocity/blob/dev/3.0.0/proxy/src/main/java/com/velocitypowered/proxy/plugin/loader/java/JavaPluginLoader.java',
      },
      {
        title: 'Fabric Loader: ModDiscoverer.java',
        url: 'https://github.com/FabricMC/fabric-loader/blob/master/src/main/java/net/fabricmc/loader/impl/discovery/ModDiscoverer.java',
      },
    ],
  },
  {
    id: 'ZIP-003',
    severity: 'high',
    title: 'Has two entries with the same name',
    looksFor:
      'A class, a file directly in META-INF other than a text, or a metadata file of a loader that is there twice. For other files it counts as Low.',
    why: 'Which one is used depends on the program that reads the file, so you may look at one and run the other.',
    legitimateUses: 'Build scripts that pack two folders with the same licence or picture.',
    evidence: ['file'],
    sources: [zipFormat, attack('T1036', 'Masquerading')],
  },
  {
    id: 'ZIP-004',
    severity: 'medium',
    title: 'Has data that belongs to no entry or to two',
    looksFor:
      'Entries that share the same bytes. Data before the first entry or after the end of the archive counts as Low.',
    why: 'Overlapping entries can show different things to different programs. Data around the archive can be a second file of another kind.',
    legitimateUses: 'Archives that are also a program or script which unpacks itself.',
    evidence: ['file'],
    sources: [zipFormat],
  },
  {
    id: 'ZIP-005',
    severity: 'medium',
    title: 'Has an entry whose path leads somewhere else',
    looksFor:
      'Paths with .. as a folder, with a drive or a slash at the start, with control characters, or with characters that turn the direction of the text.',
    why: 'A program that unpacks such an entry without checking writes to a place nobody expects. Java itself only looks names up.',
    legitimateUses: 'Archives made by faulty tools.',
    evidence: ['file'],
    sources: [
      {
        title: 'Snyk: Zip Slip',
        url: 'https://security.snyk.io/research/zip-slip-vulnerability',
      },
      { title: 'Trojan Source: text direction', url: 'https://trojansource.codes/' },
    ],
  },
  {
    id: 'ZIP-006',
    severity: 'medium',
    title: 'Has an entry that Java cannot open',
    looksFor: 'Entries that are encrypted, or packed with a method other than deflate.',
    why: 'This scan cannot read them either. The code of the file has to unpack them itself, with a password it knows.',
    legitimateUses: 'None known in mods or plugins.',
    evidence: ['file'],
    sources: [zipFormat, attack('T1027', 'Obfuscated Files or Information')],
  },
  {
    id: 'ZIP-007',
    added: '2026-12-25',
    severity: 'medium',
    title: 'Has a folder with a reserved name of Windows',
    looksFor: 'Classes in a folder called CON, PRN, AUX, NUL, COM1 to COM9 or LPT1 to LPT9.',
    why: 'Java can load them, but Windows cannot create such a folder, so unpacking the file for a closer look fails.',
    legitimateUses: 'Obfuscators that give packages very short names.',
    evidence: ['file'],
    sources: [mythStealer],
  },
  {
    id: 'FILE-004',
    severity: 'low',
    title: 'Contains a jar that its metadata does not mention',
    looksFor:
      'An archive with classes inside the file that is not in the jars of fabric.mod.json or quilt.mod.json or in META-INF/jarjar/metadata.json. In a file only for servers it counts as Info, because plugins have no such list. Its classes are checked like all others.',
    why: 'A loader does not load it by itself, so code of the file has to do that.',
    legitimateUses:
      'Mods that choose the version for your game when they start, updaters, add-ons, and libraries that need a class loader of their own.',
    evidence: ['file'],
    sources: [
      {
        title: 'Fabric: fabric.mod.json',
        url: 'https://docs.fabricmc.net/develop/loader/fabric-mod-json',
      },
      {
        title: 'NeoForge: Jar-in-Jar',
        url: 'https://docs.neoforged.net/toolchain/docs/dependencies/jarinjar/',
      },
    ],
  },
  {
    id: 'SIG-001',
    severity: 'info',
    title: 'Is signed',
    looksFor: 'A signature file META-INF/*.SF. The scan does not check who made the signature.',
    why: 'Anyone can sign a file with a name of their choice. It only helps if you know the key of the author from somewhere else.',
    legitimateUses: 'Fabric API, some mods and many libraries are signed.',
    evidence: ['file'],
    sources: [jarSpecification],
  },
  {
    id: 'SIG-002',
    severity: 'medium',
    title: 'Was changed after it was signed',
    looksFor:
      'Entries of a signed file whose content does not have the checksum that was signed, or that no signature mentions.',
    why: 'Someone who adds code to a finished mod cannot sign it again with the key of the author. Java refuses a changed class while the signature is complete, but it loads an added one from a package of its own.',
    legitimateUses:
      'Mods that include a signed library and kept its signature files, and tools that change a finished jar.',
    evidence: ['file'],
    sources: [jarSpecification],
  },
  {
    id: 'TIME-001',
    severity: 'low',
    title: 'A few classes are newer than the rest',
    looksFor:
      'At most three classes, or two in a hundred, that are at least a day newer than all others and in packages that also have older ones. This is a rule of thumb.',
    why: 'Code that is added to a finished mod leaves the time stamps of the other classes as they were. The times are easy to change, so their absence shows nothing.',
    legitimateUses: 'Builds in which only the changed classes were compiled again.',
    evidence: ['file'],
    sources: [zipFormat],
  },
  {
    id: 'ZIP-008',
    added: '2026-12-25',
    severity: 'medium',
    title: 'Has an entry that unpacks to a huge size',
    looksFor: 'An entry of 32 MB or more that is packed to less than a 200th of that.',
    why: 'It makes tools slow or crash before they get to the code. A file of WeedHack has 442 MB in 665 kB.',
    legitimateUses: 'Mistakes.',
    evidence: ['file'],
    sources: [darkAtlas],
  },
] as const satisfies readonly Indicator[];
