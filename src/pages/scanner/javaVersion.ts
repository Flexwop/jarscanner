import type { ScanResult } from '../../scan/messages';

// JVMS SE 26, table in chapter 1
// https://docs.oracle.com/javase/specs/jvms/se26/html/jvms-1.html
function javaVersion(major: number): string {
  if (major < 45) return 'an unknown Java version';
  if (major > 70) return 'a Java version after 26';
  if (major === 45) return 'Java 1.1';
  return major < 49 ? `Java 1.${major - 44}` : `Java ${major - 44}`;
}

/** "Java 8 to Java 21 (class file versions 52 to 65)" */
export function describeVersions(versions: ScanResult['versions']): string {
  if (!versions) return 'No class files';
  const oldest = versions.oldest.major;
  const newest = versions.newest.major;
  return oldest === newest
    ? `${javaVersion(oldest)} (class file version ${oldest})`
    : `${javaVersion(oldest)} to ${javaVersion(newest)} (class file versions ${oldest} to ${newest})`;
}
